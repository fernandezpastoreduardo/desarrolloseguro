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

/** Versiones de informe cuya nota global no incluye Seguridad. La versión que la incluya no se añade aquí. */
const REPORT_VERSIONS_WITHOUT_SECURITY_IN_GLOBAL: ReadonlySet<string> = new Set(["public-audit-published-report-v2"]);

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
    countsInGlobal: !REPORT_VERSIONS_WITHOUT_SECURITY_IN_GLOBAL.has(report.policyVersion),
  };
}
