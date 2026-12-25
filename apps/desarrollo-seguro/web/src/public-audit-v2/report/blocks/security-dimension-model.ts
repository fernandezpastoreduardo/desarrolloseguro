import { adviseSessionCookiesV1, type SessionCookieAdviceItemV1 } from "@desarrolloseguro/core/public-audit-recognized-session-cookies-v1";
import type { PublicAuditPublishedSingleScoreV1 } from "@desarrolloseguro/core";
import type { PublicAuditReport } from "../report-block.js";

/** Estado de la tarjeta «Seguridad» (spec public-audit-v2-security-dimension-view.md). */
export type SecurityCardState = SecurityCardStateBase & {
  /** Cookies de sesión reconocidas a las que les falta algún atributo (control C6): qué cookie, qué falta. */
  readonly cookieAdvice?: readonly SessionCookieAdviceItemV1[];
};

type SecurityCardStateBase =
  | {
    readonly kind: "measured";
    readonly score: number;
    readonly measured: number;
    readonly applicable: number;
    /** `false`: la versión del informe no suma Seguridad a la nota global y la tarjeta lo avisa. */
    readonly countsInGlobal: boolean;
  }
  /** `scoreWithheld`: hay comprobaciones medidas, pero no las suficientes para publicar cifra. */
  | { readonly kind: "not_evaluated"; readonly scoreWithheld: boolean }
  | { readonly kind: "not_applicable" };

/**
 * Solo la rúbrica V3 suma Seguridad a la nota global (SEC4W, pesos 35/35/10/20). El informe V2 no la suma, aunque su
 * versión de política sea la misma que la de los informes V3: el criterio es la rúbrica, no la política.
 */
const RUBRIC_VERSION_WITH_SECURITY_IN_GLOBAL = "public-audit-rubric-v3";

/** `null` si el informe no trae la dimensión (bandera apagada o informe anterior): la fila sigue como estaba. */
export function resolveSecurityCardState(report: PublicAuditReport): SecurityCardState | null {
  // Nota única: la parte de Seguridad es la que entró en la cifra global, no la del bloque aparte.
  const single = selectSingleScore(report);
  if (single !== undefined) return singleScoreSecurity(single, sessionCookieAdvice(report));
  const dimension = "securityDimension" in report ? report.securityDimension : undefined;
  if (dimension === undefined) return null;
  const cookieAdvice = sessionCookieAdvice(report);
  if (dimension.evaluation === "not_applicable") return { kind: "not_applicable", cookieAdvice };
  if (dimension.score === null) return { kind: "not_evaluated", scoreWithheld: dimension.measured > 0, cookieAdvice };
  return {
    cookieAdvice,
    kind: "measured",
    score: dimension.score,
    measured: dimension.measured,
    applicable: dimension.applicable,
    countsInGlobal: report.rubricVersion === RUBRIC_VERSION_WITH_SECURITY_IN_GLOBAL,
  };
}

/** La nota única de un informe nuevo, o `undefined` en un informe publicado antes. La web no la calcula. */
export function selectSingleScore(report: PublicAuditReport): PublicAuditPublishedSingleScoreV1 | undefined {
  return "methodology" in report.score ? report.score : undefined;
}

function singleScoreSecurity(
  score: PublicAuditPublishedSingleScoreV1,
  cookieAdvice: readonly SessionCookieAdviceItemV1[],
): SecurityCardState {
  const controls = score.controls.filter(({ controlId }) => controlId.startsWith("C"));
  const measured = controls.filter(({ status }) => status === "passed" || status === "failed").length;
  const applicable = controls.filter(({ status }) => status !== "not_applicable").length;
  const dimension = score.dimensions.security;
  if (dimension.status === "scored") {
    return { cookieAdvice, kind: "measured", score: dimension.score, measured, applicable, countsInGlobal: true };
  }
  return dimension.status === "not_applicable"
    ? { kind: "not_applicable", cookieAdvice }
    : { kind: "not_evaluated", scoreWithheld: measured > 0, cookieAdvice };
}

/** Cookies observadas antes de elegir; con el mismo criterio que el control C6 de la nota. */
function sessionCookieAdvice(report: PublicAuditReport): readonly SessionCookieAdviceItemV1[] {
  const rows = "evidence" in report ? report.evidence : [];
  return adviseSessionCookiesV1(rows.flatMap((row) =>
    row.type === "cookie" && row.phase === "before_consent" ? [row] : []));
}
