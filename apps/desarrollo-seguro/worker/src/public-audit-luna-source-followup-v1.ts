import type {
  PublicAuditLunaResponseV1,
  PublicAuditSourceRegistryV1,
} from "@desarrolloseguro/core";
import { PublicAuditLunaResponsesErrorV1 } from "./public-audit-luna-responses-error-v1.js";
import type { PublicAuditLunaSourceToolBrokerResultV1 } from "./public-audit-luna-source-tool-v1.js";

export type PublicAuditLunaSourceFollowupDependenciesV1 = {
  analyze: (
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    options: { signal: AbortSignal; retrievedSource?: unknown },
  ) => Promise<PublicAuditLunaResponseV1>;
  sourceTool: {
    execute: (
      responseInput: unknown,
      runInput: unknown,
      registry: PublicAuditSourceRegistryV1,
      signal: AbortSignal,
    ) => Promise<PublicAuditLunaSourceToolBrokerResultV1>;
  };
};

export type PublicAuditLunaSourceFollowupResultV1 = {
  initialResponse: PublicAuditLunaResponseV1 | null;
  finalResponse: PublicAuditLunaResponseV1 | null;
  sourceStatus: "no_request" | "source_retrieved" | "source_unavailable" | "unsupported_request" | "cancelled";
  sourceReason: Extract<PublicAuditLunaSourceToolBrokerResultV1, { status: "source_unavailable" }>["reason"] | null;
};

/** Retrieves one requested registered source and asks Luna to reassess once. */
export function createPublicAuditLunaSourceFollowupV1(
  dependencies: PublicAuditLunaSourceFollowupDependenciesV1,
): {
  execute(
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    signal: AbortSignal,
  ): Promise<PublicAuditLunaSourceFollowupResultV1>;
} {
  return {
    async execute(runInput, registry, signal) {
      if (signal.aborted) throw new PublicAuditLunaResponsesErrorV1("cancelled");
      const initialResponse = await dependencies.analyze(runInput, registry, { signal });
      if (signal.aborted) return result(initialResponse, null, "cancelled");

      const sourceResult = await dependencies.sourceTool.execute(initialResponse, runInput, registry, signal);
      if (sourceResult.status !== "source_retrieved") {
        return result(
          initialResponse,
          null,
          sourceResult.status,
          sourceResult.status === "source_unavailable" ? sourceResult.reason : null,
        );
      }
      if (signal.aborted) return result(initialResponse, null, "cancelled");

      const finalResponse = await dependencies.analyze(runInput, registry, {
        signal,
        retrievedSource: sourceResult.source,
      });
      return result(initialResponse, finalResponse, "source_retrieved");
    },
  };
}

function result(
  initialResponse: PublicAuditLunaResponseV1,
  finalResponse: PublicAuditLunaResponseV1 | null,
  sourceStatus: PublicAuditLunaSourceFollowupResultV1["sourceStatus"],
  sourceReason: PublicAuditLunaSourceFollowupResultV1["sourceReason"] = null,
): PublicAuditLunaSourceFollowupResultV1 {
  return { initialResponse, finalResponse, sourceStatus, sourceReason };
}
