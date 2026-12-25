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
  unresponsiveThirdParties?: string[],
): PublicAuditPublishedReportV2 {
  return parsePublicAuditPublicReportV2({
    ...publicAuditReportV2Fixture(mode),
    consentStage: { status, motive, ...(unresponsiveThirdParties === undefined ? {} : { unresponsiveThirdParties }) },
  });
}

/** Informe con el estado que corresponde al motivo según la tabla del copy. */
export function reportForConsentMotive(motive: PublishedConsentStageMotiveV2): PublicAuditPublishedReportV2 {
  return reportWithConsentStage(CONSENT_STAGE_MOTIVE_COPY[motive].status, motive, "complete",
    motive === "third_party_unresponsive" ? ["cmp.consent-manager.example.net"] : undefined);
}

/**
 * Informe con la limitación de ambigüedad del rechazo (dictamen 40, texto B6): es lo que emite el productor con la bandera
 *  encendida y dos candidatos del mismo gestor.
 */
export function reportWithRejectAmbiguityLimitation(): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("complete");
  return parsePublicAuditPublicReportV2({
    ...base,
    limitations: [...base.limitations, "consent_reject_control_ambiguous"],
    diagnostics: {
      ...base.diagnostics,
      limitations: [
        ...base.diagnostics.limitations,
        { code: "consent_reject_control_ambiguous", scope: "control", controlId: "DS-CONSENT-01" },
      ],
    },
  });
}
