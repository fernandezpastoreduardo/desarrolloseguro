import { describe, expect, it, vi } from "vitest";
import {
  LAB_BROKER_IMAGE_REPOSITORY,
  LAB_CAPTURE_SESSION_ENTRYPOINT,
  LAB_CERTIFICATE_PATH,
  LAB_DOCKER_REAL_BINARY,
  LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY,
  LAB_RESOURCE_LABEL,
  createLabCaptureDockerDiagnostic,
  inspectDockerCaptureNetwork,
  isLabCaptureSessionRequest,
  isValidCaptureNetworkInspection,
  resolveLabDockerShimConfiguration,
  rewriteLabDockerArguments,
  runLabDockerCli,
} from "./lab-docker-cli.mjs";
import { parseLabCaptureDiagnostics } from "./lab-capture-diagnostics.mjs";

const RUN_ID = "7f2e9120-29dc-4c55-8568-9d3773b9";
const SESSION_RUN_ID = "a14f597c-6450-48f6-8ca0-c3ef3c8b49bd";
const ANALYSIS_ID = "3ea07846-d37c-4274-9979-51602e35db12";

function environment(overrides = {}) {
  return {
    DS_LAB_RUN_ID: RUN_ID,
    DS_LAB_BROKER_IMAGE: `${LAB_BROKER_IMAGE_REPOSITORY}:${RUN_ID}`,
    DS_LAB_PRIVACY_EGRESS_IMAGE: `${LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY}:${RUN_ID}`,
    DS_LAB_PRIVACY_EGRESS_IMAGE_ID: `sha256:${"a".repeat(64)}`,
    DS_LAB_PRIVACY_BROWSER_IMAGE: `desarrolloseguro-public-audit-lab-privacy-browser:${RUN_ID}`,
    DS_LAB_PRIVACY_BROWSER_IMAGE_ID: `sha256:${"b".repeat(64)}`,
      DS_LAB_CAPTURE_NETWORK: `development-security-public-${RUN_ID}`,
    DS_LAB_DOCKER_REAL_BIN: LAB_DOCKER_REAL_BINARY,
    ...overrides,
  };
}

function config(overrides = {}) {
  return resolveLabDockerShimConfiguration(environment(overrides));
}

describe("public audit lab Docker CLI shim", () => {
  it("requires a strict run id and images tagged for that exact run", () => {
    expect(config()).toMatchObject({
      runId: RUN_ID,
      brokerImage: `${LAB_BROKER_IMAGE_REPOSITORY}:${RUN_ID}`,
      privacyEgressImage: `${LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY}:${RUN_ID}`,
      privacyEgressImageId: `sha256:${"a".repeat(64)}`,
      hostname: `scan-${RUN_ID}.example.net`,
      fixtureAlias: `public-audit-fixture-${RUN_ID}`,
      certificatePath: LAB_CERTIFICATE_PATH,
    });
    expect(() => config({ DS_LAB_RUN_ID: "../main" })).toThrow("lab_docker_run_id_invalid");
    expect(() => config({ DS_LAB_RUN_ID: "UPPERCASE" })).toThrow("lab_docker_run_id_invalid");
    expect(() => config({ DS_LAB_BROKER_IMAGE: "desarrolloseguro-egress-broker:local" }))
      .toThrow("lab_docker_image_scope_invalid");
    expect(() => config({ DS_LAB_PRIVACY_EGRESS_IMAGE: "desarrolloseguro-privacy-egress:local" }))
      .toThrow("lab_docker_image_scope_invalid");
    expect(() => config({ DS_LAB_PRIVACY_EGRESS_IMAGE_ID: "sha256:not-an-image-id" }))
      .toThrow("lab_docker_image_scope_invalid");
    expect(() => config({ DS_LAB_FIXTURE_ADDRESS: "203.0.113.9" }))
      .toThrow("lab_docker_fixture_address_invalid");
  });

  it("passes inspection, cleanup and unrelated Docker commands through unchanged", () => {
    const configuration = config();
    for (const args of [
      ["info", "--format", "{{.ServerVersion}}"],
      ["--host", "unix:///var/run/docker.sock", "info", "--format", "{{.ServerVersion}}"],
      ["ps", "--all", "--quiet"],
      ["rm", "--force", "unrelated-container"],
      ["network", "connect", "existing-network", "existing-container"],
      ["volume", "rm", "existing-volume"],
    ]) {
      expect(rewriteLabDockerArguments(args, configuration)).toEqual(args);
    }
  });

  it("adds the run label to run, volume create and network create without changing existing options", () => {
    const configuration = config();
    expect(rewriteLabDockerArguments([
      "volume", "create", "--label", "io.desarrolloseguro.role=ephemeral-runtime", "run-volume",
    ], configuration)).toEqual([
      "volume", "create", "--label", "io.desarrolloseguro.role=ephemeral-runtime",
      "--label", `${LAB_RESOURCE_LABEL}=${RUN_ID}`, "run-volume",
    ]);
    expect(rewriteLabDockerArguments([
      "network", "create", "--internal", "--label=io.desarrolloseguro.role=ephemeral-privacy", "run-network",
    ], configuration)).toEqual([
      "network", "create", "--internal", "--label=io.desarrolloseguro.role=ephemeral-privacy",
      "--label", `${LAB_RESOURCE_LABEL}=${RUN_ID}`, "run-network",
    ]);
    expect(rewriteLabDockerArguments([
      "--host", "unix:///var/run/docker.sock", "run", "--interactive", "--name", "development-security-executor-job",
      "--network", "none", "--read-only", "--mount", "type=volume,source=runtime,target=/run/runtime",
      "desarrolloseguro-executor:local", "--input",
    ], configuration)).toEqual([
      "--host", "unix:///var/run/docker.sock", "run", "--interactive", "--name", "development-security-executor-job",
      "--network", "none", "--read-only", "--mount", "type=volume,source=runtime,target=/run/runtime",
      "--label", `${LAB_RESOURCE_LABEL}=${RUN_ID}`,
      "desarrolloseguro-executor:local", "--input",
    ]);
  });

  it("injects only fixed run-scoped environment into the exact broker image", () => {
    const configuration = config();
    const args = rewriteLabDockerArguments([
      "--host", "unix:///var/run/docker.sock", "run", "--interactive", "--name", "development-security-broker-job",
      "--network", "lab-egress", "--mount", "type=volume,source=runtime,target=/run/development-security-egress",
      configuration.brokerImage,
    ], configuration);
    expect(args).toEqual(expect.arrayContaining([
      "--env", `DS_LAB_RUN_ID=${RUN_ID}`,
      "--env", `DS_LAB_HOSTNAME=scan-${RUN_ID}.example.net`,
      "--env", `DS_LAB_FIXTURE_ALIAS=public-audit-fixture-${RUN_ID}`,
      "--env", `DS_LAB_FIXTURE_HOST=public-audit-fixture-${RUN_ID}`,
      "--env", `DS_LAB_CA_FILE=${LAB_CERTIFICATE_PATH}`,
      "--env", "DS_LAB_HTTPS_PORT=8443",
      "--env", "DS_LAB_HTTP_PORT=8080",
      "--label", `${LAB_RESOURCE_LABEL}=${RUN_ID}`,
    ]));
    expect(args).not.toContain("--mount=type=bind");
    expect(args.slice(0, 2)).toEqual(["--host", "unix:///var/run/docker.sock"]);
    expect(args.at(-1)).toBe(configuration.brokerImage);
  });

  it("injects only fixed run-scoped environment into the exact privacy proxy image", () => {
    const configuration = config();
    const args = rewriteLabDockerArguments([
      "run", "--detach", "--name", "development-security-privacy-proxy-job",
      "--network", "lab-egress", "--read-only", configuration.privacyEgressImage,
    ], configuration);
    expect(args).toEqual(expect.arrayContaining([
      "--env", `DS_LAB_RUN_ID=${RUN_ID}`,
      "--env", `DS_LAB_HOSTNAME=scan-${RUN_ID}.example.net`,
      "--env", `DS_LAB_FIXTURE_ALIAS=public-audit-fixture-${RUN_ID}`,
      "--env", `DS_LAB_FIXTURE_CA_FILE=${LAB_CERTIFICATE_PATH}`,
      "--env", "DS_LAB_PRIVACY_PROXY_PORT=3128",
      "--env", "DS_LAB_FIXTURE_HTTPS_PORT=8443",
      "--env", "DS_LAB_FIXTURE_HTTP_PORT=8080",
      "--label", `${LAB_RESOURCE_LABEL}=${RUN_ID}`,
    ]));
    expect(args.at(-1)).toBe(configuration.privacyEgressImage);
  });

  it("injects the lab proxy policy when the opener runs its validated immutable image id", () => {
    const configuration = config();
    const args = rewriteLabDockerArguments([
      "run", "--detach", "--name", "development-security-public-proxy-run",
      "--network", "development-security-public-run", "--env", "DS_PRIVACY_MAX_RECEIVED_BYTES=8388608",
      configuration.privacyEgressImageId,
    ], configuration);
    expect(args).toEqual(expect.arrayContaining([
      "--env", `DS_LAB_RUN_ID=${RUN_ID}`,
      "--env", `DS_LAB_HOSTNAME=scan-${RUN_ID}.example.net`,
      "--env", `DS_LAB_FIXTURE_ALIAS=public-audit-fixture-${RUN_ID}`,
      "--env", `DS_LAB_FIXTURE_CA_FILE=${LAB_CERTIFICATE_PATH}`,
      "--env", "DS_LAB_PRIVACY_PROXY_PORT=3128",
      "--env", "DS_LAB_FIXTURE_HTTPS_PORT=8443",
      "--env", "DS_LAB_FIXTURE_HTTP_PORT=8080",
      "--env", "DS_PRIVACY_MAX_RECEIVED_BYTES=8388608",
      "--label", `${LAB_RESOURCE_LABEL}=${RUN_ID}`,
    ]));
    expect(args.at(-1)).toBe(configuration.privacyEgressImageId);
  });

  it("wraps only the exact LAB browser image id and session entrypoint for NSS bootstrap", () => {
    const configuration = config();
    const original = [
      "run", "--interactive", "--name", `development-security-public-capture-${SESSION_RUN_ID}`,
      "--label", `io.desarrolloseguro.runId=${SESSION_RUN_ID}`,
      "--label", `io.desarrolloseguro.analysisId=${ANALYSIS_ID}`,
      "--label", "io.desarrolloseguro.role=public-audit-capture-browser",
      "--network", `development-security-public-${SESSION_RUN_ID}`, "--read-only", "--user", "1001:1001",
      "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
      "--pids-limit", "128", "--memory", "1024m", "--memory-swap", "1024m", "--cpus", "1",
      "--shm-size", "128m", "--log-driver", "none",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
      "--env", "HOME=/tmp", "--env", "XDG_CACHE_HOME=/tmp/.cache",
      "--env", "DS_PUBLIC_AUDIT_PROXY_URL=http://public-capture-proxy:3128",
      "--entrypoint", "node", configuration.privacyBrowserImageId,
      "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js",
    ];
    expect(rewriteLabDockerArguments(original, configuration)).toEqual(expect.arrayContaining([
      "--label", `${LAB_RESOURCE_LABEL}=${RUN_ID}`,
    ]));
    const rewritten = rewriteLabDockerArguments(original, configuration);
    expect(rewritten.slice(rewritten.indexOf(configuration.privacyBrowserImageId) + 1)).toEqual([
      "/workspace/apps/desarrollo-seguro/worker/scripts/public-audit-lab/lab-capture-nss-entrypoint.mjs",
      "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js",
    ]);
    expect(rewritten).not.toContain("--ignore-certificate-errors");

    for (const command of [
      "apps/desarrollo-seguro/worker/dist/public-audit-capture-executor-entrypoint.js",
      "apps/desarrollo-seguro/worker/dist/other-entrypoint.js",
    ]) {
      const unchanged = rewriteLabDockerArguments([
        ...original.slice(0, original.indexOf(configuration.privacyBrowserImageId) + 1), command,
      ], configuration);
      expect(unchanged.slice(unchanged.indexOf(configuration.privacyBrowserImageId) + 1)).toEqual([command]);
    }
  });

  it("fails closed when the capture invocation has conflicting users, HOME, tmpfs, or env values", () => {
    const configuration = config();
    const original = [
      "run", "--interactive", "--name", `development-security-public-capture-${SESSION_RUN_ID}`,
      "--label", `io.desarrolloseguro.runId=${SESSION_RUN_ID}`,
      "--label", `io.desarrolloseguro.analysisId=${ANALYSIS_ID}`,
      "--label", "io.desarrolloseguro.role=public-audit-capture-browser",
      "--network", `development-security-public-${SESSION_RUN_ID}`, "--read-only", "--user", "1001:1001",
      "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
      "--pids-limit", "128", "--memory", "1024m", "--memory-swap", "1024m", "--cpus", "1",
      "--shm-size", "128m", "--log-driver", "none",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
      "--env", "HOME=/tmp", "--env", "XDG_CACHE_HOME=/tmp/.cache",
      "--env", "DS_PUBLIC_AUDIT_PROXY_URL=http://public-capture-proxy:3128",
      "--entrypoint", "node", configuration.privacyBrowserImageId,
      "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js",
    ];
    const insertBeforeEntrypoint = (...options) => {
      const index = original.indexOf("--entrypoint");
      return [...original.slice(0, index), ...options, ...original.slice(index)];
    };
    const replaceValue = (option, value) => {
      const index = original.indexOf(option);
      return [...original.slice(0, index + 1), value, ...original.slice(index + 2)];
    };
    const replaceNetwork = (option, value) => {
      const index = original.indexOf("--network");
      return [...original.slice(0, index), option, value, ...original.slice(index + 2)];
    };
    const replaceNetworkEquals = (value) => {
      const index = original.indexOf("--network");
      return [...original.slice(0, index), `--network=${value}`, ...original.slice(index + 2)];
    };
    const removeNetwork = () => {
      const index = original.indexOf("--network");
      return [...original.slice(0, index), ...original.slice(index + 2)];
    };
    const conflicts = [
      insertBeforeEntrypoint("--user", "0:0"),
      insertBeforeEntrypoint("--env", "HOME=/root"),
      insertBeforeEntrypoint("--tmpfs", "/tmp:rw,size=128m"),
      insertBeforeEntrypoint("--env", "DS_PUBLIC_AUDIT_PROXY_URL=http://attacker.invalid"),
      insertBeforeEntrypoint("--mount", "type=volume,source=other,target=/tmp"),
      insertBeforeEntrypoint("-u0:0"),
      insertBeforeEntrypoint("--env-file", "/tmp/lab.env"),
      insertBeforeEntrypoint("--volumes-from", "other-container"),
      insertBeforeEntrypoint("--read-only=false"),
      insertBeforeEntrypoint("--entrypoint", "bash"),
      replaceNetwork("--network", "host"),
      replaceNetwork("--network", "none"),
      replaceNetworkEquals("bridge"),
      insertBeforeEntrypoint("--network", `development-security-public-${SESSION_RUN_ID}`),
      removeNetwork(),
      replaceValue("--network", `development-security-public-${RUN_ID}`),
      insertBeforeEntrypoint("--cap-add", "SYS_ADMIN"),
      insertBeforeEntrypoint("--device", "/dev/kvm"),
      insertBeforeEntrypoint("--pid", "host"),
      insertBeforeEntrypoint("--ipc=host"),
      insertBeforeEntrypoint("--security-opt", "seccomp=unconfined"),
      insertBeforeEntrypoint("--security-opt", "apparmor=unconfined"),
      insertBeforeEntrypoint("--userns=host"),
      insertBeforeEntrypoint("--privileged"),
      insertBeforeEntrypoint("--cap-drop", "NET_ADMIN"),
      insertBeforeEntrypoint("--env", "UNEXPECTED=value"),
    ];
    conflicts.forEach((args, index) => {
      expect(() => rewriteLabDockerArguments(args, configuration), `conflict ${index}`).toThrow();
    });
  });

  it("inspects the session network with the selected daemon and rejects missing, external or relabeled networks before spawn", () => {
    const configuration = config();
    const original = [
      "--host", "unix:///var/run/docker.sock", "run", "--interactive",
      "--name", `development-security-public-capture-${SESSION_RUN_ID}`,
      "--network", `development-security-public-${SESSION_RUN_ID}`, "--read-only", "--user", "1001:1001",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
      "--env", "HOME=/tmp", "--env", "XDG_CACHE_HOME=/tmp/.cache",
      "--env", "DS_PUBLIC_AUDIT_PROXY_URL=http://public-capture-proxy:3128",
      "--entrypoint", "node", configuration.privacyBrowserImageId,
      "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js",
    ];
    const spawnChild = vi.fn();
    const inspectNetwork = vi.fn(() => null);

    expect(() => runLabDockerCli(original, environment(), spawnChild, inspectNetwork))
      .toThrow("lab_docker_capture_network_invalid");
    expect(inspectNetwork).toHaveBeenCalledWith(
      LAB_DOCKER_REAL_BINARY,
      ["--host", "unix:///var/run/docker.sock"],
      `development-security-public-${SESSION_RUN_ID}`,
      SESSION_RUN_ID,
    );
    expect(spawnChild).not.toHaveBeenCalled();

    const identity = {
      networkName: `development-security-public-${SESSION_RUN_ID}`,
      runId: SESSION_RUN_ID,
    };
    expect(isValidCaptureNetworkInspection({
      name: `development-security-public-${SESSION_RUN_ID}`,
      internal: true,
      runId: SESSION_RUN_ID,
      role: "public-audit-capture-network",
    }, identity)).toBe(true);

    for (const inspection of [
      null,
      { name: `development-security-public-${SESSION_RUN_ID}`, internal: false, runId: SESSION_RUN_ID, role: "public-audit-capture-network" },
      { name: `development-security-public-${SESSION_RUN_ID}`, internal: true, runId: RUN_ID, role: "public-audit-capture-network" },
      { name: `development-security-public-${SESSION_RUN_ID}`, internal: true, runId: SESSION_RUN_ID, role: "other" },
      { name: `development-security-public-${RUN_ID}`, internal: true, runId: SESSION_RUN_ID, role: "public-audit-capture-network" },
    ]) {
      expect(isValidCaptureNetworkInspection(inspection, identity)).toBe(false);
    }
  });

  it("inspects only allowlisted network fields through the same Docker daemon options", () => {
    const networkName = `development-security-public-${SESSION_RUN_ID}`;
    const spawnSynchronous = vi.fn(() => ({
      status: 0,
      stdout: `${networkName}|true|${SESSION_RUN_ID}|public-audit-capture-network\n`,
    }));
    expect(inspectDockerCaptureNetwork(
      LAB_DOCKER_REAL_BINARY,
      ["--host", "unix:///var/run/docker.sock"],
      networkName,
      SESSION_RUN_ID,
      spawnSynchronous,
    )).toMatchObject({ name: networkName, internal: true, runId: SESSION_RUN_ID, role: "public-audit-capture-network" });
    expect(spawnSynchronous).toHaveBeenCalledWith(
      LAB_DOCKER_REAL_BINARY,
      ["--host", "unix:///var/run/docker.sock", "network", "inspect", "--format",
        '{{.Name}}|{{.Internal}}|{{index .Labels "io.desarrolloseguro.runId"}}|{{index .Labels "io.desarrolloseguro.role"}}',
        networkName],
      expect.objectContaining({ stdio: ["ignore", "pipe", "ignore"], timeout: 5_000, maxBuffer: 4_096 }),
    );
    expect(inspectDockerCaptureNetwork(
      LAB_DOCKER_REAL_BINARY, [], networkName, SESSION_RUN_ID,
      () => ({ status: 1, stdout: "private stderr omitted" }),
    )).toBeNull();
  });

  it("scopes child diagnostics to the immutable browser session and strips raw stderr", () => {
    const configuration = config();
    expect(() => createLabCaptureDockerDiagnostic({
      stage: "shim_rejected",
      errorCode: "lab_docker_secret_hostname_private_path",
    })).toThrow("lab_capture_diagnostic_invalid");
    expect(isLabCaptureSessionRequest([
      "run", configuration.privacyBrowserImageId, LAB_CAPTURE_SESSION_ENTRYPOINT,
    ], configuration)).toBe(true);
    expect(isLabCaptureSessionRequest([
      "run", configuration.privacyBrowserImage, LAB_CAPTURE_SESSION_ENTRYPOINT,
    ], configuration)).toBe(false);
    expect(createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited",
      exitCode: 1,
      stderrBytes: 64,
      stderr: "lab_capture_nss_bootstrap_failed\nhttps://secret.example/?token=hidden",
    })).toEqual({
      event: "lab_capture_docker_diagnostic",
      stage: "docker_cli_exited",
      exitCode: 1,
      signal: null,
      stdoutBytes: 0,
      stderrBytes: 64,
      errorCode: "lab_capture_nss_bootstrap_failed",
      stderrComponent: "unknown",
      stderrErrorType: "unknown",
      stderrFailureKind: "unknown",
      missingDependency: "unknown",
    });
    expect(createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited",
      exitCode: 125,
      stderrBytes: 20,
      stderr: "Error response: network not found: private-name",
    }).errorCode).toBe("docker_network_missing");
    const stackDiagnostic = createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited",
      exitCode: 1,
      stderrBytes: 120,
      stderr: "Error: public_audit_capture_session_browser_launch_failed\n    at openPage (capture.js:42:7)\nhttps://secret.example/?token=hidden",
    });
    expect(stackDiagnostic.errorCode).toBe("public_audit_capture_session_browser_launch_failed");
    expect(JSON.stringify(stackDiagnostic)).not.toContain("secret.example");
    expect(createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited",
      exitCode: 1,
      stderr: "Error [ERR_CAPTURE_FAILED]: public_audit_capture_session_browser_launch_failed",
    }).errorCode).toBe("public_audit_capture_session_browser_launch_failed");
    const unknownFailure = createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited",
      exitCode: 1,
      stderrBytes: 80,
      stderr: "Error: private error text\n    at hidden (private.js:1:1)",
    });
    expect(unknownFailure.errorCode).toBe("docker_capture_child_exit");
    expect(unknownFailure.stderrComponent).toBe("unknown");
    expect(unknownFailure.stderrErrorType).toBe("error");
    expect(unknownFailure.stderrFailureKind).toBe("unknown");
    expect(unknownFailure.missingDependency).toBe("unknown");
    expect(JSON.stringify(unknownFailure)).not.toContain("private error text");
    const componentCases = [
      ["nss", "Error: failure\n    at main (file:///workspace/apps/desarrollo-seguro/worker/scripts/public-audit-lab/lab-capture-nss-entrypoint.mjs:42:7)"],
      ["capture_runtime", "Error: failure\n    at start (file:///workspace/apps/desarrollo-seguro/worker/dist/public-audit-capture-session-browser-v1.js:42:7)"],
      ["playwright", "Error: failure\n    at launch (file:///workspace/node_modules/.pnpm/playwright-core@1.65.0/node_modules/playwright-core/lib/server/browserType.js:42:7)"],
      ["node_runtime", "Error: failure\n    at processTicksAndRejections (node:internal/process/task_queues:95:5)"],
      ["docker_daemon", "docker: Error response from daemon: container start failed"],
      ["unknown", "Error: failure\n    at run (private-module.js:1:1)"],
      ["unknown", "Error: https://example.invalid/node_modules/playwright/secret.js"],
    ];
    for (const [component, stderr] of componentCases) {
      const diagnostic = createLabCaptureDockerDiagnostic({
        stage: "docker_cli_exited", exitCode: 1, stderrBytes: stderr.length, stderr,
      });
      expect(diagnostic.stderrComponent).toBe(component);
      expect(JSON.stringify(diagnostic)).not.toContain("private-module.js");
      expect(JSON.stringify(diagnostic)).not.toContain("/workspace/");
    }
    const typeCases = [
      ["type_error", "invalid_argument", "TypeError [ERR_INVALID_ARG_TYPE]: invalid input from /secret/path"],
      ["system_error", "package_not_found", "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'private-name' imported from /secret/path"],
      ["system_error", "unknown_file_extension", "Error [ERR_UNKNOWN_FILE_EXTENSION]: Unknown file extension '.ts' for /secret/module.ts"],
      ["error", "stream_closed", "Error: write EPIPE for /secret/stream"],
      ["unknown", "playwright_launch_failed", "browserType.launch: Executable doesn't exist at /secret/chromium"],
      ["unknown", "none", ""],
    ];
    for (const [errorType, failureKind, stderr] of typeCases) {
      const diagnostic = createLabCaptureDockerDiagnostic({
        stage: "docker_cli_exited", exitCode: 1, stderrBytes: stderr.length, stderr,
      });
      expect(diagnostic.stderrErrorType).toBe(errorType);
      expect(diagnostic.stderrFailureKind).toBe(failureKind);
      expect(JSON.stringify(diagnostic)).not.toContain("/secret/");
      expect(JSON.stringify(diagnostic)).not.toContain("private-name");
    }
    const nodeEsmUncaught = createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited",
      exitCode: 1,
      stderrBytes: 240,
      stderr: [
        "node:internal/modules/esm/resolve:274",
        "    throw new ERR_MODULE_NOT_FOUND(",
        "          ^",
        "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'private-package' imported from /workspace/private/runner.mjs",
        "    at packageResolve (node:internal/modules/esm/resolve:880:9)",
        "    at moduleResolve (node:internal/modules/esm/resolve:953:18)",
        "    at defaultResolve (node:internal/modules/esm/resolve:1188:11)",
        "    at ModuleLoader.defaultResolve (node:internal/modules/esm/loader:708:12)",
      ].join("\n"),
    });
    expect(nodeEsmUncaught.stderrErrorType).toBe("system_error");
    expect(nodeEsmUncaught.stderrFailureKind).toBe("package_not_found");
    expect(nodeEsmUncaught.missingDependency).toBe("other");
    expect(nodeEsmUncaught.stderrComponent).toBe("node_runtime");
    expect(JSON.stringify(nodeEsmUncaught)).not.toContain("private-package");
    expect(JSON.stringify(nodeEsmUncaught)).not.toContain("/workspace/");
    const beyondEightLines = createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited", exitCode: 1, stderrBytes: 220,
      stderr: ["node:internal/modules/esm/resolve:274", "throw new Error(", "^", "detail", "detail", "detail", "detail", "detail", "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'private'"].join("\n"),
    });
    expect(beyondEightLines.stderrErrorType).toBe("unknown");
    expect(beyondEightLines.stderrFailureKind).toBe("unknown");
    expect(beyondEightLines.missingDependency).toBe("unknown");

    const dependencyCases = [
      ["core_package", "Cannot find package '@desarrolloseguro/core' imported from /workspace/private/main.mjs"],
      ["core_package", "Cannot find package '@desarrolloseguro/core/public-service-catalog' imported from /workspace/private/main.mjs"],
      ["persistence_package", "Cannot find package '@desarrolloseguro/persistence' imported from /workspace/private/main.mjs"],
      ["persistence_package", "Cannot find package '@desarrolloseguro/persistence/provider-catalog' imported from /workspace/private/main.mjs"],
      ["parse5", "Cannot find package 'parse5' imported from /workspace/private/main.mjs"],
      ["playwright", "Cannot find package 'playwright' imported from /workspace/private/main.mjs"],
      ["playwright_core", "Cannot find package 'playwright-core' imported from /workspace/private/main.mjs"],
      ["playwright_core", "Cannot find package 'playwright-core/lib/server/utilsBundle.js' imported from /workspace/private/main.mjs"],
      ["puppeteer_core", "Cannot find package 'puppeteer-core' imported from /workspace/private/main.mjs"],
      ["lighthouse", "Cannot find package 'lighthouse' imported from /workspace/private/main.mjs"],
      ["postgres_client", "Cannot find package 'pg' imported from /workspace/private/main.mjs"],
      ["capture_session_entrypoint", "Cannot find module '/workspace/apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js'"],
      ["other", "Cannot find package 'secret-private-dependency' imported from /workspace/private/main.mjs"],
      ["unknown", "Error: no module failure details available"],
      ["none", ""],
    ];
    for (const [missingDependency, errorLine] of dependencyCases) {
      const stderr = errorLine.length === 0 ? "" : [
        "node:internal/modules/esm/resolve:274",
        "    throw new ERR_MODULE_NOT_FOUND(",
        "          ^",
        `Error [ERR_MODULE_NOT_FOUND]: ${errorLine}`,
        "    at packageResolve (node:internal/modules/esm/resolve:880:9)",
      ].join("\n");
      const diagnostic = createLabCaptureDockerDiagnostic({
        stage: "docker_cli_exited", exitCode: 1, stderrBytes: stderr.length, stderr,
      });
      expect(diagnostic.missingDependency).toBe(missingDependency);
      expect(JSON.stringify(diagnostic)).not.toContain("secret-private-dependency");
      expect(JSON.stringify(diagnostic)).not.toContain("/workspace/");
    }
    const missingCompiledSubpath = createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited", exitCode: 1, stderrBytes: 120,
      stderr: [
        "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/workspace/apps/desarrollo-seguro/core/dist/public-service-catalog.js' imported from /workspace/private/main.mjs",
        "    at packageResolve (node:internal/modules/esm/resolve:880:9)",
      ].join("\n"),
    });
    expect(missingCompiledSubpath.missingDependency).toBe("core_package");
    expect(JSON.stringify(missingCompiledSubpath)).not.toContain("/workspace/");
    const missingPnpmSubpath = createLabCaptureDockerDiagnostic({
      stage: "docker_cli_exited", exitCode: 1, stderrBytes: 120,
      stderr: "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/workspace/node_modules/.pnpm/playwright-core@1.65.0/node_modules/playwright-core/lib/server/utilsBundle.js' imported from /workspace/private/main.mjs",
    });
    expect(missingPnpmSubpath.missingDependency).toBe("playwright_core");
    expect(JSON.stringify(missingPnpmSubpath)).not.toContain("/workspace/");
    expect(parseLabCaptureDiagnostics(JSON.stringify(unknownFailure))).toEqual([unknownFailure]);
    expect(() => createLabCaptureDockerDiagnostic({ stage: "docker_cli_exited", stderr: "private page body" }))
      .not.toThrow();
  });

  it("passes only the private, run-scoped fixture IP to lab containers", () => {
    const configuration = config({ DS_LAB_FIXTURE_ADDRESS: "172.28.0.4" });
    const brokerArgs = rewriteLabDockerArguments(["run", "--rm", configuration.brokerImage], configuration);
    const proxyArgs = rewriteLabDockerArguments(["run", "--rm", configuration.privacyEgressImage], configuration);
    expect(brokerArgs).toContain("DS_LAB_FIXTURE_ADDRESS=172.28.0.4");
    expect(proxyArgs).toContain("DS_LAB_FIXTURE_ADDRESS=172.28.0.4");
  });

  it("does not inject lab environment into non-lab or similarly named images", () => {
    const configuration = config();
    for (const image of [
      "desarrolloseguro-egress-broker:local",
      `${LAB_BROKER_IMAGE_REPOSITORY}:${RUN_ID}-other`,
      `${LAB_PRIVACY_EGRESS_IMAGE_REPOSITORY}:other-run`,
    ]) {
      const args = rewriteLabDockerArguments(["run", "--rm", image], configuration);
      expect(args).not.toContain("--env");
      expect(args).toContain("--label");
    }
  });

  it("fails closed on ambiguous image options, env files and reserved label overrides", () => {
    const configuration = config();
    expect(() => rewriteLabDockerArguments(["run", "--mystery", "value", "image:tag"], configuration))
      .toThrow("lab_docker_run_option_unsupported");
    expect(() => rewriteLabDockerArguments(["run", "--env-file", "secrets.env", configuration.brokerImage], configuration))
      .toThrow("lab_docker_lab_image_env_file_forbidden");
    expect(() => rewriteLabDockerArguments([
      "run", "--env", "DS_LAB_RUN_ID=other", configuration.brokerImage,
    ], configuration)).toThrow("lab_docker_lab_environment_override_forbidden");
    expect(() => rewriteLabDockerArguments([
      "run", "--env=DS_LAB_FIXTURE_ALIAS=other", configuration.privacyEgressImage,
    ], configuration)).toThrow("lab_docker_lab_environment_override_forbidden");
    expect(() => rewriteLabDockerArguments([
      "run", "--label", `${LAB_RESOURCE_LABEL}=another-run`, "image:tag",
    ], configuration)).toThrow("lab_docker_reserved_label_supplied");
    expect(() => rewriteLabDockerArguments([
      "network", "create", "--internal", "--label", `${LAB_RESOURCE_LABEL}=another-run`, "network",
    ], configuration)).toThrow("lab_docker_reserved_label_supplied");
  });

  it("rejects incomplete creation commands before Docker is invoked", () => {
    const configuration = config();
    expect(() => rewriteLabDockerArguments(["run", "--name"], configuration))
      .toThrow("lab_docker_run_option_value_missing");
    expect(() => rewriteLabDockerArguments(["volume", "create", "--label"], configuration))
      .toThrow("lab_docker_create_option_value_missing");
    expect(() => rewriteLabDockerArguments(["network", "create", "--internal"], configuration))
      .toThrow("lab_docker_create_name_missing");
  });

  it("executes the selected Docker binary with rewritten arguments and inherited streams", () => {
    const configuration = config();
    const child = { once: vi.fn() };
    const spawnChild = vi.fn(() => child);
    runLabDockerCli(["--host", "unix:///var/run/docker.sock", "network", "create", "--internal", "lab-network"], environment(), spawnChild);
    expect(spawnChild).toHaveBeenCalledWith(LAB_DOCKER_REAL_BINARY, [
      "--host", "unix:///var/run/docker.sock", "network", "create", "--internal", "--label", `${LAB_RESOURCE_LABEL}=${RUN_ID}`, "lab-network",
    ], { stdio: "inherit" });
    expect(child.once).toHaveBeenCalledTimes(2);
    expect(configuration.realDockerBinary).toBe(LAB_DOCKER_REAL_BINARY);
  });
});
