import { parseScanTargetUrl } from "@desarrolloseguro/core";
import {
  publicAuditCaptureContainerArgumentsV2,
  type PublicAuditCaptureContainerConfigurationV2,
} from "./public-audit-capture-container-arguments-v2.js";
import type {
  PublicAuditCaptureAttributionV2,
  PublicAuditCaptureBranchV2,
  PublicAuditCaptureSessionIdentityV2,
  PublicAuditCaptureSessionPortV2,
} from "./public-audit-capture-session-v2.js";
import type { PublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";
import type { PublicAuditCaptureCheckpointAggregationDependenciesV2 } from "./public-audit-capture-checkpoints-v2.js";

const RUN_LABEL = "io.desarrolloseguro.runId";
const ANALYSIS_LABEL = "io.desarrolloseguro.analysisId";
const ROLE_LABEL = "io.desarrolloseguro.role";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const DOCKER_NAME = /^[a-z0-9][a-z0-9_.-]{0,62}$/u;
const IMAGE_DIGEST = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}@sha256:[a-f0-9]{64}$/iu;
const CLEANUP_TIMEOUT_MS = 3_000;

export type PublicAuditCaptureRuntimeDockerV2 = (
  dockerBinary: string,
  args: string[],
  input?: string,
  signal?: AbortSignal,
  maxOutputBytes?: number,
  allowNonZeroExit?: boolean,
  timeoutMs?: number,
  dockerSocketPath?: string,
  acceptNonZeroStderr?: RegExp,
) => Promise<string>;

export type PublicAuditCaptureRuntimeConfigurationV2 = {
  dockerBinary: string;
  dockerSocketPath: string;
  egressNetwork: string;
  captureImage: string;
  proxyImage: string;
};

export type PublicAuditCaptureDnsContextV2 = {
  setContext(phase: PublicAuditCaptureAttributionV2["phase"], checkpoint: PublicAuditCaptureAttributionV2["checkpoint"]): Promise<void>;
  readFacts(attribution: PublicAuditCaptureAttributionV2): Promise<unknown>;
  close(signal: AbortSignal): Promise<void>;
};

/** Narrow seam where the V2 CDP observer/browser implementation is attached. */
export type PublicAuditCaptureBrowserAdapterV2 = {
  captureCheckpoint(
    attribution: PublicAuditCaptureAttributionV2,
    context: { signal: AbortSignal; reserve(byteLength: number): void },
  ): Promise<unknown>;
  composeCheckpoint(
    attribution: PublicAuditCaptureAttributionV2,
    observation: unknown,
    dnsFacts: unknown,
  ): unknown;
  close(signal: AbortSignal): Promise<void>;
};

export type PublicAuditCaptureSessionOpenV2 = {
  configuration: PublicAuditCaptureRuntimeConfigurationV2;
  identity: PublicAuditCaptureSessionIdentityV2;
  targetUrl: string;
  branch: PublicAuditCaptureBranchV2;
  deadlineAt: number;
  signal: AbortSignal;
  rowBudget: PublicAuditCaptureFactsRowBudgetV2;
  reserve(byteLength: number): void;
  allocate: PublicAuditCaptureCheckpointAggregationDependenciesV2["allocate"];
  now: () => number;
};

export type PublicAuditCaptureSessionOpenerDependenciesV2 = {
  runDocker: PublicAuditCaptureRuntimeDockerV2;
  /** Shared monotonic clock; composition passes the same source used to create `deadlineAt`. */
  now?: () => number;
  createDnsContext(input: {
    configuration: PublicAuditCaptureRuntimeConfigurationV2;
    identity: PublicAuditCaptureSessionIdentityV2;
    branch: PublicAuditCaptureBranchV2;
    containerName: string;
    signal: AbortSignal;
  }): PublicAuditCaptureDnsContextV2;
  openBrowser(input: {
    configuration: PublicAuditCaptureRuntimeConfigurationV2;
    identity: PublicAuditCaptureSessionIdentityV2;
    targetUrl: string;
    branch: PublicAuditCaptureBranchV2;
    container: PublicAuditCaptureContainerConfigurationV2;
    dockerArgs: string[];
    signal: AbortSignal;
    deadlineAt: number;
    reserve(byteLength: number): void;
    rowBudget: PublicAuditCaptureFactsRowBudgetV2;
    allocate: PublicAuditCaptureCheckpointAggregationDependenciesV2["allocate"];
    now: () => number;
  }): Promise<PublicAuditCaptureBrowserAdapterV2>;
  waitForProxy?(input: {
    dockerBinary: string;
    dockerSocketPath: string;
    containerName: string;
    signal: AbortSignal;
    deadlineAt: number;
  }, runDocker: PublicAuditCaptureRuntimeDockerV2, now: () => number): Promise<void>;
};

const CHECKPOINTS: Readonly<Record<PublicAuditCaptureBranchV2, readonly PublicAuditCaptureAttributionV2[]>> = {
  reject: [
    { branch: "reject", phase: "before_consent", checkpoint: "initial" },
    { branch: "reject", phase: "rejected", checkpoint: "after_action" },
  ],
  accept_withdraw: [
    { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
    { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" },
    { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" },
    { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" },
    { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" },
  ],
};

/** Opens one V2-only browser branch, enforcing Docker isolation and canonical checkpoint order. */
export async function openDockerPublicAuditCaptureSessionV2(
  input: PublicAuditCaptureSessionOpenV2,
  dependencies: PublicAuditCaptureSessionOpenerDependenciesV2,
): Promise<PublicAuditCaptureSessionPortV2> {
  const now = createMonotonicClock(input.now);
  validateInput(input, dependencies, now);
  const { configuration, identity, branch, signal } = input;
  const names = resourceNames(identity.runId);
  const internalNetwork = names.internalNetwork;
  const container: PublicAuditCaptureContainerConfigurationV2 = {
    runId: identity.runId,
    analysisId: identity.analysisId,
    containerName: names.browser,
    internalNetwork,
    image: configuration.captureImage,
  };
  let networkMayExist = false;
  let proxyMayExist = false;
  let browserMayExist = false;
  let dns: PublicAuditCaptureDnsContextV2 | undefined;
  let browser: PublicAuditCaptureBrowserAdapterV2 | undefined;
  let closePromise: Promise<void> | undefined;
  let nextCheckpoint = 0;

  const cleanup = async (closeSignal: AbortSignal): Promise<void> => {
    const failures: Error[] = [];
    if (browser) {
      try { await browser.close(closeSignal); } catch { failures.push(new Error("browser_adapter_cleanup_failed")); }
      browser = undefined;
    }
    if (dns) {
      try { await dns.close(closeSignal); } catch { failures.push(new Error("dns_context_cleanup_failed")); }
      dns = undefined;
    }
    if (browserMayExist) {
      if (!await removeDockerResource(configuration, dependencies.runDocker, ["rm", "--force", names.browser],
        /no such container|no such object/iu)) failures.push(new Error("browser_container_cleanup_failed"));
      browserMayExist = false;
    }
    if (proxyMayExist) {
      if (!await removeDockerResource(configuration, dependencies.runDocker, ["rm", "--force", names.proxy],
        /no such container|no such object/iu)) failures.push(new Error("proxy_container_cleanup_failed"));
      proxyMayExist = false;
    }
    if (networkMayExist) {
      if (!await removeDockerResource(configuration, dependencies.runDocker, ["network", "rm", names.internalNetwork],
        /not found|no such network/iu)) failures.push(new Error("internal_network_cleanup_failed"));
      networkMayExist = false;
    }
    if (failures.length > 0) throw new Error("public_audit_capture_runtime_v2_cleanup_failed", { cause: failures[0] });
  };

  try {
    throwIfAborted(signal);
    networkMayExist = true;
    await dependencies.runDocker(configuration.dockerBinary, [
      "network", "create", "--internal",
      "--label", `${RUN_LABEL}=${identity.runId}`,
      "--label", `${ANALYSIS_LABEL}=${identity.analysisId}`,
      "--label", `${ROLE_LABEL}=public-audit-capture-network-v2`,
      names.internalNetwork,
    ], undefined, signal, 4_096, false, 10_000, configuration.dockerSocketPath);

    throwIfAborted(signal);
    proxyMayExist = true;
    await dependencies.runDocker(configuration.dockerBinary, proxyArguments(input, names.proxy), undefined,
      signal, 4_096, false, 15_000, configuration.dockerSocketPath);
    await dependencies.runDocker(configuration.dockerBinary, [
      "network", "connect", "--alias", "public-capture-proxy", internalNetwork, names.proxy,
    ], undefined, signal, 4_096, false, 10_000, configuration.dockerSocketPath);
    await (dependencies.waitForProxy ?? waitForPrivacyProxyV2)({
      dockerBinary: configuration.dockerBinary,
      dockerSocketPath: configuration.dockerSocketPath,
      containerName: names.proxy,
      signal,
      deadlineAt: input.deadlineAt,
    }, dependencies.runDocker, now);

    dns = dependencies.createDnsContext({ configuration, identity, branch, containerName: names.proxy, signal });
    throwIfAborted(signal);
    browserMayExist = true;
    browser = await dependencies.openBrowser({
      configuration, identity, targetUrl: input.targetUrl, branch, container,
      dockerArgs: publicAuditCaptureContainerArgumentsV2(container), signal,
      deadlineAt: input.deadlineAt, rowBudget: input.rowBudget, reserve: input.reserve,
      allocate: input.allocate, now: input.now,
    });
    throwIfAborted(signal);
  } catch {
    try { await cleanup(new AbortController().signal); }
    catch { throw new Error("public_audit_capture_runtime_v2_open_cleanup_failed"); }
    throw sanitizeOpenError();
  }

  return {
    captureCheckpoint: async (attribution, context) => {
      const expected = CHECKPOINTS[branch][nextCheckpoint];
      if (!expected || !sameAttribution(expected, attribution) || context.signal.aborted || signal.aborted) {
        throw new Error("public_audit_capture_runtime_v2_checkpoint_invalid");
      }
      await dns!.setContext(attribution.phase, attribution.checkpoint);
      throwIfAborted(context.signal);
      const observedAttribution = Object.freeze({ ...attribution });
      const observation = await browser!.captureCheckpoint(observedAttribution, context);
      throwIfAborted(context.signal);
      const dnsFacts = await dns!.readFacts(observedAttribution);
      throwIfAborted(context.signal);
      const snapshot = browser!.composeCheckpoint(observedAttribution, observation, dnsFacts);
      nextCheckpoint += 1;
      return snapshot;
    },
    close: (closeSignal) => {
      closePromise ??= cleanup(closeSignal);
      return closePromise;
    },
  };
}

function proxyArguments(input: PublicAuditCaptureSessionOpenV2, proxyName: string): string[] {
  const { configuration, identity, branch } = input;
  return [
    "run", "--detach", "--name", proxyName,
    "--label", `${RUN_LABEL}=${identity.runId}`,
    "--label", `${ANALYSIS_LABEL}=${identity.analysisId}`,
    "--label", `${ROLE_LABEL}=public-audit-capture-proxy-v2`,
    "--network", configuration.egressNetwork,
    "--read-only", "--user", "1000:1000", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "64",
    "--memory", "128m", "--memory-swap", "128m", "--cpus", "0.25",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
    "--log-driver", "none",
    "--env", "DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED=1",
    "--env", `DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID=${identity.analysisId}`,
    "--env", `DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID=${identity.runId}`,
    "--env", `DS_PUBLIC_AUDIT_CAPTURE_DNS_REQUEST_ID=${identity.requestId}`,
    "--env", `DS_PUBLIC_AUDIT_CAPTURE_DNS_BRANCH=${branch}`,
    "--env", `DS_PRIVACY_MAX_RECEIVED_BYTES=${16 * 1024 * 1024}`,
    configuration.proxyImage,
  ];
}

async function waitForPrivacyProxyV2(
  input: { dockerBinary: string; dockerSocketPath: string; containerName: string; signal: AbortSignal; deadlineAt: number },
  runDocker: PublicAuditCaptureRuntimeDockerV2,
  now: () => number,
): Promise<void> {
  const timeoutAt = Math.min(input.deadlineAt, now() + 5_000);
  while (now() < timeoutAt) {
    throwIfAborted(input.signal);
    const remainingBeforeProbe = timeoutAt - now();
    if (remainingBeforeProbe <= 0) break;
    try {
      const output = await runDocker(input.dockerBinary, [
        "exec", input.containerName, "node", "-e",
        "const net=require('node:net');const s=net.connect(3128,'127.0.0.1');s.setTimeout(500);s.once('connect',()=>{process.stdout.write('ready\\n');s.destroy()});s.once('error',()=>process.exitCode=1);s.once('timeout',()=>{s.destroy();process.exitCode=1});",
      ], undefined, input.signal, 1_024, true, Math.min(1_000, remainingBeforeProbe), input.dockerSocketPath);
      if (output.trim() === "ready") return;
    } catch { /* The proxy may still be starting; only bounded diagnostics are observed. */ }
    const remainingMs = timeoutAt - now();
    if (remainingMs <= 0) break;
    await new Promise((resolve) => setTimeout(resolve, Math.min(100, remainingMs)));
  }
  throw new Error("public_audit_capture_runtime_v2_proxy_timeout");
}

async function removeDockerResource(
  configuration: PublicAuditCaptureRuntimeConfigurationV2,
  runDocker: PublicAuditCaptureRuntimeDockerV2,
  args: string[],
  absentPattern: RegExp,
): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await runDocker(configuration.dockerBinary, args, undefined, undefined, 1_024, false,
        CLEANUP_TIMEOUT_MS, configuration.dockerSocketPath, absentPattern);
      return true;
    } catch {
      if (attempt === 2) return false;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  return false;
}

function validateInput(
  input: PublicAuditCaptureSessionOpenV2,
  dependencies: PublicAuditCaptureSessionOpenerDependenciesV2,
  now: () => number,
): void {
  const { configuration, identity } = input;
  let parsedTarget: ReturnType<typeof parseScanTargetUrl>;
  try { parsedTarget = parseScanTargetUrl(input.targetUrl); } catch { return invalid(); }
  if (!UUID.test(identity.analysisId) || !UUID.test(identity.runId) || !UUID.test(identity.requestId) ||
      new Set([identity.analysisId, identity.runId, identity.requestId]).size !== 3 ||
      parsedTarget.targetUrl !== input.targetUrl || parsedTarget.hostname !== identity.requestedHostname ||
      !["reject", "accept_withdraw"].includes(input.branch) || !Number.isFinite(input.deadlineAt) ||
      input.deadlineAt <= now() || input.signal.aborted || typeof input.reserve !== "function" ||
      typeof input.allocate !== "function" || typeof input.now !== "function" ||
      !input.rowBudget || input.rowBudget.analysisId !== identity.analysisId ||
      typeof input.rowBudget.reserveNavigationEvent !== "function" ||
      typeof input.rowBudget.reserveSourceRow !== "function" || typeof input.rowBudget.snapshot !== "function" ||
      !configuration.dockerBinary.startsWith("/") || !configuration.dockerSocketPath.startsWith("/") ||
      !DOCKER_NAME.test(configuration.egressNetwork) || ["host", "none"].includes(configuration.egressNetwork) ||
      !IMAGE_DIGEST.test(configuration.captureImage) || !IMAGE_DIGEST.test(configuration.proxyImage) ||
      typeof dependencies.runDocker !== "function" || typeof dependencies.createDnsContext !== "function" ||
      typeof dependencies.openBrowser !== "function") invalid();
}

function createMonotonicClock(now: () => number): () => number {
  let lastValue = Number.NEGATIVE_INFINITY;
  return () => {
    let value: number;
    try { value = now(); } catch { return invalid(); }
    if (!Number.isFinite(value) || value < lastValue) return invalid();
    lastValue = value;
    return value;
  };
}

function resourceNames(runId: string) {
  return {
    internalNetwork: `development-security-public-v2-${runId}`,
    proxy: `development-security-public-proxy-v2-${runId}`,
    browser: `development-security-public-capture-v2-${runId}`,
  };
}

function sameAttribution(left: PublicAuditCaptureAttributionV2, right: PublicAuditCaptureAttributionV2): boolean {
  return left.branch === right.branch && left.phase === right.phase && left.checkpoint === right.checkpoint;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error("public_audit_capture_runtime_v2_aborted");
}

function sanitizeOpenError(): Error {
  return new Error("public_audit_capture_runtime_v2_open_failed");
}

function invalid(): never {
  throw new Error("public_audit_capture_runtime_v2_config_invalid");
}
