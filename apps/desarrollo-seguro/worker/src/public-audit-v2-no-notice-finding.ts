import {
  collectPublicAuditTrackerStorageProvidersV1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
  type PublicAuditFactGroupV2,
  type PublicAuditFindingV1,
  type PublicAuditPublishedLegalConsequenceV1,
  type PublicAuditRunV2,
  type PublicAuditSourceV1,
} from "@desarrolloseguro/core";
import type { PublicAuditV2AbsenceCombinationV2 } from "./public-audit-v2-absence-combiner.js";
import type { PublicAuditV2ScoreCapV2 } from "./public-audit-v2-absence-score-caps.js";
import { PUBLIC_AUDIT_V2_NO_NOTICE_COPY, type PublicAuditV2NoNoticeCopy } from "./public-audit-v2-no-notice-copy.js";
import { buildPublicAuditV2NoNoticeLegalConsequence, publicAuditV2NoNoticeLegalSource } from "./public-audit-v2-no-notice-legal.js";

/**
 * Hallazgo `no_notice_unexempt_cookies_before_choice` (spec `public-audit-v2-no-notice-cookies.md`, sección 4 R1 a R7
 * y sección 5; patrón de la regla A en `public-audit-before-choice-legal-findings-v2.ts`).
 *
 * Función pura: parte del resultado del combinador (`accredited_absence`) y de la medición del run. No llama a Luna,
 * no captura, no toca la puntuación global ni el informe publicado (T5 y T6). Sus salidas son los datos que T5 y T6
 * consumirán; hasta entonces ningún flujo las lee.
 *
 * Decisiones propias de esta implementación (no jurídicas):
 * - Un único hallazgo por run: agrupa todas las filas medidas de cookies o claves no exentas antes de elegir. Así no se
 *   duplica la cuantía ni la penalización por la misma instalación (R7).
 * - Las filas que cuentan son las de la regla A (`collectPublicAuditTrackerStorageProvidersV1`), que coinciden con el
 *   criterio E4 de la spec (seguimiento, analítica o publicidad reconocidos por el catálogo; sin GTM ni matomo-cloud).
 */

export const PUBLIC_AUDIT_V2_NO_NOTICE_FINDING_CODE = "no_notice_unexempt_cookies_before_choice" as const;
export const PUBLIC_AUDIT_V2_NO_NOTICE_RULE_REF = "no_notice_unexempt_cookies_before_choice_v1" as const;
export const PUBLIC_AUDIT_V2_NO_NOTICE_SEVERITY = "grave" as const;
/** Familia de sanción común (art. 22.2 LSSI) con la regla A: se agrupa, no se suma. */
export const PUBLIC_AUDIT_V2_NO_NOTICE_SANCTION_FAMILY_REF = "lssi-art-22-2" as const;

export type PublicAuditV2NoNoticeFindingInputV2 = {
  /** Resultado de `combinePublicAuditV2Absence`. Solo `accredited_absence` produce hallazgo. */
  combination: PublicAuditV2AbsenceCombinationV2;
  /** Medición del run: fuente de las evidencias y del recuento de instalación. */
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">;
};

export type PublicAuditV2NoNoticeFindingOutputV2 = {
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV2[];
  legalConsequences: PublicAuditPublishedLegalConsequenceV1[];
  sources: PublicAuditSourceV1[];
  /** Textos literales del dictamen para el hallazgo; `null` si no hay hallazgo. */
  copy: PublicAuditV2NoNoticeCopy | null;
  /** Familia de sanción para la agrupación con la regla A (T6); `null` si no hay hallazgo. */
  sanctionFamilyRef: typeof PUBLIC_AUDIT_V2_NO_NOTICE_SANCTION_FAMILY_REF | null;
  /** Topes del combinador (39 de esta regla y, si aplica, 50 de la regla A). Su mínimo se aplica con `applyPublicAuditV2ScoreCaps`. */
  scoreCaps: readonly PublicAuditV2ScoreCapV2[];
};

export type PublicAuditV2NoNoticeFindingErrorCode = "no_notice_installation_not_measured";

export class PublicAuditV2NoNoticeFindingError extends Error {
  readonly code: PublicAuditV2NoNoticeFindingErrorCode;

  constructor(code: PublicAuditV2NoNoticeFindingErrorCode) {
    super(code);
    this.name = "PublicAuditV2NoNoticeFindingError";
    this.code = code;
  }
}

export function evaluatePublicAuditV2NoNoticeFindingsV2(
  input: PublicAuditV2NoNoticeFindingInputV2,
  createId: () => string,
): PublicAuditV2NoNoticeFindingOutputV2 {
  const { combination, run } = input;
  if (combination.status !== "accredited_absence") {
    return {
      findings: [], factGroups: [], legalConsequences: [], sources: [], copy: null, sanctionFamilyRef: null,
      scoreCaps: combination.caps,
    };
  }

  // El combinador ya exige E4 con recuento auditado; aquí se recalcula desde la medición y no se acepta un hallazgo sin filas.
  const evidenceRefs = installationEvidenceRefsV2(run);
  const findingId = createId();
  const source = publicAuditV2NoNoticeLegalSource();

  return {
    findings: [{
      findingId,
      findingCode: PUBLIC_AUDIT_V2_NO_NOTICE_FINDING_CODE,
      classification: "legal",
      phase: "before_consent",
      status: "accredited",
      severity: PUBLIC_AUDIT_V2_NO_NOTICE_SEVERITY,
      certainty: "confirmed",
      evidenceRefs: [...evidenceRefs],
      sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
      legalBasisRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
    }],
    factGroups: [{
      factGroupRef: `no-notice-unexempt-cookies-${findingId}`,
      causalRuleRef: PUBLIC_AUDIT_V2_NO_NOTICE_RULE_REF,
      findingIds: [findingId],
      evidenceRefs: [...evidenceRefs],
    }],
    legalConsequences: [buildPublicAuditV2NoNoticeLegalConsequence(findingId)],
    sources: [source],
    copy: {
      title: PUBLIC_AUDIT_V2_NO_NOTICE_COPY.title,
      legalDescription: [...PUBLIC_AUDIT_V2_NO_NOTICE_COPY.legalDescription],
      specificDisclaimer: [...PUBLIC_AUDIT_V2_NO_NOTICE_COPY.specificDisclaimer],
    },
    sanctionFamilyRef: PUBLIC_AUDIT_V2_NO_NOTICE_SANCTION_FAMILY_REF,
    scoreCaps: combination.caps,
  };
}

/** Filas de cookies o claves no exentas antes de elegir (criterio E4), sin repetir ninguna. Lanza si no hay ninguna. */
function installationEvidenceRefsV2(run: Pick<PublicAuditRunV2, "deterministicMeasurements">): string[] {
  const refs = [...new Set(collectPublicAuditTrackerStorageProvidersV1(run).flatMap(({ evidenceRefs }) => evidenceRefs))];
  if (refs.length === 0) throw new PublicAuditV2NoNoticeFindingError("no_notice_installation_not_measured");
  return refs;
}
