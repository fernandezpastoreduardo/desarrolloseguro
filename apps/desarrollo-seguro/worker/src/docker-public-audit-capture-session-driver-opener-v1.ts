import {
  PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1,
  type PublicAuditCaptureBridgeByteReservationV1,
  type PublicAuditCaptureBridgeByteBudgetV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import {
  openPublicAuditCaptureDuplexProcessV1,
  type PublicAuditCaptureDuplexProcessOptionsV1,
  type PublicAuditCaptureDuplexProcessV1,
} from "./public-audit-capture-duplex-process-v1.js";
import {
  openPublicAuditCaptureSessionDriverHostV1,
} from "./public-audit-capture-session-driver-host-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
import { publicAuditCaptureSessionContainerArgumentsV1 } from "./public-audit-capture-container-arguments-v1.js";
import { parsePublicAuditCaptureRequestV1 } from "./public-audit-capture-executor-v1.js";
import {
  removeContainer,
  removeNetwork,
} from "./runtime-resource-cleanup.js";
import {
  stopPrivacyProxyAndReadStats,
  waitForPrivacyProxy,
} from "./runtime-egress-lifecycle.js";
import type {
  PublicAuditCaptureRuntimeConfigurationV1,
  PublicAuditCaptureRuntimeDockerV1,
} from "./public-audit-capture-runtime-v1.js";
import type { RuntimeDiagnosticWriter } from "./runtime-diagnostics.js";
import {
  createPublicAuditCaptureProxyDnsDockerControlV1,
  type PublicAuditCaptureProxyDnsDockerControlV1,
} from "./public-audit-capture-proxy-dns-docker-control-v1.js";
import type { PublicAuditCaptureProxyDnsFactsResponseV1 } from "./public-audit-capture-proxy-dns-control-protocol-v1.js";
import type { PublicAuditCaptureBranchV1 } from "./public-audit-capture-deterministic-observations-contract-v1.js";

const RUN_LABEL = "io.desarrolloseguro.runId";
const ANALYSIS_LABEL = "io.desarrolloseguro.analysisId";
const ROLE_LABEL = "io.desarrolloseguro.role";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const DOCKER_NAME = /^[a-z0-9][a-z0-9_.-]{0,62}$/u;
const IMAGE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}(?:@sha256:[a-f0-9]{64})?$/iu;
const IMAGE_ID = /^sha256:[a-f0-9]{64}$/u;
const MAX_TIMEOUT_MS = 300_000;

export type DockerPublicAuditCaptureSessionDriverConfigurationV1 = Omit<
  PublicAuditCaptureRuntimeConfigurationV1,
  "runId" | "hostname" | "targetUrl"
>;

export type DockerPublicAuditCaptureSessionDriverOpenOptionsV1 = {
  configuration: DockerPublicAuditCaptureSessionDriverConfigurationV1;
  runDocker: PublicAuditCaptureRuntimeDockerV1;
  analysisId: string;
  runId: string;
  requestId: string;
  branch: PublicAuditCaptureBranchV1;
  maxAttempts: number;
  hostname: string;
  targetUrl: string;
  deadlineAt: number;
  signal: AbortSignal;
  captureBudget: Pick<PublicAuditCaptureBridgeByteBudgetV1, "remainingBytes" | "charge" | "reserve">;
  diagnostic?: RuntimeDiagnosticWriter;
  openDuplex?: (options: PublicAuditCaptureDuplexProcessOptionsV1) => Promise<PublicAuditCaptureDuplexProcessV1>;
  openDriver?: typeof openPublicAuditCaptureSessionDriverHostV1;
  createDnsControl?: typeof createPublicAuditCaptureProxyDnsDockerControlV1;
};

type SessionDriver = PublicAuditCaptureSessionDriverV1;

/** Opens one isolated Docker capture session whose egress passes only through the privacy proxy. */
export async function openDockerPublicAuditCaptureSessionDriverV1(
  options: DockerPublicAuditCaptureSessionDriverOpenOptionsV1,
): Promise<SessionDriver> {
  const { configuration, captureBudget, signal, deadlineAt } = options;
  validateOptions(options);
  const deadline = createDeadlineSignal(signal, deadlineAt);
  const operationSignal = deadline.signal;
  const runId = options.runId;
  const names = resourceNames(runId);
  const diagnostic = options.diagnostic ?? (() => undefined);
  const docker = options.runDocker;
  const openDuplex = options.openDuplex ?? openPublicAuditCaptureDuplexProcessV1;
  const openDriver = options.openDriver ?? openPublicAuditCaptureSessionDriverHostV1;
  const createDnsControl = options.createDnsControl ?? createPublicAuditCaptureProxyDnsDockerControlV1;
  const request = parsePublicAuditCaptureRequestV1({
    protocolVersion: 1,
    requestId: options.requestId,
    hostname: options.hostname,
    targetUrl: options.targetUrl,
  });
  let reservation: PublicAuditCaptureBridgeByteReservationV1 | undefined;
  let internalNetworkMayExist = false;
  let proxyMayExist = false;
  let browserMayExist = false;
  let duplex: PublicAuditCaptureDuplexProcessV1 | undefined;
  let driver: SessionDriver | undefined;
  let dnsControl: PublicAuditCaptureProxyDnsDockerControlV1 | undefined;
  let closePromise: Promise<PublicAuditCaptureProxyDnsFactsResponseV1 | undefined> | undefined;

  const closeResources = (exportDnsFacts = false): Promise<PublicAuditCaptureProxyDnsFactsResponseV1 | undefined> => {
    closePromise ??= cleanupResources({
      configuration,
      names,
      runDocker: docker,
      diagnostic,
      disposeDeadline: deadline.dispose,
      getReservation: () => reservation,
      getDuplex: () => duplex,
      getDriver: () => driver,
      dnsControl,
      exportDnsFacts,
      maxAttempts: options.maxAttempts,
      signal: operationSignal,
      browserMayExist,
      proxyMayExist,
      internalNetworkMayExist,
    });
    return closePromise;
  };

  try {
    throwIfAborted(operationSignal);
    const captureImage = await resolveImageId(configuration.captureImage, configuration, docker, operationSignal);
    const proxyImage = await resolveImageId(configuration.proxyImage, configuration, docker, operationSignal);
    const egressReservationBytes = Math.floor(captureBudget.remainingBytes / 2);
    if (egressReservationBytes < 1) throw new Error("public_audit_capture_bridge_budget_exceeded");
    reservation = captureBudget.reserve(egressReservationBytes);

    throwIfAborted(operationSignal);
    internalNetworkMayExist = true;
    await docker(configuration.dockerBinary, [
      "network", "create", "--internal",
      "--label", `${RUN_LABEL}=${runId}`,
      "--label", `${ANALYSIS_LABEL}=${options.analysisId}`,
      "--label", `${ROLE_LABEL}=public-audit-capture-network`,
      names.internalNetwork,
    ], undefined, operationSignal, 4_096, false, 10_000, configuration.dockerSocketPath);

    throwIfAborted(operationSignal);
    proxyMayExist = true;
    await docker(configuration.dockerBinary, proxyArguments(configuration, names.proxy, options.analysisId,
      runId, options.requestId, options.branch, options.maxAttempts, proxyImage, reservation.limitBytes),
      undefined, operationSignal, 4_096, false, 15_000, configuration.dockerSocketPath);
    await docker(configuration.dockerBinary, [
      "network", "connect", "--alias", "public-capture-proxy", names.internalNetwork, names.proxy,
    ], undefined, operationSignal, 4_096, false, 10_000, configuration.dockerSocketPath);
    await waitForPrivacyProxy({
      dockerBinary: configuration.dockerBinary,
      dockerSocketPath: configuration.dockerSocketPath,
      containerName: names.proxy,
      signal: operationSignal,
    }, docker);

    dnsControl = createDnsControl({
      dockerBinary: configuration.dockerBinary,
      dockerSocketPath: configuration.dockerSocketPath,
      analysisId: options.analysisId,
      runId: options.runId,
      requestId: options.requestId,
      branch: options.branch,
      maxAttempts: options.maxAttempts,
      signal: operationSignal,
    }, docker);
    await dnsControl.setContext("before_consent", "initial");

    throwIfAborted(operationSignal);
    browserMayExist = true;
    duplex = await openDuplex({
      dockerBinary: configuration.dockerBinary,
      dockerSocketPath: configuration.dockerSocketPath,
      args: browserArguments(names, options.analysisId, runId, captureImage),
      signal: operationSignal,
      maxFrameBytes: 1024 * 1024,
      maxInputBytes: 4 * 1024,
      maxTotalOutputBytes: captureBudget.remainingBytes,
      totalTimeoutMs: remainingTimeout(deadlineAt),
      onOutputBytes: (bytes) => captureBudget.charge(bytes),
    });
    const meteredDuplex = createMeteredDuplex(duplex, captureBudget);
    driver = await openDriver({ request, duplex: meteredDuplex, signal: operationSignal });
    throwIfAborted(operationSignal);

    let driverClosePromise: Promise<PublicAuditCaptureProxyDnsFactsResponseV1 | undefined> | undefined;
    return {
      navigate: () => driver!.navigate(),
      reject: (selection, capture) => driver!.reject(selection, capture),
      accept: (selection, capture) => driver!.accept(selection, capture),
      setRejectedPhase: async () => {
        await dnsControl!.setContext("rejected", "after_action");
        await driver!.setRejectedPhase();
      },
      rejectedSnapshot: () => driver!.rejectedSnapshot(),
      setAcceptedPhase: async () => {
        await dnsControl!.setContext("accepted", "after_action");
        await driver!.setAcceptedPhase();
      },
      acceptedSnapshot: () => driver!.acceptedSnapshot(),
      reloadAfterAccept: async () => {
        await dnsControl!.setContext("accepted", "after_reload");
        return driver!.reloadAfterAccept();
      },
      withdraw: (selection, capture) => driver!.withdraw(selection, capture),
      setWithdrawnPhase: async () => {
        await dnsControl!.setContext("after_withdrawal", "after_action");
        await driver!.setWithdrawnPhase();
      },
      withdrawnSnapshot: () => driver!.withdrawnSnapshot(),
      reloadAfterWithdrawal: async () => {
        await dnsControl!.setContext("after_withdrawal", "after_reload");
        return driver!.reloadAfterWithdrawal();
      },
      close: async () => {
        driverClosePromise ??= (async () => {
          try { await closeResources(false); } finally {
            deadline.dispose();
            driver = undefined;
            duplex = undefined;
          }
        })();
        await driverClosePromise;
      },
      closeAndReadDnsFacts: async () => {
        driverClosePromise ??= (async () => {
          try { return await closeResources(!operationSignal.aborted); } finally {
            deadline.dispose();
            driver = undefined;
            duplex = undefined;
          }
        })();
        return driverClosePromise;
      },
    };
  } catch (error) {
    try { await closeResources(); } catch (cleanupError) {
      driver = undefined;
      duplex = undefined;
      deadline.dispose();
      throw new Error("public_audit_capture_session_driver_cleanup_failed", { cause: cleanupError });
    }
    driver = undefined;
    duplex = undefined;
    deadline.dispose();
    throw sanitizeOpenFailure(error);
  }
}

function validateOptions(options: DockerPublicAuditCaptureSessionDriverOpenOptionsV1): void {
  const { configuration, captureBudget } = options;
  if (!UUID.test(options.analysisId) || !UUID.test(options.runId) || !UUID.test(options.requestId) ||
      !["reject", "accept_withdraw"].includes(options.branch) ||
      !Number.isSafeInteger(options.maxAttempts) || options.maxAttempts < 1 || options.maxAttempts > 300 ||
      !Number.isSafeInteger(options.deadlineAt) || options.deadlineAt <= Date.now() ||
      options.signal.aborted ||
      !DOCKER_NAME.test(configuration.egressNetwork) || configuration.egressNetwork === "host" ||
      configuration.egressNetwork === "none" || !IMAGE_REFERENCE.test(configuration.captureImage) ||
      !IMAGE_REFERENCE.test(configuration.proxyImage) || !configuration.dockerBinary.startsWith("/") ||
      !configuration.dockerSocketPath.startsWith("/") ||
      !Number.isSafeInteger(captureBudget.remainingBytes) || captureBudget.remainingBytes <= 0 ||
      captureBudget.remainingBytes > PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 ||
      typeof captureBudget.charge !== "function" ||
      typeof captureBudget.reserve !== "function" ||
      typeof options.runDocker !== "function") {
    throw new Error("public_audit_capture_session_driver_config_invalid");
  }
  parsePublicAuditCaptureRequestV1({
    protocolVersion: 1,
    requestId: options.requestId,
    hostname: options.hostname,
    targetUrl: options.targetUrl,
  });
}

function resourceNames(runId: string): { internalNetwork: string; proxy: string; browser: string } {
  return {
    internalNetwork: `development-security-public-${runId}`,
    proxy: `development-security-public-proxy-${runId}`,
    browser: `development-security-public-capture-${runId}`,
  };
}

function proxyArguments(
  configuration: DockerPublicAuditCaptureSessionDriverConfigurationV1,
  proxyName: string,
  analysisId: string,
  runId: string,
  requestId: string,
  branch: PublicAuditCaptureBranchV1,
  maxAttempts: number,
  proxyImage: string,
  remainingBytes: number,
): string[] {
  return [
    "run", "--detach", "--name", proxyName,
    "--label", `${RUN_LABEL}=${runId}`,
    "--label", `${ANALYSIS_LABEL}=${analysisId}`,
    "--label", `${ROLE_LABEL}=public-audit-capture-proxy`,
    "--network", configuration.egressNetwork,
    "--read-only", "--user", "1000:1000", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "64",
    "--memory", "128m", "--memory-swap", "128m", "--cpus", "0.25",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
    "--log-driver", "local", "--log-opt", "max-size=1m", "--log-opt", "max-file=2",
    "--env", `DS_PRIVACY_MAX_RECEIVED_BYTES=${remainingBytes}`,
    "--env", "DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED=1",
    "--env", `DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID=${analysisId}`,
    "--env", `DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID=${runId}`,
    "--env", `DS_PUBLIC_AUDIT_CAPTURE_DNS_REQUEST_ID=${requestId}`,
    "--env", `DS_PUBLIC_AUDIT_CAPTURE_DNS_BRANCH=${branch}`,
    "--env", `DS_PUBLIC_AUDIT_CAPTURE_DNS_MAX_ATTEMPTS=${maxAttempts}`,
    proxyImage,
  ];
}

function browserArguments(
  names: ReturnType<typeof resourceNames>,
  analysisId: string,
  runId: string,
  captureImage: string,
): string[] {
  const args = publicAuditCaptureSessionContainerArgumentsV1({
    runId,
    containerName: names.browser,
    internalNetwork: names.internalNetwork,
    image: captureImage,
  });
  const runLabelIndex = args.indexOf(`${RUN_LABEL}=${runId}`);
  if (runLabelIndex < 0) throw new Error("public_audit_capture_session_driver_container_config_invalid");
  args.splice(runLabelIndex + 1, 0,
    "--label", `${ANALYSIS_LABEL}=${analysisId}`,
    "--label", `${ROLE_LABEL}=public-audit-capture-browser`);
  return args;
}

async function cleanupResources(options: {
  configuration: DockerPublicAuditCaptureSessionDriverConfigurationV1;
  names: ReturnType<typeof resourceNames>;
  runDocker: PublicAuditCaptureRuntimeDockerV1;
  diagnostic: RuntimeDiagnosticWriter;
  disposeDeadline: () => void;
  getReservation: () => PublicAuditCaptureBridgeByteReservationV1 | undefined;
  getDuplex: () => PublicAuditCaptureDuplexProcessV1 | undefined;
  getDriver: () => SessionDriver | undefined;
  dnsControl: PublicAuditCaptureProxyDnsDockerControlV1 | undefined;
  exportDnsFacts: boolean;
  maxAttempts: number;
  signal: AbortSignal;
  browserMayExist: boolean;
  proxyMayExist: boolean;
  internalNetworkMayExist: boolean;
}): Promise<PublicAuditCaptureProxyDnsFactsResponseV1 | undefined> {
  const { configuration, names, runDocker, diagnostic } = options;
  let failed = false;
  let budgetExceeded = false;
  let dnsReadFailed = false;
  let dnsResponse: PublicAuditCaptureProxyDnsFactsResponseV1 | undefined;
  const driver = options.getDriver();
  const duplex = options.getDuplex();
  if (driver) {
    try { await driver.close(); } catch {
      failed = true;
      try { await duplex?.terminate(); } catch { /* Continue exact Docker cleanup below. */ }
    }
  } else if (duplex) {
    try { await duplex.terminate(); } catch { failed = true; }
  }
  if (options.browserMayExist) {
    const browserRemoved = await removeContainer(configuration.dockerBinary, names.browser, configuration.dockerSocketPath,
      "executor_container_cleanup", diagnostic, runDocker);
    failed = !browserRemoved || failed;
    if (options.exportDnsFacts && !options.signal.aborted) {
      if (!browserRemoved || !options.dnsControl) dnsReadFailed = true;
      else {
        try {
          dnsResponse = await options.dnsControl.readFacts();
          if (dnsResponse.attemptsConsumed > options.maxAttempts) dnsReadFailed = true;
        } catch { dnsReadFailed = true; }
      }
    }
  } else if (options.exportDnsFacts && !options.signal.aborted) {
    if (!options.dnsControl) dnsReadFailed = true;
    else {
      try {
        dnsResponse = await options.dnsControl.readFacts();
        if (dnsResponse.attemptsConsumed > options.maxAttempts) dnsReadFailed = true;
      } catch { dnsReadFailed = true; }
    }
  }
  if (options.proxyMayExist) {
    const cleanupSignal = new AbortController().signal;
    const stats = await stopPrivacyProxyAndReadStats({
      dockerBinary: configuration.dockerBinary,
      dockerSocketPath: configuration.dockerSocketPath,
      containerName: names.proxy,
      signal: cleanupSignal,
    }, runDocker);
    const reservation = options.getReservation();
    if (!stats || !reservation) failed = true;
    else {
      try {
        const receivedBytes = Math.min(stats.receivedBytes, reservation.limitBytes);
        reservation.settle(receivedBytes);
        if (stats.budgetExceeded || stats.receivedBytes > reservation.limitBytes) budgetExceeded = true;
      } catch { failed = true; }
    }
    failed = !await removeContainer(configuration.dockerBinary, names.proxy, configuration.dockerSocketPath,
      "executor_container_cleanup", diagnostic, runDocker) || failed;
  }
  if (!options.proxyMayExist) {
    const reservation = options.getReservation();
    if (reservation) {
      try { reservation.settle(0); } catch { failed = true; }
    }
  }
  if (options.internalNetworkMayExist) {
    failed = !await removeNetwork(configuration.dockerBinary, names.internalNetwork, configuration.dockerSocketPath,
      diagnostic, runDocker) || failed;
  }
  options.disposeDeadline();
  if (failed) throw new Error("public_audit_capture_session_driver_cleanup_failed");
  if (dnsReadFailed) throw new Error("public_audit_capture_proxy_dns_facts_read_failed");
  if (budgetExceeded) throw new Error("public_audit_capture_bridge_budget_exceeded");
  return dnsResponse;
}

function createMeteredDuplex(
  duplex: PublicAuditCaptureDuplexProcessV1,
  budget: Pick<PublicAuditCaptureBridgeByteBudgetV1, "charge">,
): PublicAuditCaptureDuplexProcessV1 {
  return {
    sendLine: async (line) => {
      budget.charge(Buffer.byteLength(line, "utf8") + 1);
      await duplex.sendLine(line);
    },
    receiveLine: () => duplex.receiveLine(),
    close: () => duplex.close(),
    terminate: () => duplex.terminate(),
  };
}

function remainingTimeout(deadlineAt: number): number {
  const remainingMs = deadlineAt - Date.now();
  if (!Number.isSafeInteger(remainingMs) || remainingMs < 1) throw new Error("public_audit_capture_session_driver_timeout");
  return Math.min(remainingMs, MAX_TIMEOUT_MS);
}

function createDeadlineSignal(parentSignal: AbortSignal, deadlineAt: number): { signal: AbortSignal; dispose(): void } {
  const controller = new AbortController();
  const abortFromParent = () => controller.abort(parentSignal.reason);
  const remainingMs = deadlineAt - Date.now();
  if (remainingMs <= 0) controller.abort(new Error("public_audit_capture_session_driver_timeout"));
  if (parentSignal.aborted) abortFromParent();
  else parentSignal.addEventListener("abort", abortFromParent, { once: true });
  const timer = remainingMs > 0
    ? setTimeout(() => controller.abort(new Error("public_audit_capture_session_driver_timeout")), remainingMs)
    : undefined;
  timer?.unref?.();
  return {
    signal: controller.signal,
    dispose: () => {
      if (timer) clearTimeout(timer);
      parentSignal.removeEventListener("abort", abortFromParent);
    },
  };
}

async function resolveImageId(
  imageReference: string,
  configuration: DockerPublicAuditCaptureSessionDriverConfigurationV1,
  runDocker: PublicAuditCaptureRuntimeDockerV1,
  signal: AbortSignal,
): Promise<string> {
  const output = await runDocker(configuration.dockerBinary, ["image", "inspect", "--format={{.Id}}", imageReference],
    undefined, signal, 4_096, false, 10_000, configuration.dockerSocketPath);
  const imageId = output.trim();
  if (!IMAGE_ID.test(imageId)) throw new Error("public_audit_capture_session_driver_image_invalid");
  return imageId;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error("request_aborted");
}

function sanitizeOpenFailure(error: unknown): Error {
  if (error instanceof Error && SAFE_FAILURE_CODES.has(error.message)) return error;
  return new Error("public_audit_capture_session_driver_open_failed");
}

const SAFE_FAILURE_CODES = new Set([
  "request_aborted",
  "public_audit_capture_session_driver_config_invalid",
  "public_audit_capture_session_driver_timeout",
  "public_audit_capture_session_driver_image_invalid",
  "public_audit_capture_duplex_spawn_failed",
  "public_audit_capture_duplex_timeout",
  "public_audit_capture_duplex_child_failed",
  "public_audit_capture_duplex_child_closed",
  "public_audit_capture_duplex_output_too_large",
  "public_audit_capture_duplex_frame_too_large",
  "public_audit_capture_duplex_frame_count_exceeded",
  "public_audit_capture_duplex_framing_invalid",
  "public_audit_capture_bridge_frame_invalid",
  "public_audit_capture_bridge_budget_exceeded",
  "public_audit_capture_session_driver_protocol_invalid",
]);

