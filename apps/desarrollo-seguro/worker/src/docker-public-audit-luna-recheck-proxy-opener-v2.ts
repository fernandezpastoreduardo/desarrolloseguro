import type { PublicAuditCaptureRuntimeDockerV2 } from "./docker-public-audit-capture-session-opener-v2.js";
import type { PublicAuditLunaRecheckProxyIdentityV2 } from "./public-audit-luna-recheck-proxy-protocol-v2.js";

const RUN_LABEL = "io.desarrolloseguro.runId";
const ANALYSIS_LABEL = "io.desarrolloseguro.analysisId";
const ROLE_LABEL = "io.desarrolloseguro.role";
const ROLE = "public-audit-recheck-proxy-v2";
const MAX_TIMEOUT_MS = 30_000;
const CLEANUP_TIMEOUT_MS = 3_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const NAME = /^[a-z0-9][a-z0-9_.-]{0,62}$/u;
const IMAGE_DIGEST = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}@sha256:[a-f0-9]{64}$/iu;

export type PublicAuditLunaRecheckProxyRuntimeConfigurationV2 = {
  dockerBinary: string;
  dockerSocketPath: string;
  egressNetwork: string;
  proxyImage: string;
};

export type PublicAuditLunaRecheckProxyOpenerInputV2 = {
  configuration: PublicAuditLunaRecheckProxyRuntimeConfigurationV2;
  identity: PublicAuditLunaRecheckProxyIdentityV2;
  signal: AbortSignal;
};

export type PublicAuditLunaRecheckProxyOpenerDependenciesV2 = {
  runDocker: PublicAuditCaptureRuntimeDockerV2;
  now?: () => number;
  waitUntilReady?: (input: { dockerBinary: string; dockerSocketPath: string; containerName: string; signal: AbortSignal; deadlineAt: number }, runDocker: PublicAuditCaptureRuntimeDockerV2, now: () => number) => Promise<void>;
};

export type PublicAuditLunaRecheckProxyRuntimeV2 = {
  containerName: string;
  close(): Promise<void>;
};

/** Starts one restricted egress proxy for the validated Luna follow-up and owns its cleanup. */
export async function openDockerPublicAuditLunaRecheckProxyV2(
  input: PublicAuditLunaRecheckProxyOpenerInputV2,
  dependencies: PublicAuditLunaRecheckProxyOpenerDependenciesV2,
): Promise<PublicAuditLunaRecheckProxyRuntimeV2> {
  const now = monotonicClock(dependencies.now ?? Date.now);
  validate(input, dependencies);
  const containerName = `development-security-public-recheck-proxy-v2-${input.identity.runId}`;
  const deadlineAt = now() + MAX_TIMEOUT_MS;
  let mayExist = false;
  let closed = false;
  let closePromise: Promise<void> | undefined;
  try {
    throwIfAborted(input.signal);
    await dependencies.runDocker(input.configuration.dockerBinary, createPublicAuditLunaRecheckProxyRunArgumentsV2(input), undefined,
      input.signal, 4_096, false, 15_000, input.configuration.dockerSocketPath);
    mayExist = true;
    await (dependencies.waitUntilReady ?? waitUntilReady)({ ...input.configuration, containerName, signal: input.signal, deadlineAt }, dependencies.runDocker, now);
    throwIfAborted(input.signal);
  } catch {
    try { await cleanup(); } catch { throw new Error("public_audit_luna_recheck_proxy_v2_open_cleanup_failed"); }
    throw new Error(input.signal.aborted
      ? "public_audit_luna_recheck_proxy_v2_aborted"
      : "public_audit_luna_recheck_proxy_v2_open_failed");
  }
  return {
    containerName,
    close() {
      closePromise ??= cleanup().finally(() => { closePromise = undefined; });
      return closePromise;
    },
  };

  async function cleanup(): Promise<void> {
    if (closed) return;
    if (!mayExist) { closed = true; return; }
    if (!await removeOwnedContainer(input, containerName, dependencies.runDocker)) {
      throw new Error("public_audit_luna_recheck_proxy_v2_cleanup_failed");
    }
    mayExist = false;
    closed = true;
  }
}

export function createPublicAuditLunaRecheckProxyRunArgumentsV2(input: PublicAuditLunaRecheckProxyOpenerInputV2): string[] {
  validateShallow(input);
  const { configuration, identity } = input;
  const containerName = `development-security-public-recheck-proxy-v2-${identity.runId}`;
  return [
    "run", "--detach", "--name", containerName,
    "--label", `${RUN_LABEL}=${identity.runId}`,
    "--label", `${ANALYSIS_LABEL}=${identity.analysisId}`,
    "--label", `${ROLE_LABEL}=${ROLE}`,
    "--network", configuration.egressNetwork,
    "--read-only", "--user", "1000:1000", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "32",
    "--memory", "128m", "--memory-swap", "128m", "--cpus", "0.25",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=8m,uid=1000,gid=1000",
    "--log-driver", "none",
    "--env", "DS_PUBLIC_AUDIT_LUNA_RECHECK_ENABLED=1",
    "--env", `DS_PUBLIC_AUDIT_LUNA_RECHECK_ANALYSIS_ID=${identity.analysisId}`,
    "--env", `DS_PUBLIC_AUDIT_LUNA_RECHECK_RUN_ID=${identity.runId}`,
    "--env", `DS_PUBLIC_AUDIT_LUNA_RECHECK_REQUEST_ID=${identity.requestId}`,
    configuration.proxyImage,
  ];
}

async function waitUntilReady(
  input: { dockerBinary: string; dockerSocketPath: string; containerName: string; signal: AbortSignal; deadlineAt: number },
  runDocker: PublicAuditCaptureRuntimeDockerV2,
  now: () => number,
): Promise<void> {
  const timeoutAt = Math.min(input.deadlineAt, now() + 5_000);
  while (now() < timeoutAt) {
    throwIfAborted(input.signal);
    const remaining = timeoutAt - now();
    if (remaining <= 0) break;
    try {
      const output = await runDocker(input.dockerBinary, [
        "exec", input.containerName, "node", "-e",
        "const n=require('node:net');const s=n.connect(43178,'127.0.0.1');s.setTimeout(300);s.once('connect',()=>{process.stdout.write('ready\\n');s.destroy()});s.once('error',()=>process.exitCode=1);s.once('timeout',()=>{s.destroy();process.exitCode=1});",
      ], undefined, input.signal, 1_024, true, Math.min(1_000, remaining), input.dockerSocketPath);
      if (output.trim() === "ready") return;
    } catch { /* The one-shot proxy may still be starting. */ }
    await new Promise((resolve) => setTimeout(resolve, Math.min(100, Math.max(0, timeoutAt - now()))));
  }
  throw new Error("public_audit_luna_recheck_proxy_v2_readiness_timeout");
}

async function removeOwnedContainer(
  input: PublicAuditLunaRecheckProxyOpenerInputV2,
  containerName: string,
  runDocker: PublicAuditCaptureRuntimeDockerV2,
): Promise<boolean> {
  let inspected: string;
  try {
    inspected = await runDocker(input.configuration.dockerBinary,
      ["inspect", "--format", "{{.Id}}|{{json .Config.Labels}}", containerName], undefined,
      undefined, 4_096, false, CLEANUP_TIMEOUT_MS, input.configuration.dockerSocketPath);
  } catch { return false; }
  const separator = inspected.indexOf("|");
  if (separator !== 64 || inspected.indexOf("|", separator + 1) !== -1 || !/^[a-f0-9]{64}$/iu.test(inspected.slice(0, separator))) return false;
  const containerId = inspected.slice(0, separator);
  let labels: unknown;
  try { labels = JSON.parse(inspected.slice(separator + 1).trim()) as unknown; } catch { return false; }
  if (!isRecord(labels) || labels[RUN_LABEL] !== input.identity.runId || labels[ANALYSIS_LABEL] !== input.identity.analysisId || labels[ROLE_LABEL] !== ROLE) {
    return false;
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await runDocker(input.configuration.dockerBinary, ["rm", "--force", containerId], undefined,
        undefined, 1_024, false, CLEANUP_TIMEOUT_MS, input.configuration.dockerSocketPath,
        /no such container|no such object/iu);
      return true;
    } catch { if (attempt === 2) return false; }
  }
  return false;
}

function validate(input: PublicAuditLunaRecheckProxyOpenerInputV2, dependencies: PublicAuditLunaRecheckProxyOpenerDependenciesV2): void {
  validateShallow(input);
  if (!isRecord(dependencies) || typeof dependencies.runDocker !== "function" ||
      dependencies.now !== undefined && typeof dependencies.now !== "function" ||
      dependencies.waitUntilReady !== undefined && typeof dependencies.waitUntilReady !== "function") invalid();
}

function validateShallow(input: PublicAuditLunaRecheckProxyOpenerInputV2): void {
  if (!isRecord(input) || !isRecord(input.configuration) || !isRecord(input.identity) || !isAbortSignal(input.signal)) invalid();
  const { configuration, identity } = input;
  if (!configuration.dockerBinary.startsWith("/") || !configuration.dockerSocketPath.startsWith("/") ||
      typeof configuration.egressNetwork !== "string" || !NAME.test(configuration.egressNetwork) || configuration.egressNetwork === "none" ||
      typeof configuration.proxyImage !== "string" || !IMAGE_DIGEST.test(configuration.proxyImage) ||
      !UUID.test(identity.analysisId) || !UUID.test(identity.runId) || !UUID.test(identity.requestId) ||
      new Set([identity.analysisId, identity.runId, identity.requestId]).size !== 3) invalid();
}

function monotonicClock(now: () => number): () => number {
  let previous = Number.NEGATIVE_INFINITY;
  return () => {
    const value = now();
    if (!Number.isFinite(value) || value < previous) invalid();
    previous = value;
    return value;
  };
}
function throwIfAborted(signal: AbortSignal): void { if (signal.aborted) throw new Error("public_audit_luna_recheck_proxy_v2_aborted"); }
function isAbortSignal(value: unknown): value is AbortSignal { return isRecord(value) && typeof value.aborted === "boolean" && typeof value.addEventListener === "function"; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function invalid(): never { throw new Error("public_audit_luna_recheck_proxy_v2_configuration_invalid"); }
