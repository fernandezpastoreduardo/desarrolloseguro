/**
 * Medición por regla de los controles P1–P4 y L1–L3 para la nota V3 con Seguridad (SEC4W-5, dictamen 37, punto 1).
 *
 * Un control cuenta como evaluado si su regla se midió, tenga o no hallazgo. Criterio de medición (no de hallazgo):
 * - P1 y P3: la medición sin cookies de su fase (`identifier_measurement`, antes de elegir o tras rechazar) existe;
 * - P2, P4 y L2: la fase tras rechazar se observó con la carga completa;
 * - L1: la fase antes de elegir se observó con la carga completa;
 * - L3: la señal de cookies no exentas antes de elegir está determinada (no es `null`).
 * Una fase con carga incompleta no cuenta como medida. Sin medición, el control no cuenta y la nota queda provisional.
 */
import {
  measuredIdentifierTransmissionsInPhaseV1,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditPublishedEvidenceV1,
} from "@desarrolloseguro/core";
import type { PrivacyLegalControlIdV3 } from "@desarrolloseguro/core/public-audit-privacy-legal-controls-v3";

export type PrivacyLegalControlMeasurementV3 = Readonly<Record<PrivacyLegalControlIdV3, boolean>>;

export type PrivacyLegalControlMeasurementInputV3 = {
  readonly evidence: readonly PublicAuditPublishedEvidenceV1[];
  readonly facts: PublicAuditCaptureDeterministicFactsV2;
  /** Señal interna de cookies no exentas antes de elegir (`null`: no determinada). */
  readonly nonExemptCookiesBeforeChoice: boolean | null;
};

export function measurePrivacyLegalControlsV3(input: PrivacyLegalControlMeasurementInputV3): PrivacyLegalControlMeasurementV3 {
  const identifierBeforeChoice = measuredIdentifierTransmissionsInPhaseV1(input.evidence, "before_consent") !== null;
  const identifierAfterReject = measuredIdentifierTransmissionsInPhaseV1(input.evidence, "rejected") !== null;
  const beforeChoice = phaseMeasured(input.facts, "before_consent");
  const afterReject = phaseMeasured(input.facts, "rejected");
  return {
    P1: identifierBeforeChoice,
    P2: afterReject,
    P3: identifierAfterReject,
    P4: afterReject,
    L1: beforeChoice,
    L2: afterReject,
    L3: input.nonExemptCookiesBeforeChoice !== null,
  };
}

/** La fase se midió si aparece en alguna rama con la carga completa (ausente = completa, como en el contrato). */
function phaseMeasured(facts: PublicAuditCaptureDeterministicFactsV2, phase: "before_consent" | "rejected"): boolean {
  return facts.branches.some((branch) =>
    branch.phases.some((entry) => entry.phase === phase && entry.browserLoadComplete !== false));
}
