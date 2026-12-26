import {
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityConfirmationStateV1,
  type PublicAuditAccessibilityLoadStateV1,
  type PublicAuditAccessibilityPublishedStateV1,
} from "./public-audit-accessibility-measurement-v1.js";

/** Criterio WCAG 2.2 citado como «relacionado» por cada comprobación (tabla de la spec, «Las seis comprobaciones»). */
export type PublicAuditAccessibilityCriterionV1 = {
  criterion: string;
  level: "A" | "AA";
};

export const PUBLIC_AUDIT_ACCESSIBILITY_CHECK_REFERENCES_V1: Readonly<
  Record<PublicAuditAccessibilityCheckCodeV1, readonly PublicAuditAccessibilityCriterionV1[]>
> = {
  language_not_declared: [{ criterion: "3.1.1", level: "A" }],
  page_title_missing: [{ criterion: "2.4.2", level: "A" }],
  image_text_alternative_missing: [{ criterion: "1.1.1", level: "A" }],
  form_field_name_missing: [
    { criterion: "1.3.1", level: "A" },
    { criterion: "3.3.2", level: "A" },
    { criterion: "4.1.2", level: "A" },
  ],
  link_or_button_name_missing: [
    { criterion: "2.4.4", level: "A" },
    { criterion: "4.1.2", level: "A" },
  ],
  viewport_zoom_restricted: [{ criterion: "1.4.4", level: "AA" }],
};

/**
 * Recuentos que acompañan a una incidencia confirmada, según los textos aprobados (N imágenes, N campos,
 * N enlaces y M botones). Las comprobaciones sin recuento no declaran claves.
 */
export const PUBLIC_AUDIT_ACCESSIBILITY_COUNT_KEYS_V1: Readonly<
  Record<PublicAuditAccessibilityCheckCodeV1, readonly string[]>
> = {
  language_not_declared: [],
  page_title_missing: [],
  image_text_alternative_missing: ["images"],
  form_field_name_missing: ["fields"],
  link_or_button_name_missing: ["links", "buttons"],
  viewport_zoom_restricted: [],
};

/** Número de cargas de confirmación por perfil: dos independientes; una tercera solo si una incidencia aparece en una sola. */
export const PUBLIC_AUDIT_ACCESSIBILITY_CONFIRMATION_LOADS_PER_PROFILE_V1 = 2;
export const PUBLIC_AUDIT_ACCESSIBILITY_MAX_LOADS_PER_PROFILE_V1 = 3;
export const PUBLIC_AUDIT_ACCESSIBILITY_LOAD_NUMBERS_V1 = [1, 2, 3] as const;

/** Cargas del presupuesto de la etapa de rendimiento: 4 en el caso habitual (2 perfiles × 2), 6 en el peor caso. */
export const PUBLIC_AUDIT_ACCESSIBILITY_BUDGET_LOADS_V1 = { typical: 4, worst: 6 } as const;

/** Retención de capturas internas en días (spec «Evidencia interna y minimización»). */
export const PUBLIC_AUDIT_ACCESSIBILITY_SCREENSHOT_RETENTION_DAYS_V1 = 30;

/** Causas cerradas que dejan una comprobación en `not_evaluable` (muro, error de servidor, navegación sin respuesta, protección, elemento) o en `error`. */
export const PUBLIC_AUDIT_ACCESSIBILITY_REASON_CODES_V1 = [
  "access_wall",
  "server_error",
  "navigation_failed",
  "protection_block",
  "element_not_evaluable",
  "notice_covering_page",
  "time_limit",
  "internal_error",
] as const;
export type PublicAuditAccessibilityReasonCodeV1 = (typeof PUBLIC_AUDIT_ACCESSIBILITY_REASON_CODES_V1)[number];

export const PUBLIC_AUDIT_ACCESSIBILITY_REASON_STATES_V1: Readonly<
  Record<PublicAuditAccessibilityReasonCodeV1, Extract<PublicAuditAccessibilityLoadStateV1, "not_evaluable" | "error">>
> = {
  access_wall: "not_evaluable",
  server_error: "not_evaluable",
  navigation_failed: "not_evaluable",
  protection_block: "not_evaluable",
  element_not_evaluable: "not_evaluable",
  notice_covering_page: "not_evaluable",
  time_limit: "error",
  internal_error: "error",
};

/** Estado publicado que corresponde a cada estado interno de confirmación. Lo que no se confirma no se publica como incidencia. */
export const PUBLIC_AUDIT_ACCESSIBILITY_PUBLISHED_STATE_BY_CONFIRMATION_V1: Readonly<
  Record<PublicAuditAccessibilityConfirmationStateV1, PublicAuditAccessibilityPublishedStateV1>
> = {
  confirmed_issue: "confirmed_issue",
  unconfirmed_issue: "no_issue_published",
  no_issue: "no_issue_published",
  not_evaluated: "not_evaluated",
};
