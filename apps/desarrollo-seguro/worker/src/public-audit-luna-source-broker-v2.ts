import {
  parsePublicAuditLunaAdvisoryV2,
  parsePublicAuditLunaFollowupV2,
  parsePublicAuditLunaInputV2,
  type PublicAuditLunaToolRequestV2,
} from "@desarrolloseguro/core";
import {
  createPublicAuditRegisteredSourceReaderV1,
  type PublicAuditRegisteredSourceReadRequestV1,
  type PublicAuditRegisteredSourceReadResultV1,
} from "./public-audit-registered-source-reader-v1.js";
import type { PublicAuditLunaFollowupBrokerResultV2 } from "./public-audit-luna-investigation-flow-v2.js";

export type PublicAuditLunaSourceBrokerDependenciesV2 = {
  readSource?: (request: PublicAuditRegisteredSourceReadRequestV1) => Promise<PublicAuditRegisteredSourceReadResultV1>;
};

/** Reads only a catalogued source bound to a V2 request, then projects a small untrusted text follow-up. */
export function createPublicAuditLunaSourceBrokerV2(dependencies: PublicAuditLunaSourceBrokerDependenciesV2 = {}): {
  execute(requestInput: unknown, manifestInput: unknown, signal: AbortSignal): Promise<PublicAuditLunaFollowupBrokerResultV2>;
} {
  const defaultReader = createPublicAuditRegisteredSourceReaderV1();
  const readSource = dependencies.readSource ?? defaultReader;
  return {
    async execute(requestInput, manifestInput, signal) {
      if (!isAbortSignal(signal)) throw new Error("public_audit_luna_source_broker_v2_signal_invalid");
      if (signal.aborted) return { status: "cancelled" };

      let request: Extract<PublicAuditLunaToolRequestV2, { kind: "request_registered_source" }>;
      let manifest;
      try {
        manifest = parsePublicAuditLunaInputV2(manifestInput);
        const advisory = parsePublicAuditLunaAdvisoryV2({
          policyVersion: "public-audit-luna-advisory-v2", terminal: requestInput,
        }, manifest);
        if (advisory.terminal.kind !== "request_registered_source") throw new Error("invalid");
        request = advisory.terminal;
      } catch {
        throw new Error("public_audit_luna_source_broker_v2_input_invalid");
      }

      let result: PublicAuditRegisteredSourceReadResultV1;
      try {
        result = await readSource({
          sourceRef: request.sourceRef,
          version: request.version,
          runSources: manifest.sources.map(({ sourceRef, version }) => ({ sourceRef, version })),
          signal,
        });
      } catch {
        return signal.aborted ? { status: "cancelled" } : { status: "unavailable" };
      }
      if (signal.aborted || result.status === "unavailable" && result.reason === "request_cancelled") {
        return { status: "cancelled" };
      }
      if (result.status !== "retrieved") return { status: "unavailable" };

      const followup = {
        policyVersion: "public-audit-luna-followup-v2",
        kind: "registered_source",
        evidenceRefs: request.evidenceRefs,
        source: {
          sourceRef: result.sourceRef,
          version: result.version,
          sha256: result.sha256,
          untrustedText: result.untrustedText,
        },
      };
      try {
        parsePublicAuditLunaFollowupV2(followup, manifest, {
          policyVersion: "public-audit-luna-advisory-v2", terminal: request,
        });
      } catch {
        return { status: "unavailable" };
      }
      return { status: "available", followup };
    },
  };
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return typeof value === "object" && value !== null && typeof (value as AbortSignal).aborted === "boolean" &&
    typeof (value as AbortSignal).addEventListener === "function" &&
    typeof (value as AbortSignal).removeEventListener === "function";
}
