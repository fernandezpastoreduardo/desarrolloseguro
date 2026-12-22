/**
 * Catálogo cerrado y versionado de comprobaciones de la nota V3 (T6-0a de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md; dictamen 16, D1).
 *
 * M de «N de M comprobaciones resueltas» es el tamaño de este catálogo. Lo forman las tres dimensiones de la nota y las
 * dos etapas de sección 5. Las funciones «Próximamente» o «Previsto» no están en el catálogo y no cuentan.
 * Cambiar la unidad de cómputo exige una versión nueva de este catálogo.
 */
import { DIMENSION_KEYS } from "./public-audit-rubric-v3-score.js";

export const SCORE_V3_CHECK_CATALOG_VERSION_V1 = "public-audit-score-v3-check-catalog-v1" as const;

export const CONSENT_STAGE_CHECK_REF = "consent_stage" as const;
export const ABSENCE_NOTICE_STAGE_CHECK_REF = "absence_notice_rule" as const;

export type ScoreV3CheckCatalogEntry =
  | { readonly checkRef: (typeof DIMENSION_KEYS)[number]; readonly kind: "dimension" }
  | { readonly checkRef: typeof CONSENT_STAGE_CHECK_REF | typeof ABSENCE_NOTICE_STAGE_CHECK_REF; readonly kind: "stage" };

export const SCORE_V3_CHECK_CATALOG_V1: readonly ScoreV3CheckCatalogEntry[] = [
  ...DIMENSION_KEYS.map((checkRef) => ({ checkRef, kind: "dimension" as const })),
  { checkRef: CONSENT_STAGE_CHECK_REF, kind: "stage" },
  { checkRef: ABSENCE_NOTICE_STAGE_CHECK_REF, kind: "stage" },
];

/** M de la versión 1 del catálogo. */
export const SCORE_V3_CHECK_TOTAL_V1 = SCORE_V3_CHECK_CATALOG_V1.length;
