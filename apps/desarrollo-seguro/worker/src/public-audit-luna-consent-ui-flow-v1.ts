import type {
  PublicAuditLunaResponseV1,
  PublicAuditSourceRegistryV1,
} from "@desarrolloseguro/core";
import { PublicAuditLunaResponsesErrorV1 } from "./public-audit-luna-responses-error-v1.js";
import type { PublicAuditLunaConsentUiInspectionResultV1 } from "./public-audit-luna-consent-ui-inspection-v1.js";

export type PublicAuditLunaConsentUiFlowDependenciesV1 = {
  analyze: (
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    options: { signal: AbortSignal },
  ) => Promise<PublicAuditLunaResponseV1>;
  inspectConsentUi: {
    execute: (
      responseInput: unknown,
      runInput: unknown,
      registry: PublicAuditSourceRegistryV1,
      signal: AbortSignal,
    ) => Promise<PublicAuditLunaConsentUiInspectionResultV1>;
  };
};

/** Pairs the one initial audit response with its optional, read-only visual inspection. */
export function createPublicAuditLunaConsentUiFlowV1(
  dependencies: PublicAuditLunaConsentUiFlowDependenciesV1,
): {
  execute(
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    signal: AbortSignal,
  ): Promise<{ response: PublicAuditLunaResponseV1; consentUi: PublicAuditLunaConsentUiInspectionResultV1 }>;
} {
  return {
    async execute(runInput, registry, signal) {
      if (signal.aborted) throw new PublicAuditLunaResponsesErrorV1("cancelled");
      const response = await dependencies.analyze(runInput, registry, { signal });
      const consentUi = await dependencies.inspectConsentUi.execute(response, runInput, registry, signal);
      return { response, consentUi };
    },
  };
}
