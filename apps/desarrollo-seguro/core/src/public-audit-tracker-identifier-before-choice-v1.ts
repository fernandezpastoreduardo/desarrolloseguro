import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import { measuredIdentifierTransmissionsBeforeChoiceV1 } from "./public-audit-identifier-before-choice-rows-v1.js";
import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import type { PublicAuditPublishedLegalConsequenceV1 } from "./public-audit-published-report-legal-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_MAXIMUM_FINE_EUR_V1,
} from "./public-audit-tracker-storage-legal-basis-v1.js";
import { PUBLIC_AUDIT_SOURCES_V2 } from "./public-audit-source-catalog-v2.js";

/**
 * Regla `tracker_identifier_before_choice_v1`: una transmisión de un valor del navegador a un proveedor del catálogo
 * no exento, medida antes de elegir, cuya prueba incluye «almacenado» (`stored` o `both`), produce un hallazgo legal
 * ACREDITADO por proveedor. El valor estaba en el almacenamiento antes de la petición de la recarga (prueba temporal),
 * así que el acceso al equipo terminal queda demostrado. `repeated` solo sigue siendo candidato (regla hermana).
 *
 * Fundamento, consecuencia y sin acumulación iguales que `tracker_storage_before_choice_v1` (LSSI 22.2, 38.4.g, 39.1.c,
 * 43.1). Módulo nuevo: no modifica la regla A. Especificación:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md («Acreditado antes de elegir»).
 */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1 = "tracker_identifier_before_choice_v1" as const;
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_FINDING_CODE_V1 = "tracking_identifier_before_choice" as const;
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_CONDUCT_CODE_V1 = "tracker_identifier_without_consent" as const;
/** Pruebas de la transmisión que acreditan el hallazgo: la de «almacenado» (sola o con la misma huella en «repetido»). */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_PROOFS_V1 = ["stored", "both"] as const;

export type PublicAuditTrackerIdentifierBeforeChoiceGroupV1 = {
  providerId: string;
  proof: "stored" | "both";
  /** Fila `identifier_transmission` del proveedor y fila `identifier_measurement` medida de la misma fase. */
  evidenceRefs: string[];
};

/** Agrupa, en el orden publicado, las transmisiones de proveedores no exentos con prueba «almacenado». */
export function collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
): PublicAuditTrackerIdentifierBeforeChoiceGroupV1[] {
  const measured = measuredIdentifierTransmissionsBeforeChoiceV1(evidence);
  if (measured === null) return [];
  return measured.transmissions
    .filter((row) => (PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_PROOFS_V1 as readonly string[]).includes(row.proof))
    .map((row) => ({
      providerId: row.providerId,
      proof: row.proof as "stored" | "both",
      evidenceRefs: [row.evidenceRef, measured.measurementRef],
    }));
}

/** Builds the accredited legal finding for one provider: LSSI 22.2 as source and legal basis, certainty confirmed. */
export function buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(
  findingId: string,
  evidenceRefs: readonly string[],
): PublicAuditFindingV1 {
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_FINDING_CODE_V1,
    classification: "legal",
    phase: "before_consent",
    status: "accredited",
    severity: "grave",
    certainty: "confirmed",
    evidenceRefs: [...evidenceRefs],
    sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
    legalBasisRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
  };
}

/**
 * Consecuencia legal publicada del hallazgo acreditado. Mismo precepto, tipificación, cuantía máxima, competencia y vía
 * que la regla A; solo cambia la conducta. Lanza si la fuente LSSI no está en el catálogo.
 */
export function buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1(
  findingId: string,
): PublicAuditPublishedLegalConsequenceV1 {
  const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef, version }) =>
    sourceRef === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 && version === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1);
  if (!source) throw new Error("public_audit_tracker_identifier_legal_source_missing");
  return {
    findingId,
    conductCode: PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_CONDUCT_CODE_V1,
    provisions: [{
      lawCode: PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
      version: PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1,
      article: "38.4.g",
      classification: "administrative_offence",
      competentAuthority: { code: "aepd", sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1] },
      actionRouteCode: "ex_officio_or_complaint",
      sanction: {
        currency: "EUR",
        minimumAmount: null,
        maximumAmount: PUBLIC_AUDIT_TRACKER_STORAGE_MAXIMUM_FINE_EUR_V1,
        percentageOfTurnover: null,
        conditionCodes: ["not_specified_in_source"],
      },
      sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
      reviewedAt: source.reviewedAt,
    }],
  };
}

/** One accredited finding per provider that qualifies; `findingIdFor` supplies each identifier. */
export function evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
  findingIdFor: (group: PublicAuditTrackerIdentifierBeforeChoiceGroupV1) => string,
): PublicAuditFindingV1[] {
  return collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1(evidence).map((group) =>
    buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(findingIdFor(group), group.evidenceRefs));
}
