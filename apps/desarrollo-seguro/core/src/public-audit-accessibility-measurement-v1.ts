/**
 * Contrato publicado de las comprobaciones automáticas de accesibilidad (tarea 2 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-accessibility.md). Solo tipos y constantes con códigos cerrados:
 * no contiene textos publicables (los textos aprobados los presenta la tarea 7) ni puntuación (peso cero).
 * La validación vive en `public-audit-accessibility-measurement-parser-v1.ts`.
 */

export const PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_VERSION_V1 = "public-audit-accessibility-measurement-v1" as const;

/** Versión del motor de comprobaciones, registrada en la evidencia interna. */
export const PUBLIC_AUDIT_ACCESSIBILITY_ENGINE_VERSION_V1 = "accessibility-checks-v1" as const;

/** Referencia técnica versionada. Cada criterio se cita como «relacionado», no como evaluado íntegramente. */
export const PUBLIC_AUDIT_ACCESSIBILITY_REFERENCE_VERSION_V1 = "wcag-2.2-a-aa" as const;

export const PUBLIC_AUDIT_ACCESSIBILITY_PROFILES_V1 = ["mobile", "desktop"] as const;
export type PublicAuditAccessibilityProfileV1 = (typeof PUBLIC_AUDIT_ACCESSIBILITY_PROFILES_V1)[number];

/** Lista cerrada de seis comprobaciones (spec «Las seis comprobaciones»). No hay una séptima. */
export const PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 = [
  "language_not_declared",
  "page_title_missing",
  "image_text_alternative_missing",
  "form_field_name_missing",
  "link_or_button_name_missing",
  "viewport_zoom_restricted",
] as const;
export type PublicAuditAccessibilityCheckCodeV1 = (typeof PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1)[number];

/** Estado de una comprobación en una sola carga («Estados», por carga). */
export const PUBLIC_AUDIT_ACCESSIBILITY_LOAD_STATES_V1 = [
  "evaluated_pass",
  "evaluated_issue",
  "not_evaluable",
  "error",
] as const;
export type PublicAuditAccessibilityLoadStateV1 = (typeof PUBLIC_AUDIT_ACCESSIBILITY_LOAD_STATES_V1)[number];

/**
 * Estado interno de una comprobación en un perfil, combinando sus cargas («Estados», publicación interna).
 * `unconfirmed_issue` nunca se publica como incidencia.
 */
export const PUBLIC_AUDIT_ACCESSIBILITY_CONFIRMATION_STATES_V1 = [
  "confirmed_issue",
  "unconfirmed_issue",
  "no_issue",
  "not_evaluated",
] as const;
export type PublicAuditAccessibilityConfirmationStateV1 =
  (typeof PUBLIC_AUDIT_ACCESSIBILITY_CONFIRMATION_STATES_V1)[number];

/** Estado publicado de una comprobación en un perfil. */
export const PUBLIC_AUDIT_ACCESSIBILITY_PUBLISHED_STATES_V1 = [
  "confirmed_issue",
  "no_issue_published",
  "not_evaluated",
] as const;
export type PublicAuditAccessibilityPublishedStateV1 = (typeof PUBLIC_AUDIT_ACCESSIBILITY_PUBLISHED_STATES_V1)[number];

/**
 * Estado de la medición de accesibilidad por perfil. `not_measured_budget` no existe en accesibilidad: sus cargas no
 * pueden fallar por presupuesto (decisión 3 del 2026-12-19).
 */
export const PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_STATUSES_V1 = ["measured", "not_measured_failed"] as const;
export type PublicAuditAccessibilityMeasurementStatusV1 =
  (typeof PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_STATUSES_V1)[number];

/** Variantes de la comprobación de imágenes: nombre accesible completo o solo el atributo `alt`. */
export const PUBLIC_AUDIT_ACCESSIBILITY_IMAGE_VARIANTS_V1 = ["text_alternative", "alt_attribute_only"] as const;
export type PublicAuditAccessibilityImageVariantV1 = (typeof PUBLIC_AUDIT_ACCESSIBILITY_IMAGE_VARIANTS_V1)[number];

/**
 * Códigos cerrados de texto publicado. El contrato no contiene el texto: la presentación (tarea 7) traduce cada código
 * al texto aprobado del dictamen #9. La variante de idioma inválido no está aprobada y no tiene código.
 */
export const PUBLIC_AUDIT_ACCESSIBILITY_TEXT_CODES_V1 = [
  "block_title",
  "method",
  "limitations",
  "legal_scope",
  "revision_rectification",
  "common",
  "page_scope",
  "no_issues",
  "language_not_declared",
  "page_title_missing",
  "image_text_alternative_missing",
  "image_text_alternative_missing_alt_attribute_only",
  "form_field_name_missing",
  "link_or_button_name_missing",
  "viewport_zoom_restricted",
] as const;
export type PublicAuditAccessibilityTextCodeV1 = (typeof PUBLIC_AUDIT_ACCESSIBILITY_TEXT_CODES_V1)[number];

/** Resultado publicado de una comprobación en un perfil. `counts` solo existe en incidencias confirmadas con recuento. */
export type PublicAuditAccessibilityCheckResultV1 = {
  code: PublicAuditAccessibilityCheckCodeV1;
  state: PublicAuditAccessibilityPublishedStateV1;
  variant: PublicAuditAccessibilityImageVariantV1 | null;
  counts: Record<string, number> | null;
  /**
   * Causa concreta de un `not_evaluated`, solo si se observó: un aviso o ventana modal cubría la página y limitó la
   * lectura. Opcional: los informes guardados antes de existir no la llevan y siguen abriéndose.
   */
  cause?: typeof PUBLIC_AUDIT_ACCESSIBILITY_NOT_EVALUATED_CAUSES_V1[number];
};

export const PUBLIC_AUDIT_ACCESSIBILITY_NOT_EVALUATED_CAUSES_V1 = ["notice_covering_page"] as const;

/**
 * Fila `accessibility_measurement` de un perfil dentro del informe V2. Exactamente una por perfil, con las seis
 * comprobaciones. Sin puntuación: la accesibilidad tiene peso cero.
 */
export type PublicAuditAccessibilityMeasurementV1 = {
  measurementVersion: typeof PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_VERSION_V1;
  referenceVersion: typeof PUBLIC_AUDIT_ACCESSIBILITY_REFERENCE_VERSION_V1;
  profile: PublicAuditAccessibilityProfileV1;
  status: PublicAuditAccessibilityMeasurementStatusV1;
  observedAt: string;
  noIssuesPublished: boolean;
  checks: PublicAuditAccessibilityCheckResultV1[];
};
