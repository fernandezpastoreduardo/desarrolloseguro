import type { PublicAuditReport } from "../report-block.js";

/** Estado de la tarjeta «Seguridad» (spec public-audit-v2-security-dimension-view.md). */
export type SecurityCardState =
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
  const dimension = "securityDimension" in report ? report.securityDimension : undefined;
  if (dimension === undefined) return null;
  if (dimension.evaluation === "not_applicable") return { kind: "not_applicable" };
  if (dimension.score === null) return { kind: "not_evaluated", scoreWithheld: dimension.measured > 0 };
  return {
    kind: "measured",
    score: dimension.score,
    measured: dimension.measured,
    applicable: dimension.applicable,
    countsInGlobal: report.rubricVersion === RUBRIC_VERSION_WITH_SECURITY_IN_GLOBAL,
  };
}
