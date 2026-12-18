import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import { measuredIdentifierTransmissionsInPhaseV1 } from "./public-audit-identifier-before-choice-rows-v1.js";
import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import type { PublicAuditPublishedLegalConsequenceV1 } from "./public-audit-published-report-legal-v1.js";
import {
  buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1,
} from "./public-audit-tracker-identifier-before-choice-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
} from "./public-audit-tracker-storage-legal-basis-v1.js";

/**
 * Regla `tracker_identifier_accredited_after_reject_v1`: una transmisión de un valor del navegador a un proveedor del
 * catálogo no exento, medida TRAS RECHAZAR (fase `rejected`, checkpoint `after_action`), cuya prueba incluye «almacenado»
 * (`stored` o `both`), produce un hallazgo legal ACREDITADO por proveedor. Es la variante tras rechazar de
 * `tracker_identifier_before_choice_v1`: mismo precepto (LSSI 22.2), misma tipificación, cuantía, competencia y vía; solo
 * cambian la fase y la conducta. La prueba «repetido» tras rechazar no existe (límite documentado: el estado de rechazo no
 * se reproduce en un contexto limpio), así que aquí solo hay acreditado por «almacenado».
 *
 * No modifica las reglas antes de elegir ni la regla por URL tras rechazar (`tracker_identifier_after_reject_v1`, candidata).
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md («Variante tras rechazar»).
 */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_RULE_V1 = "tracker_identifier_accredited_after_reject_v1" as const;
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_FINDING_CODE_V1 = "tracking_identifier_after_reject" as const;
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_CONDUCT_CODE_V1 = "tracker_identifier_after_reject" as const;
/** Pruebas que acreditan el hallazgo tras rechazar: solo «almacenado» (sola o con la misma huella en «repetido»). */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_PROOFS_V1 = ["stored", "both"] as const;

export type PublicAuditTrackerIdentifierAccreditedAfterRejectGroupV1 = {
  providerId: string;
  proof: "stored" | "both";
  /** Fila `identifier_transmission` del proveedor y fila `identifier_measurement` medida de la fase `rejected`. */
  evidenceRefs: string[];
};

/** Agrupa, en el orden publicado, las transmisiones tras rechazar de proveedores no exentos con prueba «almacenado». */
export function collectPublicAuditTrackerIdentifierAccreditedAfterRejectGroupsV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
): PublicAuditTrackerIdentifierAccreditedAfterRejectGroupV1[] {
  const measured = measuredIdentifierTransmissionsInPhaseV1(evidence, "rejected");
  if (measured === null) return [];
  return measured.transmissions
    .filter((row) => (PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_PROOFS_V1 as readonly string[]).includes(row.proof))
    .map((row) => ({
      providerId: row.providerId,
      proof: row.proof as "stored" | "both",
      evidenceRefs: [row.evidenceRef, measured.measurementRef],
    }));
}

/** Hallazgo legal acreditado tras rechazar: fase `rejected`, fuente LSSI 22.2 y certeza confirmada. */
export function buildPublicAuditTrackerIdentifierAccreditedAfterRejectFindingV1(
  findingId: string,
  evidenceRefs: readonly string[],
): PublicAuditFindingV1 {
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_FINDING_CODE_V1,
    classification: "legal",
    phase: "rejected",
    status: "accredited",
    severity: "grave",
    certainty: "confirmed",
    evidenceRefs: [...evidenceRefs],
    sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
    legalBasisRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
  };
}

/**
 * Consecuencia legal publicada: la de la regla antes de elegir (mismo precepto, tipificación, cuantía máxima, competencia
 * y vía) con la conducta tras rechazar.
 */
export function buildPublicAuditTrackerIdentifierAccreditedAfterRejectLegalConsequenceV1(
  findingId: string,
): PublicAuditPublishedLegalConsequenceV1 {
  return {
    ...buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1(findingId),
    conductCode: PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_CONDUCT_CODE_V1,
  };
}

/** Un hallazgo acreditado por proveedor que cualifica; `findingIdFor` aporta cada identificador. */
export function evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectFindingsV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
  findingIdFor: (group: PublicAuditTrackerIdentifierAccreditedAfterRejectGroupV1) => string,
): PublicAuditFindingV1[] {
  return collectPublicAuditTrackerIdentifierAccreditedAfterRejectGroupsV1(evidence).map((group) =>
    buildPublicAuditTrackerIdentifierAccreditedAfterRejectFindingV1(findingIdFor(group), group.evidenceRefs));
}
