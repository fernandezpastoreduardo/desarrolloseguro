#!/usr/bin/env node
import { Buffer } from "node:buffer";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { isIPv4 } from "node:net";
import process from "node:process";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

export const LAB_RESOURCE_LABEL = "com.desarrolloseguro.public-audit-lab.run";
export const LAB_CERTIFICATE_PATH = "/run/public-audit-lab/fixture.pem";
export const LAB_BROKER_IMAGE_REPOSITORY = "desarrolloseguro-public-audit-lab-broker";
export const LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY = "desarrolloseguro-public-audit-lab-privacy-egress";
export const LAB_DOCKER_REAL_BINARY = "/usr/bin/docker";
export const LAB_CAPTURE_NSS_ENTRYPOINT = "/workspace/apps/desarrollo-seguro/worker/scripts/public-audit-lab/lab-capture-nss-entrypoint.mjs";
export const LAB_CAPTURE_SESSION_ENTRYPOINT =
  "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js";
export const LAB_CAPTURE_DIAGNOSTICS_PREFIX = "/tmp/development-security-lab-capture-";
export const LAB_CAPTURE_NETWORK_RUN_LABEL = "io.desarrolloseguro.runId";
export const LAB_CAPTURE_NETWORK_ROLE_LABEL = "io.desarrolloseguro.role";
export const LAB_CAPTURE_NETWORK_ROLE = "public-audit-capture-network";

const RUN_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/u;
const CAPTURE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const CREATE_OPTIONS_WITH_VALUE = new Set(["--driver", "--opt", "--scope", "--config-from", "--ipam-driver", "--ipam-opt", "--subnet", "--ip-range", "--gateway", "--aux-address"]);
const CREATE_BOOLEAN_OPTIONS = new Set(["--internal", "--attachable", "--ipv6", "--ingress", "--config-only"]);
const RUN_BOOLEAN_OPTIONS = new Set(["--rm", "--interactive", "--detach", "--read-only", "--tty"]);
const RUN_SHORT_OPTIONS_WITH_VALUE = new Set(["-a", "-e", "-l", "-v", "-p", "-u", "-w"]);
const RUN_SHORT_BOOLEAN_OPTIONS = new Set(["-i", "-d", "-t"]);
const DOCKER_GLOBAL_OPTIONS_WITH_VALUE = new Set([
  "--config", "--context", "--host", "--log-level", "--tlscacert", "--tlscert", "--tlskey", "-H",
]);
const DOCKER_GLOBAL_BOOLEAN_OPTIONS = new Set(["--debug", "--tls", "--tlsverify", "-D"]);
const SAFE_CAPTURE_PACKAGE_CATEGORIES = new Map([
  ["@desarrolloseguro/core", "core_package"],
  ["@desarrolloseguro/persistence", "persistence_package"],
  ["parse5", "parse5"],
  ["playwright", "playwright"],
  ["playwright-core", "playwright_core"],
  ["puppeteer-core", "puppeteer_core"],
  ["lighthouse", "lighthouse"],
  ["pg", "postgres_client"],
]);
const RUN_OPTIONS_WITH_VALUE = new Set([
  "--add-host", "--annotation", "--attach", "--blkio-weight", "--cap-add", "--cap-drop",
  "--cgroup-parent", "--cgroupns", "--cidfile", "--cpu-period", "--cpu-quota", "--cpu-rt-period",
  "--cpu-rt-runtime", "--cpu-shares", "--cpus", "--cpuset-cpus", "--cpuset-mems", "--device",
  "--device-cgroup-rule", "--device-read-bps", "--device-read-iops", "--device-write-bps",
  "--device-write-iops", "--dns", "--dns-opt", "--dns-option", "--dns-search", "--domainname",
  "--entrypoint", "--env", "--env-file", "--expose", "--gpus", "--group-add", "--health-cmd",
  "--health-interval", "--health-retries", "--health-start-period", "--health-timeout", "--hostname",
  "--ip", "--ip6", "--ipc", "--isolation", "--kernel-memory", "--label", "--link", "--link-local-ip",
  "--log-driver", "--log-opt", "--mac-address", "--memory", "--memory-reservation", "--memory-swap",
  "--memory-swappiness", "--mount", "--name", "--network", "--network-alias", "--oom-score-adj",
  "--pid", "--pids-limit", "--platform", "--publish", "--restart", "--runtime", "--security-opt",
  "--shm-size", "--stop-signal", "--stop-timeout", "--storage-opt", "--sysctl", "--tmpfs", "--ulimit",
  "--user", "--userns", "--uts", "--volume", "--volumes-from", "--workdir",
]);

/** Validates the test-only shim configuration before it invokes any Docker command. */
export function resolveLabDockerShimConfiguration(environment) {
  const runId = environment.DS_LAB_RUN_ID;
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId)) {
    throw new Error("lab_docker_run_id_invalid");
  }

  const normalizedRunId = runId.toLowerCase();
  const expectedBrokerImage = `${LAB_BROKER_IMAGE_REPOSITORY}:${normalizedRunId}`;
  const expectedPrivacyImage = `${LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY}:${normalizedRunId}`;
  const expectedBrowserImage = `desarrolloseguro-public-audit-lab-privacy-browser:${normalizedRunId}`;
  if (environment.DS_LAB_BROKER_IMAGE !== expectedBrokerImage ||
      environment.DS_LAB_PRIVACY_EGRESS_IMAGE !== expectedPrivacyImage ||
      typeof environment.DS_LAB_PRIVACY_EGRESS_IMAGE_ID !== "string" ||
      !/^sha256:[a-f0-9]{64}$/u.test(environment.DS_LAB_PRIVACY_EGRESS_IMAGE_ID) ||
      environment.DS_LAB_PRIVACY_BROWSER_IMAGE !== expectedBrowserImage ||
      typeof environment.DS_LAB_PRIVACY_BROWSER_IMAGE_ID !== "string" ||
      !/^sha256:[a-f0-9]{64}$/u.test(environment.DS_LAB_PRIVACY_BROWSER_IMAGE_ID)) {
    throw new Error("lab_docker_image_scope_invalid");
  }

  const realDockerBinary = environment.DS_LAB_DOCKER_REAL_BIN ?? LAB_DOCKER_REAL_BINARY;
  if (typeof realDockerBinary !== "string" || !isAbsolute(realDockerBinary) || realDockerBinary.includes("\0") ||
      realDockerBinary === process.argv[1]) {
    throw new Error("lab_docker_binary_invalid");
  }

  const hostname = `scan-${normalizedRunId}.example.net`;
  const fixtureAlias = `public-audit-fixture-${normalizedRunId}`;
  const fixtureAddress = readPrivateFixtureAddress(environment.DS_LAB_FIXTURE_ADDRESS);
  return Object.freeze({
    runId: normalizedRunId,
    realDockerBinary,
    brokerImage: expectedBrokerImage,
    privacyEgressImage: expectedPrivacyImage,
    privacyEgressImageId: environment.DS_LAB_PRIVACY_EGRESS_IMAGE_ID,
    privacyBrowserImage: expectedBrowserImage,
    privacyBrowserImageId: environment.DS_LAB_PRIVACY_BROWSER_IMAGE_ID,
    hostname,
    fixtureAlias,
    fixtureAddress,
    certificatePath: LAB_CERTIFICATE_PATH,
    captureDiagnosticsPath: `${LAB_CAPTURE_DIAGNOSTICS_PREFIX}${normalizedRunId}.jsonl`,
    resourceLabel: LAB_RESOURCE_LABEL,
  });
}

/** Rewrites only Docker resource-creation calls made by the real coordinator. */
export function rewriteLabDockerArguments(args, configuration) {
  if (!Array.isArray(args) || args.some((argument) => typeof argument !== "string")) {
    throw new Error("lab_docker_arguments_invalid");
  }
  const commandIndex = findDockerCommandIndex(args);
  if (commandIndex === null) return [...args];
  const dockerOptions = args.slice(0, commandIndex);
  const command = args.slice(commandIndex);
  let rewrittenCommand = command;
  if (command[0] === "run") {
    rewrittenCommand = rewriteRunArguments(command, configuration);
  } else if (command[0] === "volume" && command[1] === "create") {
    rewrittenCommand = addResourceLabel(command, 2, configuration);
  } else if (command[0] === "network" && command[1] === "create") {
    rewrittenCommand = addResourceLabel(command, 2, configuration);
  }
  return [...dockerOptions, ...rewrittenCommand];
}

function findDockerCommandIndex(args) {
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (!argument.startsWith("-")) return index;
    const equalsIndex = argument.indexOf("=");
    const option = equalsIndex >= 0 ? argument.slice(0, equalsIndex) : argument;
    if (DOCKER_GLOBAL_OPTIONS_WITH_VALUE.has(option)) {
      if (equalsIndex < 0) {
        index += 1;
        if (index >= args.length) throw new Error("lab_docker_global_option_value_missing");
      }
      continue;
    }
    if (DOCKER_GLOBAL_BOOLEAN_OPTIONS.has(option) && equalsIndex < 0) continue;
    throw new Error("lab_docker_global_option_unsupported");
  }
  return null;
}

function rewriteRunArguments(args, configuration) {
  const imageIndex = findRunImageIndex(args);
  const image = args[imageIndex];
  const imageIsBroker = image === configuration.brokerImage;
  const imageIsPrivacyProxy = image === configuration.privacyEgressImage ||
    image === configuration.privacyEgressImageId;
  const imageIsCaptureBrowser = image === configuration.privacyBrowserImageId;
  const rewritten = [...args];
  const reservedLabel = `${configuration.resourceLabel}=`;
  const existingLabel = args.slice(1, imageIndex).find((argument, index, prefix) =>
    (argument === "--label" || argument === "-l") && prefix[index + 1]?.startsWith(reservedLabel) ||
    argument.startsWith(`--label=${reservedLabel}`),
  );
  if (existingLabel) throw new Error("lab_docker_reserved_label_supplied");

  const injected = [];
  if (imageIsBroker || imageIsPrivacyProxy) {
    assertNoLabEnvironmentOverrides(args.slice(1, imageIndex));
    injected.push(...labEnvironmentArguments(configuration, imageIsBroker ? "broker" : "privacy"));
  }
  if (imageIsCaptureBrowser && args.slice(imageIndex + 1).includes(LAB_CAPTURE_SESSION_ENTRYPOINT)) {
    assertExactCaptureSessionInvocation(args, imageIndex);
    assertNoLabEnvironmentOverrides(args.slice(1, imageIndex));
    assertCaptureSessionRuntimeOptions(args.slice(1, imageIndex));
    injected.push("--env", `DS_LAB_CAPTURE_HOSTNAME=${configuration.hostname}`);
    rewritten.splice(imageIndex + 1, args.length - imageIndex - 1,
      LAB_CAPTURE_NSS_ENTRYPOINT, LAB_CAPTURE_SESSION_ENTRYPOINT);
  }
  injected.push("--label", `${configuration.resourceLabel}=${configuration.runId}`);
  rewritten.splice(imageIndex, 0, ...injected);
  return rewritten;
}

function assertExactCaptureSessionInvocation(args, imageIndex) {
  const options = args.slice(1, imageIndex);
  const entrypoints = readOptionValues(options, "--entrypoint");
  if (args.length !== imageIndex + 2 || args[imageIndex + 1] !== LAB_CAPTURE_SESSION_ENTRYPOINT ||
      entrypoints.length !== 1 || entrypoints[0] !== "node") {
    throw new Error("lab_docker_capture_invocation_invalid");
  }
}

function assertCaptureSessionRuntimeOptions(options) {
  const { networkName } = resolveCaptureNetworkIdentity(options);
  const names = readOptionValues(options, "--name");
  const labels = readOptionValues(options, "--label", "-l");
  const runLabel = labels.find((label) => label.startsWith("io.desarrolloseguro.runId="));
  const analysisLabel = labels.find((label) => label.startsWith("io.desarrolloseguro.analysisId="));
  const roleLabel = labels.find((label) => label.startsWith("io.desarrolloseguro.role="));
  const analysisId = analysisLabel?.slice("io.desarrolloseguro.analysisId=".length);
  if (names.length !== 1 || names[0] !== `development-security-public-capture-${runLabel?.slice("io.desarrolloseguro.runId=".length)}` ||
      labels.length !== 3 || runLabel !== `io.desarrolloseguro.runId=${networkName.slice("development-security-public-".length)}` ||
      !analysisId || !CAPTURE_UUID_PATTERN.test(analysisId) || roleLabel !== "io.desarrolloseguro.role=public-audit-capture-browser") {
    throw new Error("lab_docker_capture_runtime_options_invalid");
  }
  const expected = [
    "--interactive", "--name", names[0],
    "--label", runLabel,
    "--label", analysisLabel,
    "--label", roleLabel,
    "--network", networkName,
    "--read-only", "--user", "1001:1001",
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--pids-limit", "128", "--memory", "1024m", "--memory-swap", "1024m",
    "--cpus", "1", "--shm-size", "128m", "--log-driver", "none",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
    "--env", "HOME=/tmp", "--env", "XDG_CACHE_HOME=/tmp/.cache",
    "--env", "DS_PUBLIC_AUDIT_PROXY_URL=http://public-capture-proxy:3128",
    "--entrypoint", "node",
  ];
  if (!arraysEqual(options, expected)) throw new Error("lab_docker_capture_runtime_options_invalid");
}

function arraysEqual(actual, expected) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function resolveCaptureNetworkIdentity(options) {
  const names = readOptionValues(options, "--name");
  const networks = readOptionValues(options, "--network");
  const nameMatch = names.length === 1
    ? names[0].match(/^development-security-public-capture-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/u)
    : null;
  if (!nameMatch) throw new Error("lab_docker_capture_container_name_invalid");
  const runId = nameMatch[1];
  const networkName = `development-security-public-${runId}`;
  if (!CAPTURE_UUID_PATTERN.test(runId) || networks.length !== 1 || networks[0] !== networkName) {
    throw new Error("lab_docker_capture_network_invalid");
  }
  return Object.freeze({ networkName, runId });
}

function readOptionValues(options, name, shortName) {
  const values = [];
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    if (option === name || option === shortName) {
      const value = options[index + 1];
      if (typeof value !== "string") throw new Error("lab_docker_capture_option_value_missing");
      values.push(value);
      index += 1;
    } else if (option.startsWith(`${name}=`)) {
      values.push(option.slice(name.length + 1));
    }
  }
  return values;
}

function assertNoLabEnvironmentOverrides(options) {
  for (let index = 0; index < options.length; index += 1) {
    const argument = options[index];
    if (argument === "--env-file" || argument.startsWith("--env-file=")) {
      throw new Error("lab_docker_lab_image_env_file_forbidden");
    }
    if (argument === "--env" || argument === "-e") {
      const value = options[index + 1];
      if (typeof value !== "string") throw new Error("lab_docker_run_option_value_missing");
      if (value.startsWith("DS_LAB_")) throw new Error("lab_docker_lab_environment_override_forbidden");
      index += 1;
      continue;
    }
    if ((argument.startsWith("--env=") || argument.startsWith("-e")) &&
        argument.slice(argument.startsWith("--env=") ? "--env=".length : 2).startsWith("DS_LAB_")) {
      throw new Error("lab_docker_lab_environment_override_forbidden");
    }
  }
}

function findRunImageIndex(args) {
  for (let index = 1; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--") {
      throw new Error("lab_docker_run_image_missing");
    }
    if (!argument.startsWith("-")) return index;
    const equalsIndex = argument.indexOf("=");
    const option = equalsIndex >= 0 ? argument.slice(0, equalsIndex) : argument;
    if (RUN_OPTIONS_WITH_VALUE.has(option)) {
      if (equalsIndex < 0) {
        index += 1;
        if (index >= args.length) throw new Error("lab_docker_run_option_value_missing");
      }
    } else if (RUN_BOOLEAN_OPTIONS.has(option)) {
      continue;
    } else if (RUN_SHORT_OPTIONS_WITH_VALUE.has(option)) {
      index += 1;
      if (index >= args.length) throw new Error("lab_docker_run_option_value_missing");
    } else if (RUN_SHORT_BOOLEAN_OPTIONS.has(option)) {
      continue;
    } else if (/^-[idt]+$/u.test(option)) {
      continue;
    } else {
      throw new Error("lab_docker_run_option_unsupported");
    }
  }
  throw new Error("lab_docker_run_image_missing");
}

function addResourceLabel(args, firstOptionIndex, configuration) {
  const resourceNameIndex = findCreateResourceNameIndex(args, firstOptionIndex);
  const reservedLabelPrefix = `${configuration.resourceLabel}=`;
  const labelIndex = args.findIndex((argument, index) =>
    index >= firstOptionIndex && ((argument === "--label" || argument === "-l") && args[index + 1]?.startsWith(reservedLabelPrefix) ||
      argument.startsWith(`--label=${reservedLabelPrefix}`)),
  );
  if (labelIndex >= 0) throw new Error("lab_docker_reserved_label_supplied");
  const rewritten = [...args];
  rewritten.splice(resourceNameIndex, 0, "--label", `${configuration.resourceLabel}=${configuration.runId}`);
  return rewritten;
}

function findCreateResourceNameIndex(args, firstOptionIndex) {
  for (let index = firstOptionIndex; index < args.length; index += 1) {
    const argument = args[index];
    const equalsIndex = argument.indexOf("=");
    const option = equalsIndex >= 0 ? argument.slice(0, equalsIndex) : argument;
    if (argument === "--label" || argument === "-l" || argument === "--driver" || argument === "--opt" ||
        argument === "--scope" || argument === "--config-from" || argument === "--ipam-driver" ||
        argument === "--ipam-opt" || argument === "--subnet" || argument === "--ip-range" ||
        argument === "--gateway" || argument === "--aux-address") {
      index += 1;
      if (index >= args.length) throw new Error("lab_docker_create_option_value_missing");
      continue;
    }
    if (equalsIndex >= 0 && (option === "--label" || CREATE_OPTIONS_WITH_VALUE.has(option))) continue;
    if (CREATE_BOOLEAN_OPTIONS.has(option) && equalsIndex < 0) continue;
    if (argument.startsWith("-")) throw new Error("lab_docker_create_option_unsupported");
    return index;
  }
  throw new Error("lab_docker_create_name_missing");
}

function labEnvironmentArguments(configuration, kind) {
  const common = [
    ["DS_LAB_RUN_ID", configuration.runId],
    ["DS_LAB_HOSTNAME", configuration.hostname],
    ["DS_LAB_FIXTURE_ALIAS", configuration.fixtureAlias],
    ["DS_LAB_FIXTURE_CA_FILE", configuration.certificatePath],
    ["DS_LAB_FIXTURE_HTTPS_PORT", "8443"],
    ["DS_LAB_FIXTURE_HTTP_PORT", "8080"],
    ...(configuration.fixtureAddress ? [["DS_LAB_FIXTURE_ADDRESS", configuration.fixtureAddress]] : []),
  ];
  const broker = [
    ["DS_LAB_FIXTURE_HOST", configuration.fixtureAlias],
    ["DS_LAB_CA_FILE", configuration.certificatePath],
    ["DS_LAB_HTTPS_PORT", "8443"],
    ["DS_LAB_HTTP_PORT", "8080"],
  ];
  const privacy = [["DS_LAB_PRIVACY_PROXY_PORT", "3128"]];
  return [...common, ...(kind === "broker" ? broker : privacy)]
    .flatMap(([name, value]) => ["--env", `${name}=${value}`]);
}

function readPrivateFixtureAddress(value) {
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string" || !isIPv4(value)) throw new Error("lab_docker_fixture_address_invalid");
  const [first, second] = value.split(".").map(Number);
  if (first !== 10 && !(first === 172 && second >= 16 && second <= 31) && !(first === 192 && second === 168)) {
    throw new Error("lab_docker_fixture_address_invalid");
  }
  return value;
}

/** Executes the real Docker CLI while preserving the runner's stdin/stdout/stderr contract. */
export function runLabDockerCli(
  args,
  environment = process.env,
  spawnChild = spawn,
  inspectCaptureNetwork = inspectDockerCaptureNetwork,
) {
  const configuration = resolveLabDockerShimConfiguration(environment);
  const captureSession = isLabCaptureSessionRequest(args, configuration);
  let rewrittenArguments;
  try {
    if (captureSession) {
      const commandIndex = findDockerCommandIndex(args);
      const command = args.slice(commandIndex);
      const imageIndex = findRunImageIndex(command);
      const identity = resolveCaptureNetworkIdentity(command.slice(1, imageIndex));
      const inspection = inspectCaptureNetwork(
        configuration.realDockerBinary,
        args.slice(0, commandIndex),
        identity.networkName,
        identity.runId,
      );
      if (!isValidCaptureNetworkInspection(inspection, identity)) {
        throw new Error("lab_docker_capture_network_invalid");
      }
    }
    rewrittenArguments = rewriteLabDockerArguments(args, configuration);
  } catch (error) {
    if (captureSession) {
      appendCaptureDiagnostic(configuration, {
        ...createLabCaptureDockerDiagnostic({ stage: "shim_rejected" }),
        errorCode: safeLabDockerShimErrorCode(error),
      });
    }
    throw error;
  }
  if (captureSession) return runCaptureDockerCli(configuration, rewrittenArguments, spawnChild);

  const child = spawnChild(configuration.realDockerBinary, rewrittenArguments, { stdio: "inherit" });
  let finished = false;
  const forwardSignals = new Map();
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    const handler = () => child.kill(signal);
    forwardSignals.set(signal, handler);
    process.once(signal, handler);
  }
  child.once("error", () => {
    finished = true;
    removeForwardedSignals(forwardSignals);
    process.stderr.write("lab_docker_command_failed\n");
    process.exitCode = 127;
  });
  child.once("exit", (code) => {
    if (finished) return;
    finished = true;
    removeForwardedSignals(forwardSignals);
    process.exitCode = code ?? 1;
  });
}

/** Inspects only the expected per-session network through the same Docker daemon. */
export function inspectDockerCaptureNetwork(dockerBinary, dockerOptions, networkName, runId, spawnSynchronous = spawnSync) {
  if (!CAPTURE_UUID_PATTERN.test(runId) || networkName !== `development-security-public-${runId}`) return null;
  const format = `{{.Name}}|{{.Internal}}|{{index .Labels "${LAB_CAPTURE_NETWORK_RUN_LABEL}"}}|{{index .Labels "${LAB_CAPTURE_NETWORK_ROLE_LABEL}"}}`;
  const result = spawnSynchronous(dockerBinary, [...dockerOptions, "network", "inspect", "--format", format, networkName], {
    encoding: "utf8",
    maxBuffer: 4_096,
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 5_000,
  });
  if (result.error || result.status !== 0 || typeof result.stdout !== "string") return null;
  const fields = result.stdout.trim().split("|");
  if (fields.length !== 4) return null;
  return {
    name: fields[0],
    internal: fields[1] === "true",
    runId: fields[2],
    role: fields[3],
  };
}

export function isValidCaptureNetworkInspection(inspection, identity) {
  return inspection !== null && typeof inspection === "object" &&
    inspection.name === identity.networkName && inspection.internal === true &&
    inspection.runId === identity.runId && inspection.role === LAB_CAPTURE_NETWORK_ROLE;
}

/** Recognizes only the pinned browser image plus the exact session runtime entrypoint. */
export function isLabCaptureSessionRequest(args, configuration) {
  return Array.isArray(args) && args.includes(configuration.privacyBrowserImageId) &&
    args.includes(LAB_CAPTURE_SESSION_ENTRYPOINT);
}

/** Projects Docker child output to allowlisted counts and error codes only. */
export function createLabCaptureDockerDiagnostic({
  stage,
  exitCode = null,
  signal = null,
  stdoutBytes = 0,
  stderrBytes = 0,
  stderr = "",
  errorCode,
}) {
  const stages = new Set(["docker_cli_started", "docker_cli_exited", "docker_cli_spawn_failed", "shim_rejected"]);
  if (!stages.has(stage) || (exitCode !== null && !Number.isSafeInteger(exitCode)) ||
      (signal !== null && !["SIGINT", "SIGTERM", "SIGHUP", "SIGKILL"].includes(signal)) ||
      !Number.isSafeInteger(stdoutBytes) || stdoutBytes < 0 ||
      !Number.isSafeInteger(stderrBytes) || stderrBytes < 0 ||
      (errorCode !== undefined && errorCode !== null &&
        !SAFE_CAPTURE_ERROR_CODES.has(errorCode) && !SAFE_LAB_DOCKER_ERROR_CODES.has(errorCode))) {
    throw new Error("lab_capture_diagnostic_invalid");
  }
  return Object.freeze({
    event: "lab_capture_docker_diagnostic",
    stage,
    exitCode,
    signal,
    stdoutBytes,
    stderrBytes,
    errorCode: errorCode ?? safeCaptureStderrCode(stderr) ??
      (stage === "docker_cli_exited" && exitCode !== null && exitCode !== 0 ? "docker_capture_child_exit" : null),
    stderrComponent: safeCaptureStderrComponent(stderr),
    stderrErrorType: safeCaptureStderrErrorType(stderr),
    stderrFailureKind: safeCaptureStderrFailureKind(stderr),
    missingDependency: safeCaptureStderrMissingDependency(stderr),
  });
}

function safeCaptureStderrMissingDependency(stderr) {
  if (typeof stderr !== "string" || stderr.length === 0) return "none";
  const firstEightLines = stderr.split(/\r?\n/u).slice(0, 8).join("\n");
  if (!/ERR_MODULE_NOT_FOUND|Cannot find (?:module|package)/u.test(firstEightLines)) return "unknown";
  const specifier = /Cannot find (?:module|package)\s+['"]([^'"]+)['"]/u.exec(firstEightLines)?.[1];
  if (!specifier) return "unknown";
  if (/public-audit-capture-session-executor-entrypoint\.js/u.test(specifier)) return "capture_session_entrypoint";
  if (/\/apps\/desarrollo-seguro\/core\/(?:dist|package\.json)(?:\/|$)/u.test(specifier)) return "core_package";
  if (/\/apps\/desarrollo-seguro\/persistence\/(?:dist|package\.json)(?:\/|$)/u.test(specifier)) return "persistence_package";
  const packagePath = /(?:^|\/)node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)(?:\/|$)/u.exec(specifier)?.[1];
  const scopedPackage = /^(@[^/]+\/[^/]+)(?:\/|$)/u.exec(specifier)?.[1];
  const packageName = scopedPackage ?? packagePath ?? specifier.split("/", 1)[0];
  return SAFE_CAPTURE_PACKAGE_CATEGORIES.get(packageName) ?? "other";
}

function safeCaptureStderrErrorType(stderr) {
  if (typeof stderr !== "string") return "unknown";
  const firstEightLines = stderr.split(/\r?\n/u).slice(0, 8);
  const errorHeader = firstEightLines.map((line) => line.trim()).find((line) =>
    /^(?:Error|TypeError|RangeError|SyntaxError|ReferenceError|SystemError)(?:\s+\[ERR_[A-Z0-9_]+\])?:/u.test(line),
  ) ?? "";
  const match = /^(Error|TypeError|RangeError|SyntaxError|ReferenceError|SystemError)(?:\s+\[ERR_[A-Z0-9_]+\])?:/u.exec(errorHeader);
  if (!match) return "unknown";
  if (match[1] === "SystemError" || (match[1] === "Error" && /\[ERR_[A-Z0-9_]+\]/u.test(errorHeader))) {
    return "system_error";
  }
  if (match[1] === "TypeError") return "type_error";
  if (match[1] === "RangeError") return "range_error";
  if (match[1] === "SyntaxError") return "syntax_error";
  if (match[1] === "ReferenceError") return "reference_error";
  return "error";
}

function safeCaptureStderrFailureKind(stderr) {
  if (typeof stderr !== "string" || stderr.length === 0) return "none";
  const firstEightLines = stderr.split(/\r?\n/u).slice(0, 8).join("\n");
  if (/Cannot find module\b/u.test(firstEightLines)) return "module_not_found";
  if (/Cannot find package\b/u.test(firstEightLines)) return "package_not_found";
  if (/ERR_UNKNOWN_FILE_EXTENSION|Unknown file extension/u.test(firstEightLines)) return "unknown_file_extension";
  if (/ERR_INVALID_ARG_(?:TYPE|VALUE)|Invalid argument\b/u.test(firstEightLines)) return "invalid_argument";
  if (/\b(?:EPIPE|ERR_STREAM_WRITE_AFTER_END|ERR_STREAM_PREMATURE_CLOSE)\b|write after end|stream closed/iu.test(firstEightLines)) {
    return "stream_closed";
  }
  if (/\b(?:browserType|chromium)\.launch\b|Failed to launch browser|Executable doesn't exist/iu.test(firstEightLines)) {
    return "playwright_launch_failed";
  }
  return "unknown";
}

function safeCaptureStderrComponent(stderr) {
  if (typeof stderr !== "string") return "unknown";
  const lines = stderr.split(/\r?\n/u);
  if (lines.some((line) => /^\s*(?:docker:\s*)?Error response from daemon:/u.test(line))) return "docker_daemon";
  const stackFrames = lines.filter((line) => /^\s*at\s/u.test(line));
  if (stackFrames.some((line) => /(?:^|\/)lab-capture-nss-entrypoint\.mjs(?::\d+:\d+)?(?:\)|$)/u.test(line))) return "nss";
  if (stackFrames.some((line) => /(?:^|\/)node_modules\/(?:\.pnpm\/)?playwright(?:-core)?(?:@[^/]+)?(?:\/|@)/u.test(line))) return "playwright";
  if (stackFrames.some((line) => /(?:^|\/)public-audit-capture-session-[a-z0-9-]+(?:\.(?:js|mjs|ts))?(?::\d+:\d+)?(?:\)|$)/u.test(line))) return "capture_runtime";
  if (stackFrames.some((line) => /(?:^|[ (])node:(?:internal|events|process|timers)(?:\/|\b)/u.test(line))) return "node_runtime";
  return "unknown";
}

function safeCaptureStderrCode(stderr) {
  if (typeof stderr !== "string") return null;
  const lines = stderr.split(/\r?\n/u).map((line) => line.trim());
  const knownCode = lines.map((line) => {
    if (SAFE_CAPTURE_ERROR_CODES.has(line)) return line;
    const nodeError = /^Error(?:\s+\[[A-Z][A-Z0-9_]*\])?:\s*([a-z][a-z0-9_]+)$/u.exec(line);
    return nodeError && SAFE_CAPTURE_ERROR_CODES.has(nodeError[1]) ? nodeError[1] : null;
  }).find((line) => line !== null);
  if (knownCode) return knownCode;
  const normalized = stderr.toLowerCase();
  if (normalized.includes("network") && normalized.includes("not found")) return "docker_network_missing";
  if (normalized.includes("no such image") || normalized.includes("pull access denied") ||
      normalized.includes("repository does not exist")) return "docker_image_unavailable";
  if (normalized.includes("container name") && normalized.includes("already in use")) return "docker_container_name_conflict";
  if (normalized.includes("permission denied") || normalized.includes("operation not permitted")) return "docker_permission_denied";
  if (normalized.includes("invalid mount config") || normalized.includes("mounts denied") ||
      normalized.includes("mount source path does not exist")) return "docker_mount_invalid";
  if (normalized.includes("failed to create task") || normalized.includes("failed to start shim") ||
      normalized.includes("error creating container")) return "docker_container_start_failed";
  return null;
}

const SAFE_CAPTURE_ERROR_CODES = new Set([
  "docker_capture_child_exit",
  "lab_capture_nss_environment_invalid",
  "lab_capture_nss_certificate_invalid",
  "lab_capture_nss_bootstrap_failed",
  "lab_capture_nss_session_start_failed",
  "public_audit_capture_session_protocol_invalid",
  "public_audit_capture_session_command_invalid",
  "public_audit_capture_session_event_invalid",
  "public_audit_capture_session_open_failed",
  "public_audit_capture_session_browser_launch_failed",
  "public_audit_capture_session_browser_context_failed",
  "public_audit_capture_session_browser_page_failed",
  "public_audit_capture_session_cdp_attach_failed",
  "public_audit_capture_session_network_observer_start_failed",
  "public_audit_capture_session_cleanup_failed",
  "public_audit_capture_session_input_too_large",
  "public_audit_capture_session_frame_count_exceeded",
  "public_audit_capture_session_framing_invalid",
  "public_audit_capture_session_child_closed",
  "public_audit_capture_session_input_failed",
  "public_audit_capture_session_failed",
]);
const SAFE_LAB_DOCKER_ERROR_CODES = new Set([
  "lab_docker_arguments_invalid",
  "lab_docker_binary_invalid",
  "lab_docker_capture_container_name_invalid",
  "lab_docker_capture_invocation_invalid",
  "lab_docker_capture_network_invalid",
  "lab_docker_capture_option_value_missing",
  "lab_docker_capture_runtime_options_invalid",
  "lab_docker_command_failed",
  "lab_docker_create_name_missing",
  "lab_docker_create_option_unsupported",
  "lab_docker_create_option_value_missing",
  "lab_docker_fixture_address_invalid",
  "lab_docker_global_option_unsupported",
  "lab_docker_global_option_value_missing",
  "lab_docker_image_scope_invalid",
  "lab_docker_lab_environment_override_forbidden",
  "lab_docker_lab_image_env_file_forbidden",
  "lab_docker_reserved_label_supplied",
  "lab_docker_run_id_invalid",
  "lab_docker_run_image_missing",
  "lab_docker_run_option_unsupported",
  "lab_docker_run_option_value_missing",
]);

function safeLabDockerShimErrorCode(error) {
  const code = error instanceof Error ? error.message : "";
  return SAFE_LAB_DOCKER_ERROR_CODES.has(code) ? code : "lab_docker_command_failed";
}

function appendCaptureDiagnostic(configuration, diagnostic) {
  try {
    appendFileSync(configuration.captureDiagnosticsPath, `${JSON.stringify(diagnostic)}\n`, { mode: 0o600 });
  } catch {
    // Lab diagnostics are best effort and must not change capture behavior.
  }
}

function runCaptureDockerCli(configuration, args, spawnChild) {
  appendCaptureDiagnostic(configuration, createLabCaptureDockerDiagnostic({ stage: "docker_cli_started" }));
  let child;
  try {
    child = spawnChild(configuration.realDockerBinary, args, { stdio: ["pipe", "pipe", "pipe"] });
  } catch {
    appendCaptureDiagnostic(configuration, createLabCaptureDockerDiagnostic({ stage: "docker_cli_spawn_failed" }));
    process.stderr.write("lab_docker_command_failed\n");
    process.exitCode = 127;
    return;
  }

  let stdoutBytes = 0;
  let stderrBytes = 0;
  let stderr = Buffer.alloc(0);
  let finished = false;
  const signalHandlers = new Map();
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    const handler = () => child.kill(signal);
    signalHandlers.set(signal, handler);
    process.once(signal, handler);
  }
  child.stdout?.on("data", (chunk) => {
    stdoutBytes += chunk.byteLength;
    process.stdout.write(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    stderrBytes += chunk.byteLength;
    if (stderr.byteLength < 4 * 1024) {
      stderr = Buffer.concat([stderr, Buffer.from(chunk).subarray(0, 4 * 1024 - stderr.byteLength)]);
    }
  });
  child.once("error", () => {
    if (finished) return;
    finished = true;
    removeForwardedSignals(signalHandlers);
    appendCaptureDiagnostic(configuration, createLabCaptureDockerDiagnostic({
      stage: "docker_cli_spawn_failed", stdoutBytes, stderrBytes, stderr: stderr.toString("utf8"),
    }));
    process.exitCode = 127;
  });
  child.once("close", (code, signal) => {
    if (finished) return;
    finished = true;
    removeForwardedSignals(signalHandlers);
    appendCaptureDiagnostic(configuration, createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited",
      exitCode: code,
      signal,
      stdoutBytes,
      stderrBytes,
      stderr: stderr.toString("utf8"),
    }));
    process.exitCode = code ?? 1;
  });
  process.stdin.pipe(child.stdin);
}

function removeForwardedSignals(signalHandlers) {
  for (const [signal, handler] of signalHandlers) process.removeListener(signal, handler);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runLabDockerCli(process.argv.slice(2));
  } catch (error) {
    const code = error instanceof Error && /^lab_docker_[a-z_]+$/u.test(error.message)
      ? error.message
      : "lab_docker_command_failed";
    process.stderr.write(`${code}\n`);
    process.exitCode = 64;
  }
}
