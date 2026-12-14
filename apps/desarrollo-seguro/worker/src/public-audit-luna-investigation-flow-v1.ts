import type { PublicAuditLunaResponseV1, PublicAuditSourceRegistryV1 } from "@desarrolloseguro/core";
import { PublicAuditLunaResponsesErrorV1 } from "./public-audit-luna-responses-error-v1.js";
import type { PublicAuditLunaRecheckResultV1 } from "./public-audit-luna-recheck-tool-v1.js";
import type { PublicAuditLunaSourceToolBrokerResultV1 } from "./public-audit-luna-source-tool-v1.js";
import type { PublicAuditLunaConsentUiInspectionResultV1 } from "./public-audit-luna-consent-ui-inspection-v1.js";

export type PublicAuditLunaInvestigationFlowDependenciesV1 = {
  analyze: (
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    options: { signal: AbortSignal; retrievedSource?: unknown; recheck?: unknown },
  ) => Promise<PublicAuditLunaResponseV1>;
  sourceTool: {
    execute: (response: unknown, run: unknown, registry: PublicAuditSourceRegistryV1, signal: AbortSignal) => Promise<PublicAuditLunaSourceToolBrokerResultV1>;
  };
  recheckTool: {
    execute: (response: unknown, run: unknown, registry: PublicAuditSourceRegistryV1, signal: AbortSignal) => Promise<PublicAuditLunaRecheckResultV1>;
  };
  inspectConsentUi: {
    execute: (response: unknown, run: unknown, registry: PublicAuditSourceRegistryV1, signal: AbortSignal) => Promise<PublicAuditLunaConsentUiInspectionResultV1>;
  };
};

export type PublicAuditLunaInvestigationFlowResultV1 = {
  action: "no_request" | "source" | "recheck" | "consent_ui" | "cancelled";
  initialResponse: PublicAuditLunaResponseV1 | null;
  finalResponse: PublicAuditLunaResponseV1 | null;
  toolRequestPending: boolean;
  sourceStatus: PublicAuditLunaSourceToolBrokerResultV1["status"] | null;
  sourceReason: Extract<PublicAuditLunaSourceToolBrokerResultV1, { status: "source_unavailable" }>["reason"] | null;
  recheckResult: PublicAuditLunaRecheckResultV1 | null;
  consentUiResult: PublicAuditLunaConsentUiInspectionResultV1 | null;
};

/** Dispatches one initial model request to exactly one existing restricted broker. */
export function createPublicAuditLunaInvestigationFlowV1(
  dependencies: PublicAuditLunaInvestigationFlowDependenciesV1,
): {
  execute(runInput: unknown, registry: PublicAuditSourceRegistryV1, signal: AbortSignal): Promise<PublicAuditLunaInvestigationFlowResultV1>;
} {
  return {
    async execute(runInput, registry, signal) {
      if (signal.aborted) throw new PublicAuditLunaResponsesErrorV1("cancelled");
      const initialResponse = await dependencies.analyze(runInput, registry, { signal });
      if (signal.aborted) return empty("cancelled", initialResponse);
      const request = initialResponse.toolRequest;
      if (request === null) return empty("no_request", initialResponse);

      switch (request.kind) {
        case "retrieve_registered_source": {
          const result = await dependencies.sourceTool.execute(initialResponse, runInput, registry, signal);
          if (signal.aborted || result.status === "cancelled") return { ...empty("cancelled", initialResponse), sourceStatus: "cancelled" };
          if (result.status !== "source_retrieved") {
            return {
              ...empty("source", initialResponse), sourceStatus: result.status,
              sourceReason: result.status === "source_unavailable" ? result.reason : null,
            };
          }
          if (signal.aborted) return { ...empty("cancelled", initialResponse), sourceStatus: "cancelled" };
          const finalResponse = await dependencies.analyze(runInput, registry, { signal, retrievedSource: result.source });
          return { ...empty("source", initialResponse), finalResponse, toolRequestPending: finalResponse.toolRequest !== null, sourceStatus: "source_retrieved" };
        }
        case "recheck_control": {
          const result = await dependencies.recheckTool.execute(initialResponse, runInput, registry, signal);
          if (signal.aborted || result.status === "cancelled") return { ...empty("cancelled", initialResponse), recheckResult: result };
          if (result.status !== "rechecked") return { ...empty("recheck", initialResponse), recheckResult: result };
          if (signal.aborted) return { ...empty("cancelled", initialResponse), recheckResult: result };
          const finalResponse = await dependencies.analyze(runInput, registry, { signal, recheck: result });
          return { ...empty("recheck", initialResponse), finalResponse, toolRequestPending: finalResponse.toolRequest !== null, recheckResult: result };
        }
        case "inspect_consent_ui": {
          const consentUiResult = await dependencies.inspectConsentUi.execute(initialResponse, runInput, registry, signal);
          return {
            ...empty(signal.aborted || consentUiResult.status === "cancelled" ? "cancelled" : "consent_ui", initialResponse),
            consentUiResult,
          };
        }
      }
    },
  };
}

function empty(
  action: PublicAuditLunaInvestigationFlowResultV1["action"],
  initialResponse: PublicAuditLunaResponseV1 | null,
): PublicAuditLunaInvestigationFlowResultV1 {
  return {
    action, initialResponse, finalResponse: null, toolRequestPending: false, sourceStatus: null, sourceReason: null,
    recheckResult: null, consentUiResult: null,
  };
}
