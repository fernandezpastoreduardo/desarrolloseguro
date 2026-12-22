import { parsePublicAuditPublicReportV2, type PublicAuditPublishedReportV2 } from "@desarrolloseguro/core";
import { publicAuditReportV2Fixture, type PublicAuditReportV2FixtureMode } from "../public-audit-report-test-fixture.js";

type ScoreV3 = NonNullable<PublicAuditPublishedReportV2["scoreV3"]>;

/** Informe V2 de fixture con `scoreV3` (validado por el parser real); la nota V2 queda distinta para detectar mezclas. */
export function reportWithScoreV3(
  scoreV3: Partial<ScoreV3> & Pick<ScoreV3, "score">,
  mode: PublicAuditReportV2FixtureMode = "complete",
): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture(mode);
  const provisional = scoreV3.provisional ?? false;
  return parsePublicAuditPublicReportV2({
    ...base,
    scoreV3: {
      unavailableReason: scoreV3.score === null ? "no_evaluable_dimensions" : null,
      appliedCap: null,
      coverage: provisional ? 85 : 100,
      completeness: provisional ? "partial" : "complete",
      provisional,
      resolvedChecks: provisional ? 17 : 20,
      totalChecks: 20,
      // Con tope, debe coincidir con un hallazgo del informe (el parser lo valida).
      appliedCapFindingRef: scoreV3.appliedCap === undefined || scoreV3.appliedCap === null ? null : base.findings[0]?.findingId ?? null,
      ...scoreV3,
    },
  });
}
