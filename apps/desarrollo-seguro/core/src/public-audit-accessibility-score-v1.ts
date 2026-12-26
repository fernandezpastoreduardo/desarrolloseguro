import {
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1,
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityMeasurementV1,
} from "./public-audit-accessibility-measurement-v1.js";

/**
 * Nota de Accesibilidad (U1 de public-audit-v5-weights-accessibility-transparency.md, §3). Cálculo puro: todavía no la
 * usa ningún informe, porque la validación V0 no permite que Accesibilidad puntúe.
 */
export const PUBLIC_AUDIT_ACCESSIBILITY_SCORE_VERSION_V1 = "public-audit-accessibility-score-v1" as const;

/** Puntos que resta cada comprobación fallada; suman 100. Criterio propio de la herramienta. */
export const PUBLIC_AUDIT_ACCESSIBILITY_DEDUCTIONS_V1: Readonly<Record<PublicAuditAccessibilityCheckCodeV1, number>> = {
  form_field_name_missing: 25,
  link_or_button_name_missing: 25,
  image_text_alternative_missing: 20,
  viewport_zoom_restricted: 15,
  language_not_declared: 10,
  page_title_missing: 5,
};

/** Con menos puntos medidos que estos no hay nota. */
export const PUBLIC_AUDIT_ACCESSIBILITY_MINIMUM_MEASURED_POINTS_V1 = 50;

export type PublicAuditAccessibilityScoreV1 = {
  scoreVersion: typeof PUBLIC_AUDIT_ACCESSIBILITY_SCORE_VERSION_V1;
  score: number | null;
  measuredPoints: number;
  /** Fallos confirmados en algún perfil: se conservan como hecho aunque no haya nota. */
  failedChecks: PublicAuditAccessibilityCheckCodeV1[];
  /** Sin medir en ningún perfil. */
  unmeasuredChecks: PublicAuditAccessibilityCheckCodeV1[];
};

export function calculatePublicAuditAccessibilityScoreV1(
  measurements: readonly PublicAuditAccessibilityMeasurementV1[] | undefined,
): PublicAuditAccessibilityScoreV1 {
  const checks = (measurements ?? []).filter((item) => item.status === "measured").flatMap((item) => item.checks);
  const failedChecks: PublicAuditAccessibilityCheckCodeV1[] = [];
  const unmeasuredChecks: PublicAuditAccessibilityCheckCodeV1[] = [];
  let measuredPoints = 0;
  let deducted = 0;
  for (const code of PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1) {
    const states = checks.filter((check) => check.code === code).map((check) => check.state);
    const failed = states.includes("confirmed_issue");
    if (!failed && !states.includes("no_issue_published")) {
      unmeasuredChecks.push(code);
      continue;
    }
    measuredPoints += PUBLIC_AUDIT_ACCESSIBILITY_DEDUCTIONS_V1[code];
    if (failed) {
      failedChecks.push(code);
      deducted += PUBLIC_AUDIT_ACCESSIBILITY_DEDUCTIONS_V1[code];
    }
  }
  return {
    scoreVersion: PUBLIC_AUDIT_ACCESSIBILITY_SCORE_VERSION_V1,
    score: measuredPoints >= PUBLIC_AUDIT_ACCESSIBILITY_MINIMUM_MEASURED_POINTS_V1 ? 100 - deducted : null,
    measuredPoints,
    failedChecks,
    unmeasuredChecks,
  };
}
