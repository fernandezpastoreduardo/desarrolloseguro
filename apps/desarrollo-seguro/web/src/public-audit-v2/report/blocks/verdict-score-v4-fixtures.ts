import { parsePublicAuditPublicReportV2, type PublicAuditPublishedReportV2 } from "@desarrolloseguro/core";
import { publicAuditReportV2Fixture, type PublicAuditReportV2FixtureMode } from "../public-audit-report-test-fixture.js";

type ScoreV4 = NonNullable<PublicAuditPublishedReportV2["scoreV4"]>;

const DIMENSIONS_V4 = {
  privacy: { status: "scored", score: 50 },
  legal: { status: "scored", score: 100 },
  performance: { status: "scored", score: 90 },
  security: { status: "scored", score: 80 },
} as const;

/** Informe V2 de fixture con el bloque `scoreV4` (DIC40D), validado por el parser real. Sin bloque, el informe no cambia. */
export function reportWithScoreV4(
  scoreV4: Partial<ScoreV4> & Pick<ScoreV4, "score">,
  mode: PublicAuditReportV2FixtureMode = "complete",
): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture(mode);
  return parsePublicAuditPublicReportV2({
    ...base,
    scoreV4: {
      rubricVersion: "public-audit-rubric-v4",
      unavailableReason: null,
      appliedCap: null,
      coverage: 100,
      provisional: false,
      resolvedChecks: 4,
      totalChecks: 4,
      appliedCapFindingRef: null,
      dimensions: DIMENSIONS_V4,
      ...scoreV4,
    },
  });
}
