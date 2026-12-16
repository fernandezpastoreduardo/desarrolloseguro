import { PUBLIC_AUDIT_SOURCES_V2 } from "./public-audit-source-catalog-v2.js";
import type { PublicAuditPublishedLegalConsequenceV1 } from "./public-audit-published-report-legal-v1.js";

/**
 * Base legal del hallazgo `tracking_storage_before_choice`. Cada dato procede de
 * agentic-guidelines/desarrollo-seguro/legal-cookie-audit.md (tabla de la matriz: LSSI art. 22.2; tipificación leve
 * art. 38.4.g; multa legal máxima de 30.000 € según art. 39; competencia de la AEPD según art. 43.1) y del catálogo
 * de fuentes public-audit-source-catalog-v2.ts (`es-lssi`). No se usa ningún rango genérico ni cifra de otra norma.
 */
export const PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 = "es-lssi" as const;
export const PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1 = "es-lssi-v1" as const;
export const PUBLIC_AUDIT_TRACKER_STORAGE_CONDUCT_CODE_V1 = "tracker_storage_without_consent" as const;
export const PUBLIC_AUDIT_TRACKER_STORAGE_MAXIMUM_FINE_EUR_V1 = 30_000 as const;

/**
 * Builds the published legal consequence of one accredited `tracking_storage_before_choice` finding. The provision
 * is article 38.4.g (the tipified infringement of the art. 22.2 duty); art. 39 sets the maximum amount and art. 43.1
 * names the AEPD as competent authority. Presentation keeps the sanction as a legal maximum, never as an imposed fine.
 */
export function buildPublicAuditTrackerStorageLegalConsequenceV1(findingId: string): PublicAuditPublishedLegalConsequenceV1 {
  const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef, version }) =>
    sourceRef === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 && version === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1);
  if (!source) throw new Error("public_audit_tracker_storage_legal_source_missing");
  return {
    findingId,
    conductCode: PUBLIC_AUDIT_TRACKER_STORAGE_CONDUCT_CODE_V1,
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
