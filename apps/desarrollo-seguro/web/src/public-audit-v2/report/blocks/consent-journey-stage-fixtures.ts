import {
  parsePublicAuditPublicReportV2,
  type PublicAuditPublishedReportV2,
} from "@desarrolloseguro/core";
import type {
  PublishedConsentStageMotiveV2,
  PublishedConsentStageStatusV2,
} from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { CONSENT_STAGE_MOTIVE_COPY } from "../../copy/consent-stage-copy.js";
import { publicAuditReportV2Fixture, type PublicAuditReportV2FixtureMode } from "../public-audit-report-test-fixture.js";

/** Informe V2 de fixture con `consentStage` (validado por el parser real). */
export function reportWithConsentStage(
  status: PublishedConsentStageStatusV2,
  motive: PublishedConsentStageMotiveV2,
  mode: PublicAuditReportV2FixtureMode = "complete",
): PublicAuditPublishedReportV2 {
  return parsePublicAuditPublicReportV2({ ...publicAuditReportV2Fixture(mode), consentStage: { status, motive } });
}

/** Informe con el estado que corresponde al motivo según la tabla del copy. */
export function reportForConsentMotive(motive: PublishedConsentStageMotiveV2): PublicAuditPublishedReportV2 {
  return reportWithConsentStage(CONSENT_STAGE_MOTIVE_COPY[motive].status, motive);
}
