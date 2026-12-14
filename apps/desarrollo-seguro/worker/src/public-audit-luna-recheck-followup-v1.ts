import type { PublicAuditLunaResponseV1, PublicAuditSourceRegistryV1 } from "@desarrolloseguro/core";
import { PublicAuditLunaResponsesErrorV1 } from "./public-audit-luna-responses-error-v1.js";
import type { PublicAuditLunaRecheckResultV1 } from "./public-audit-luna-recheck-tool-v1.js";

export type PublicAuditLunaRecheckFollowupDependenciesV1 = {
  analyze: (
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    options: { signal: AbortSignal; recheck?: unknown },
  ) => Promise<PublicAuditLunaResponseV1>;
  recheckTool: {
    execute: (
      responseInput: unknown,
      runInput: unknown,
      registry: PublicAuditSourceRegistryV1,
      signal: AbortSignal,
    ) => Promise<PublicAuditLunaRecheckResultV1>;
  };
};

export type PublicAuditLunaRecheckFollowupResultV1 = {
  initialResponse: PublicAuditLunaResponseV1 | null;
  finalResponse: PublicAuditLunaResponseV1 | null;
  recheckStatus: "no_request" | "rechecked" | "unavailable" | "unsupported_request" | "cancelled";
  recheckResult: PublicAuditLunaRecheckResultV1 | null;
};

/** Makes at most one fixed recheck and one terminal Luna reassessment. */
export function createPublicAuditLunaRecheckFollowupV1(
  dependencies: PublicAuditLunaRecheckFollowupDependenciesV1,
): {
  execute(
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    signal: AbortSignal,
  ): Promise<PublicAuditLunaRecheckFollowupResultV1>;
} {
  return {
    async execute(runInput, registry, signal) {
      if (signal.aborted) throw new PublicAuditLunaResponsesErrorV1("cancelled");
      const initialResponse = await dependencies.analyze(runInput, registry, { signal });
      if (signal.aborted) return result(initialResponse, null, "cancelled");
      if (initialResponse.toolRequest === null) return result(initialResponse, null, "no_request");
      if (initialResponse.toolRequest.kind !== "recheck_control") {
        return result(initialResponse, null, "unsupported_request");
      }

      const recheckResult = await dependencies.recheckTool.execute(initialResponse, runInput, registry, signal);
      if (signal.aborted || recheckResult.status === "cancelled") {
        return result(initialResponse, null, "cancelled", recheckResult);
      }
      if (recheckResult.status !== "rechecked") {
        return result(initialResponse, null, recheckResult.status, recheckResult);
      }

      const finalResponse = await dependencies.analyze(runInput, registry, { signal, recheck: recheckResult });
      return result(initialResponse, finalResponse, "rechecked", recheckResult);
    },
  };
}

function result(
  initialResponse: PublicAuditLunaResponseV1,
  finalResponse: PublicAuditLunaResponseV1 | null,
  recheckStatus: PublicAuditLunaRecheckFollowupResultV1["recheckStatus"],
  recheckResult: PublicAuditLunaRecheckResultV1 | null = null,
): PublicAuditLunaRecheckFollowupResultV1 {
  return { initialResponse, finalResponse, recheckStatus, recheckResult };
}
