import {
  parsePublicAuditLunaAdvisoryV2,
  parsePublicAuditLunaInputV2,
  type PublicAuditLunaToolRequestV2,
} from "@desarrolloseguro/core";
import {
  createPublicAuditLunaRecheckProxyRunArgumentsV2,
  openDockerPublicAuditLunaRecheckProxyV2,
  type PublicAuditLunaRecheckProxyOpenerInputV2,
  type PublicAuditLunaRecheckProxyOpenerDependenciesV2,
  type PublicAuditLunaRecheckProxyRuntimeConfigurationV2,
} from "./docker-public-audit-luna-recheck-proxy-opener-v2.js";
import { createPublicAuditLunaRecheckProxyClientV2 } from "./public-audit-luna-recheck-proxy-client-v2.js";
import { createPublicAuditLunaRecheckBrokerV2 } from "./public-audit-luna-recheck-broker-v2.js";
import type { PublicAuditLunaRecheckProxyIdentityV2 } from "./public-audit-luna-recheck-proxy-protocol-v2.js";
import type { PublicAuditLunaFollowupBrokerResultV2 } from "./public-audit-luna-investigation-flow-v2.js";

export type PublicAuditLunaRecheckSessionDependenciesV2 = Omit<PublicAuditLunaRecheckProxyOpenerDependenciesV2, "runDocker"> & {
  runDocker: PublicAuditLunaRecheckProxyOpenerDependenciesV2["runDocker"];
  reserveBytes(byteLength: number): boolean;
  openProxy?: (input: PublicAuditLunaRecheckProxyOpenerInputV2) => Promise<{ close(): Promise<void> }>;
};

/** Composes validated advisory, global reservation, proxy client, fixed probes and guaranteed cleanup. */
export function createPublicAuditLunaRecheckSessionV2(
  configuration: PublicAuditLunaRecheckProxyRuntimeConfigurationV2,
  identity: PublicAuditLunaRecheckProxyIdentityV2,
  dependencies: PublicAuditLunaRecheckSessionDependenciesV2,
): {
  execute(request: PublicAuditLunaToolRequestV2, manifest: unknown, signal: AbortSignal): Promise<PublicAuditLunaFollowupBrokerResultV2>;
} {
  validateDependencies(dependencies);
  try {
    createPublicAuditLunaRecheckProxyRunArgumentsV2({ configuration, identity, signal: new AbortController().signal });
  } catch {
    invalid();
  }
  const openProxy = dependencies.openProxy ?? ((input) => openDockerPublicAuditLunaRecheckProxyV2(input, dependencies));
  return {
    async execute(requestInput, manifestInput, signal) {
      if (signal.aborted) return { status: "cancelled" };
      const { request, manifest } = validateRequest(requestInput, manifestInput, identity);
      let cleanupFailed = false;
      const broker = createPublicAuditLunaRecheckBrokerV2({
        identity,
        reserveBytes: dependencies.reserveBytes,
        probe: {
          async observe(proxyRequest, probeSignal) {
            const proxy = await openProxy({ configuration, identity, signal: probeSignal });
            const client = createPublicAuditLunaRecheckProxyClientV2({
              dockerBinary: configuration.dockerBinary,
              dockerSocketPath: configuration.dockerSocketPath,
              analysisId: identity.analysisId,
            }, { runDocker: dependencies.runDocker });
            let observation: unknown;
            try { observation = await client.observe(proxyRequest, probeSignal); }
            finally { try { await proxy.close(); } catch { cleanupFailed = true; } }
            if (cleanupFailed) throw new Error("public_audit_luna_recheck_session_v2_cleanup_failed");
            return observation;
          },
        },
      });
      const result = await broker.execute(request, manifest, signal);
      if (signal.aborted) return { status: "cancelled" };
      if (cleanupFailed) return { status: "unavailable" };
      return result;
    },
  };
}

function validateRequest(
  requestInput: PublicAuditLunaToolRequestV2,
  manifestInput: unknown,
  identity: PublicAuditLunaRecheckProxyIdentityV2,
): { request: Extract<PublicAuditLunaToolRequestV2, { kind: "request_recheck" }>; manifest: ReturnType<typeof parsePublicAuditLunaInputV2> } {
  try {
    const manifest = parsePublicAuditLunaInputV2(manifestInput);
    if (identity.runId !== manifest.run.runId) invalid();
    const advisory = parsePublicAuditLunaAdvisoryV2({
      policyVersion: "public-audit-luna-advisory-v2", terminal: requestInput,
    }, manifest);
    if (advisory.terminal.kind !== "request_recheck") invalid();
    return { request: advisory.terminal, manifest };
  } catch {
    throw new Error("public_audit_luna_recheck_session_v2_input_invalid");
  }
}

function validateDependencies(dependencies: PublicAuditLunaRecheckSessionDependenciesV2): void {
  if (!isRecord(dependencies) || typeof dependencies.runDocker !== "function" ||
      typeof dependencies.reserveBytes !== "function" || dependencies.openProxy !== undefined && typeof dependencies.openProxy !== "function" ||
      dependencies.now !== undefined && typeof dependencies.now !== "function" ||
      dependencies.waitUntilReady !== undefined && typeof dependencies.waitUntilReady !== "function") invalid();
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function invalid(): never { throw new Error("public_audit_luna_recheck_session_v2_configuration_invalid"); }
