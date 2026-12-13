import type { PublicAuditCausalValidationV1 } from "@desarrolloseguro/core";
import { createPublicAuditDeterministicAssessmentV2 } from "./public-audit-deterministic-assessment-v2.js";
import { composePublicAuditReportV2 } from "./public-audit-report-composer-v2.js";
import type { PublicAuditRunComposerV2Input } from "./public-audit-run-composer-v2.js";
import { composePublicAuditRunV2 } from "./public-audit-run-composer-v2.js";
import type { PublicAuditProcessorV2Dependencies } from "./public-audit-processor-v2.js";

type ProcessorPorts = Omit<PublicAuditProcessorV2Dependencies, "runComposer" | "assessment" | "reportComposer">;
type RunComposerInput = Parameters<NonNullable<PublicAuditProcessorV2Dependencies["runComposer"]>["execute"]>[0];

export type PublicAuditProcessorCompositionV2Dependencies = ProcessorPorts & {
  causalValidation: PublicAuditCausalValidationV1;
  runInput: { execute(input: RunComposerInput): PublicAuditRunComposerV2Input | Promise<PublicAuditRunComposerV2Input> };
};

/** Wires only the pure Run, deterministic assessment, and Report adapters; all runtime ports remain injected. */
export function createPublicAuditProcessorCompositionV2(
  dependencies: PublicAuditProcessorCompositionV2Dependencies,
): PublicAuditProcessorV2Dependencies {
  const { causalValidation, runInput, ...ports } = dependencies;
  const assessment = createPublicAuditDeterministicAssessmentV2(causalValidation);
  return {
    ...ports,
    runComposer: {
      execute: async (input) => composePublicAuditRunV2(await runInput.execute(input)),
    },
    assessment,
    reportComposer: {
      compose: (input, admissionContext) => composePublicAuditReportV2(input, causalValidation, admissionContext),
    },
  };
}
