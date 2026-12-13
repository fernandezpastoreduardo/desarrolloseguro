import {
  parsePublicAuditLunaAdvisoryV2,
  parsePublicAuditLunaFollowupV2,
  parsePublicAuditLunaInputV2,
  type PublicAuditLunaToolRequestV2,
} from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2,
  parsePublicAuditLunaRecheckProxyRequestV2,
  parsePublicAuditLunaRecheckProxyResponseV2,
  type PublicAuditLunaRecheckProxyIdentityV2,
  type PublicAuditLunaRecheckProxyRequestV2,
} from "./public-audit-luna-recheck-proxy-protocol-v2.js";
import { safeTransportErrorCode } from "./pinned-transport-error.js";
import type { PublicAuditLunaFollowupBrokerResultV2 } from "./public-audit-luna-investigation-flow-v2.js";

export type PublicAuditLunaRecheckBrokerDependenciesV2 = {
  identity: PublicAuditLunaRecheckProxyIdentityV2;
  reserveBytes(byteLength: number): boolean;
  probe: {
    observe(request: PublicAuditLunaRecheckProxyRequestV2, signal: AbortSignal): Promise<unknown>;
  };
};

/** Executes one evidence-bound control through a trusted, fixed-operation network adapter. */
export function createPublicAuditLunaRecheckBrokerV2(dependencies: PublicAuditLunaRecheckBrokerDependenciesV2): {
  execute(requestInput: unknown, manifestInput: unknown, signal: AbortSignal): Promise<PublicAuditLunaFollowupBrokerResultV2>;
} {
  validateDependencies(dependencies);
  return {
    async execute(requestInput, manifestInput, signal) {
      if (!isAbortSignal(signal)) throw new Error("public_audit_luna_recheck_broker_v2_signal_invalid");
      if (signal.aborted) return { status: "cancelled" };

      let request: Extract<PublicAuditLunaToolRequestV2, { kind: "request_recheck" }>;
      let manifest;
      try {
        manifest = parsePublicAuditLunaInputV2(manifestInput);
        const advisory = parsePublicAuditLunaAdvisoryV2({
          policyVersion: "public-audit-luna-advisory-v2", terminal: requestInput,
        }, manifest);
        if (advisory.terminal.kind !== "request_recheck") invalid();
        request = advisory.terminal;
      } catch {
        throw new Error("public_audit_luna_recheck_broker_v2_input_invalid");
      }

      let proxyRequest: PublicAuditLunaRecheckProxyRequestV2;
      try {
        if (dependencies.identity.runId !== manifest.run.runId) invalid();
        proxyRequest = parsePublicAuditLunaRecheckProxyRequestV2({
          ...dependencies.identity, protocolVersion: 2, kind: "recheck",
          controlId: request.controlId, hostname: request.hostname, phase: request.phase,
        });
      } catch {
        throw new Error("public_audit_luna_recheck_broker_v2_input_invalid");
      }
      let globalReservationGranted = false;
      try { globalReservationGranted = dependencies.reserveBytes(PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2); } catch { /* fail closed */ }
      if (!globalReservationGranted) return { status: "unavailable" };

      let probeResult: unknown;
      try {
        probeResult = await dependencies.probe.observe(proxyRequest, signal);
      } catch (error) {
        if (signal.aborted) return { status: "cancelled" };
        const followup = buildUnavailable(request, 0, 0, safeTransportErrorCode(error, "transport_failed"));
        return validateFollowupOrUnavailable(followup, manifest, request);
      }
      if (signal.aborted) return { status: "cancelled" };
      let probe;
      try { probe = parsePublicAuditLunaRecheckProxyResponseV2(probeResult, proxyRequest); } catch { return { status: "unavailable" }; }

      const evidence = probe.evidence;
      const hasEvidence = Object.keys(evidence).length > 0;
      const causeCode = probe.causeCode === null
        ? null
        : safeTransportErrorCode(probe.causeCode, "transport_failed");
      if (!hasEvidence && causeCode === null) return { status: "unavailable" };
      const followup = {
        policyVersion: "public-audit-luna-followup-v2",
        kind: "recheck",
        evidenceRefs: request.evidenceRefs,
        result: {
          status: probe.status,
          controlId: request.controlId,
          hostname: request.hostname,
          phase: request.phase,
          evidence,
          requestsCount: probe.requestsCount,
          bytesCount: probe.bytesCount,
          causeCode,
        },
      };
      return validateFollowupOrUnavailable(followup, manifest, request);
    },
  };
}

function validateFollowupOrUnavailable(
  followup: unknown,
  manifest: unknown,
  request: Extract<PublicAuditLunaToolRequestV2, { kind: "request_recheck" }>,
): PublicAuditLunaFollowupBrokerResultV2 {
  try {
    parsePublicAuditLunaFollowupV2(followup, manifest, {
      policyVersion: "public-audit-luna-advisory-v2", terminal: request,
    });
    return { status: "available", followup };
  } catch {
    return { status: "unavailable" };
  }
}

function buildUnavailable(
  request: Extract<PublicAuditLunaToolRequestV2, { kind: "request_recheck" }>,
  requestsCount: number,
  bytesCount: number,
  causeCode: string,
) {
  return {
    policyVersion: "public-audit-luna-followup-v2",
    kind: "recheck",
    evidenceRefs: request.evidenceRefs,
    result: { status: "unavailable", controlId: request.controlId, hostname: request.hostname,
      phase: request.phase, evidence: {}, requestsCount, bytesCount, causeCode },
  };
}

function validateDependencies(dependencies: PublicAuditLunaRecheckBrokerDependenciesV2): void {
  if (!isRecord(dependencies) || !isRecord(dependencies.identity) || typeof dependencies.reserveBytes !== "function" || !isRecord(dependencies.probe) ||
      typeof dependencies.probe.observe !== "function") invalid();
}
function isAbortSignal(value: unknown): value is AbortSignal {
  return isRecord(value) && typeof value.aborted === "boolean" && typeof value.addEventListener === "function" &&
    typeof value.removeEventListener === "function";
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function invalid(): never { throw new Error("public_audit_luna_recheck_broker_v2_configuration_invalid"); }
