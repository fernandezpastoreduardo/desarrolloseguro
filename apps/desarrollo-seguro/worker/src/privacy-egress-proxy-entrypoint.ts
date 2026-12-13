import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import { createPrivacyEgressProxy, type PrivacyEgressProxyOptions } from "./privacy-egress-proxy.js";
import { createPublicAuditCaptureProxyDnsCollectorV1 } from "./public-audit-capture-proxy-dns-collector-v1.js";
import {
  startPublicAuditCaptureProxyDnsControlServerV1,
  type PublicAuditCaptureProxyDnsControlServerOptionsV1,
} from "./public-audit-capture-proxy-dns-control-server-v1.js";
import {
  startPublicAuditLunaRecheckProxyControlServerV2,
  type PublicAuditLunaRecheckProxyControlServerOptionsV2,
} from "./public-audit-luna-recheck-proxy-control-server-v2.js";
import { createPublicAuditLunaRecheckProxyProbeV2 } from "./public-audit-luna-recheck-proxy-probe-v2.js";

const DEFAULT_RECEIVED_BYTE_LIMIT = PRIVACY_BROWSER_BUDGET.receivedBytes;
const PORT = 3_128;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const PUBLIC_DNS_ENABLED_ENV = "DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED";
const PUBLIC_RECHECK_ENABLED_ENV = "DS_PUBLIC_AUDIT_LUNA_RECHECK_ENABLED";

type EntrypointProxy = ReturnType<typeof createPrivacyEgressProxy>;
type EntrypointControlServer = Awaited<ReturnType<typeof startPublicAuditCaptureProxyDnsControlServerV1>>;
type EntrypointRecheckControlServer = Awaited<ReturnType<typeof startPublicAuditLunaRecheckProxyControlServerV2>>;

export type PrivacyEgressProxyEntrypointDependenciesV1 = {
  createProxy?: (options: PrivacyEgressProxyOptions) => EntrypointProxy;
  startControlServer?: (options: PublicAuditCaptureProxyDnsControlServerOptionsV1) => Promise<EntrypointControlServer>;
  startRecheckControlServer?: (options: PublicAuditLunaRecheckProxyControlServerOptionsV2) => Promise<EntrypointRecheckControlServer>;
  writeStdout?: (line: string) => void;
  writeStderr?: (line: string) => void;
  setExitCode?: (code: number) => void;
};

export type RunningPrivacyEgressProxyEntrypointV1 = {
  close(): Promise<void>;
};

/** Starts the privacy proxy; DNS evidence control is opt-in and public-capture-only. */
export async function startPrivacyEgressProxyEntrypointV1(
  environment: NodeJS.ProcessEnv = process.env,
  dependencies: PrivacyEgressProxyEntrypointDependenciesV1 = {},
): Promise<RunningPrivacyEgressProxyEntrypointV1> {
  const maxReceivedBytes = readPositiveInteger(environment.DS_PRIVACY_MAX_RECEIVED_BYTES, DEFAULT_RECEIVED_BYTE_LIMIT);
  const publicDnsConfiguration = readPublicDnsConfiguration(environment);
  const publicRecheckIdentity = readPublicRecheckIdentity(environment);
  const createProxy = dependencies.createProxy ?? createPrivacyEgressProxy;
  const startControlServer = dependencies.startControlServer ?? startPublicAuditCaptureProxyDnsControlServerV1;
  const startRecheckControlServer = dependencies.startRecheckControlServer ?? startPublicAuditLunaRecheckProxyControlServerV2;
  const writeStdout = dependencies.writeStdout ?? ((line) => process.stdout.write(line));
  const writeStderr = dependencies.writeStderr ?? ((line) => process.stderr.write(line));
  const setExitCode = dependencies.setExitCode ?? ((code) => { process.exitCode = code; });

  let controlServer: EntrypointControlServer | undefined;
  let recheckControlServer: EntrypointRecheckControlServer | undefined;
  let proxy: EntrypointProxy | undefined;
  try {
    let dnsObserver: PrivacyEgressProxyOptions["dnsObserver"];
    if (publicDnsConfiguration) {
      const collector = createPublicAuditCaptureProxyDnsCollectorV1(publicDnsConfiguration);
      controlServer = await startControlServer({
        setContext: (request) => { collector.setContext(request); },
        readFacts: (request) => collector.readFacts(request),
      });
      dnsObserver = collector;
    }
    if (publicRecheckIdentity) {
      const probe = createPublicAuditLunaRecheckProxyProbeV2();
      recheckControlServer = await startRecheckControlServer({
        identity: publicRecheckIdentity,
        execute: (request, signal) => probe.execute(request, signal),
      });
    }

    proxy = createProxy({
      host: "0.0.0.0",
      port: PORT,
      maxReceivedBytes,
      ...(dnsObserver ? { dnsObserver } : {}),
    });
    await proxy.listen();
    writeStdout(`${JSON.stringify({ event: "privacy_proxy_ready", port: PORT })}\n`);
  } catch {
    await closeAfterStartFailure(proxy, controlServer, recheckControlServer);
    throw new Error("privacy_proxy_start_failed");
  }

  const activeProxy = proxy;
  let closePromise: Promise<void> | undefined;
  return {
    close() {
      closePromise ??= closeRunningProxy(activeProxy, controlServer, recheckControlServer, writeStdout, writeStderr, setExitCode);
      return closePromise;
    },
  };
}

async function closeRunningProxy(
  proxy: EntrypointProxy,
  controlServer: EntrypointControlServer | undefined,
  recheckControlServer: EntrypointRecheckControlServer | undefined,
  writeStdout: (line: string) => void,
  writeStderr: (line: string) => void,
  setExitCode: (code: number) => void,
): Promise<void> {
  let failed = false;
  try { await proxy.close(); } catch { failed = true; }
  try { await recheckControlServer?.close(); } catch { failed = true; }
  try { await controlServer?.close(); } catch { failed = true; }
  if (failed) {
    writeStderr("privacy_proxy_close_failed\n");
    setExitCode(1);
    return;
  }
  writeStdout(`${JSON.stringify({ event: "privacy_proxy_stats", ...proxy.stats() })}\n`);
  setExitCode(0);
}

async function closeAfterStartFailure(
  proxy: EntrypointProxy | undefined,
  controlServer: EntrypointControlServer | undefined,
  recheckControlServer: EntrypointRecheckControlServer | undefined,
): Promise<void> {
  try { await proxy?.close(); } catch { /* Preserve the closed startup error code. */ }
  try { await recheckControlServer?.close(); } catch { /* Preserve the closed startup error code. */ }
  try { await controlServer?.close(); } catch { /* Preserve the closed startup error code. */ }
}

function readPublicDnsConfiguration(environment: NodeJS.ProcessEnv) {
  const enabled = environment[PUBLIC_DNS_ENABLED_ENV];
  if (enabled === undefined || enabled === "0") return undefined;
  if (enabled !== "1") throw new Error("privacy_proxy_public_capture_config_invalid");

  const analysisId = environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID;
  const runId = environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID;
  const requestId = environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_REQUEST_ID;
  const branch = environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_BRANCH;
  const maxAttempts = readDnsAttemptLimit(environment.DS_PUBLIC_AUDIT_CAPTURE_DNS_MAX_ATTEMPTS);
  if (!analysisId || !runId || !requestId || !UUID.test(analysisId) || !UUID.test(runId) || !UUID.test(requestId) ||
      analysisId === runId || analysisId === requestId || runId === requestId ||
      branch !== "reject" && branch !== "accept_withdraw") {
    throw new Error("privacy_proxy_public_capture_config_invalid");
  }
  return { analysisId, runId, requestId, branch, maxAttempts } as const;
}

function readPublicRecheckIdentity(environment: NodeJS.ProcessEnv) {
  const enabled = environment[PUBLIC_RECHECK_ENABLED_ENV];
  if (enabled === undefined || enabled === "0") return undefined;
  if (enabled !== "1") throw new Error("privacy_proxy_public_recheck_config_invalid");
  const analysisId = environment.DS_PUBLIC_AUDIT_LUNA_RECHECK_ANALYSIS_ID;
  const runId = environment.DS_PUBLIC_AUDIT_LUNA_RECHECK_RUN_ID;
  const requestId = environment.DS_PUBLIC_AUDIT_LUNA_RECHECK_REQUEST_ID;
  if (!analysisId || !runId || !requestId || !UUID.test(analysisId) || !UUID.test(runId) || !UUID.test(requestId) ||
      analysisId === runId || analysisId === requestId || runId === requestId) {
    throw new Error("privacy_proxy_public_recheck_config_invalid");
  }
  return Object.freeze({ analysisId, runId, requestId });
}

function readPositiveInteger(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > PRIVACY_BROWSER_BUDGET.receivedBytes) {
    throw new Error("privacy_proxy_limit_invalid");
  }
  return parsed;
}

function readDnsAttemptLimit(value: string | undefined): number {
  if (value === undefined || !/^[1-9]\d*$/u.test(value)) {
    throw new Error("privacy_proxy_public_capture_config_invalid");
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 300) {
    throw new Error("privacy_proxy_public_capture_config_invalid");
  }
  return parsed;
}

async function main(): Promise<void> {
  const running = await startPrivacyEgressProxyEntrypointV1();
  process.once("SIGTERM", () => { void running.close(); });
  process.once("SIGINT", () => { void running.close(); });
}

if (isDirectExecution()) {
  void main().catch(() => {
    process.stderr.write("privacy_proxy_start_failed\n");
    process.exitCode = 1;
  });
}

function isDirectExecution(): boolean {
  const entrypoint = process.argv[1];
  return typeof entrypoint === "string" && resolve(entrypoint) === fileURLToPath(import.meta.url);
}
