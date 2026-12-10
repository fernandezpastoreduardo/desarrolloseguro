import {
  runPublicAuditCaptureBridgeAnalysisV1,
  type PublicAuditCaptureBridgeAnalysisOptionsV1,
  type PublicAuditCaptureBridgeAnalysisResultV1,
} from "./public-audit-capture-bridge-analysis-v1.js";
import {
  createPublicAuditCaptureBridgeLunaConsentDecisionV1,
  type PublicAuditCaptureBridgeLunaConsentDecisionDependenciesV1,
} from "./public-audit-capture-bridge-luna-consent-decision-v1.js";

export type PublicAuditCaptureBridgeLunaAnalysisRunnerOptionsV1 = Omit<
  PublicAuditCaptureBridgeAnalysisOptionsV1,
  "onSnapshot"
>;

/** Composes validated Luna consent decisions with the deterministic two-branch bridge runner. */
export function createPublicAuditCaptureBridgeLunaAnalysisRunnerV1(
  dependencies: PublicAuditCaptureBridgeLunaConsentDecisionDependenciesV1,
): {
  run(options: PublicAuditCaptureBridgeLunaAnalysisRunnerOptionsV1): Promise<PublicAuditCaptureBridgeAnalysisResultV1>;
} {
  const consentDecision = createPublicAuditCaptureBridgeLunaConsentDecisionV1(dependencies);
  return {
    run: (options) => runPublicAuditCaptureBridgeAnalysisV1({
      ...options,
      onSnapshot: async (scenario, snapshot, png, signal) => {
        const result = await consentDecision.decide(scenario, snapshot, png, signal);
        return isRecord(result) && result.kind === "decision" && isRecord(result.command)
          ? result.command
          : result;
      },
    }),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
