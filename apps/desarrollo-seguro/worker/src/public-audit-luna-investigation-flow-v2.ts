import type { PublicAuditLunaAdvisoryV2, PublicAuditLunaInputV2, PublicAuditLunaToolRequestV2 } from "@desarrolloseguro/core";

export type PublicAuditLunaFollowupBrokerResultV2 =
  | { status: "available"; followup: unknown }
  | { status: "unavailable" }
  | { status: "cancelled" };

export type PublicAuditLunaInvestigationFlowDependenciesV2 = {
  analyze(manifest: PublicAuditLunaInputV2, options: {
    signal: AbortSignal;
    request?: PublicAuditLunaAdvisoryV2;
    followup?: unknown;
  }): Promise<PublicAuditLunaAdvisoryV2>;
  sourceBroker: {
    execute(request: Extract<PublicAuditLunaToolRequestV2, { kind: "request_registered_source" }>,
      manifest: PublicAuditLunaInputV2, signal: AbortSignal): Promise<PublicAuditLunaFollowupBrokerResultV2>;
  };
  recheckBroker: {
    execute(request: Extract<PublicAuditLunaToolRequestV2, { kind: "request_recheck" }>,
      manifest: PublicAuditLunaInputV2, signal: AbortSignal): Promise<PublicAuditLunaFollowupBrokerResultV2>;
  };
};

export type PublicAuditLunaInvestigationFlowResultV2 = {
  action: "no_request" | "registered_source" | "recheck" | "cancelled";
  initialAdvisory: PublicAuditLunaAdvisoryV2 | null;
  finalAdvisory: PublicAuditLunaAdvisoryV2 | null;
  followupStatus: "not_requested" | "available" | "unavailable" | "cancelled";
  requestPending: boolean;
};

/** Executes one initial advisory and at most one registered-source or recheck follow-up. */
export function createPublicAuditLunaInvestigationFlowV2(dependencies: PublicAuditLunaInvestigationFlowDependenciesV2): {
  execute(manifest: PublicAuditLunaInputV2, signal: AbortSignal): Promise<PublicAuditLunaInvestigationFlowResultV2>;
} {
  return {
    async execute(manifest, signal) {
      if (signal.aborted) return empty("cancelled", null, "cancelled");
      const initialAdvisory = await dependencies.analyze(manifest, { signal });
      if (signal.aborted) return empty("cancelled", initialAdvisory, "cancelled");
      const terminal = initialAdvisory.terminal;
      if (terminal.kind === "candidate_report") return empty("no_request", initialAdvisory, "not_requested");

      const result = terminal.kind === "request_registered_source"
        ? await dependencies.sourceBroker.execute(terminal, manifest, signal)
        : await dependencies.recheckBroker.execute(terminal, manifest, signal);
      if (signal.aborted || result.status === "cancelled") return empty("cancelled", initialAdvisory, "cancelled");
      if (result.status === "unavailable") {
        return { ...empty(terminal.kind === "request_registered_source" ? "registered_source" : "recheck",
          initialAdvisory, "unavailable"), requestPending: true };
      }
      if (signal.aborted) return empty("cancelled", initialAdvisory, "cancelled");
      const finalAdvisory = await dependencies.analyze(manifest, { signal, request: initialAdvisory, followup: result.followup });
      if (signal.aborted) return empty("cancelled", initialAdvisory, "cancelled");
      return {
        action: terminal.kind === "request_registered_source" ? "registered_source" : "recheck",
        initialAdvisory,
        finalAdvisory,
        followupStatus: "available",
        requestPending: finalAdvisory.terminal.kind !== "candidate_report",
      };
    },
  };
}

function empty(
  action: PublicAuditLunaInvestigationFlowResultV2["action"],
  initialAdvisory: PublicAuditLunaAdvisoryV2 | null,
  followupStatus: PublicAuditLunaInvestigationFlowResultV2["followupStatus"],
): PublicAuditLunaInvestigationFlowResultV2 {
  return { action, initialAdvisory, finalAdvisory: null, followupStatus, requestPending: false };
}
