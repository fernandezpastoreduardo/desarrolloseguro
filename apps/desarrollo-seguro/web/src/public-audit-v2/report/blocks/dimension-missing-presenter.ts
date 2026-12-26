import type { PublicAuditPublishedSingleScoreV1 } from "@desarrolloseguro/core";
import { DIMENSION_MISSING_COPY as COPY } from "../../copy/dimension-missing-copy.js";

type Dimension = keyof typeof COPY.names;
const CONTROL_DIMENSION: Readonly<Record<string, Dimension>> = {
  P1: "privacy", P2: "privacy", P3: "privacy", P4: "privacy", L1: "legal", L2: "legal", L3: "legal", L4: "legal", R1: "performance",
};
const PAID = "consent_conditioned_to_paid_alternative";
const AFTER_REJECT_PRIVACY: ReadonlySet<string> = new Set(["P2", "P3", "P4"]);

/**
 * Una frase por parte «No evaluada», con las comprobaciones que faltaron según los controles de la nota publicada.
 * Sin controles que lo expliquen no inventa un motivo: devuelve una lista vacía.
 */
export function selectDimensionMissingReasons(score: PublicAuditPublishedSingleScoreV1 | undefined): string[] {
  if (score === undefined) return [];
  const out: string[] = [];
  for (const dimension of Object.keys(COPY.names) as Dimension[]) {
    if (dimension === "privacy" && score.dimensions.privacy.status === "scored" && paidRejectionUntested(score)) {
      out.push(`${COPY.names.privacy}: ${COPY.paidRejectUntested}`);
    }
    if (score.dimensions[dimension].status !== "not_evaluated") continue;
    if (dimension === "privacy" && paidRejectionUntested(score)) {
      out.push(`${COPY.names.privacy}: ${COPY.paidRejectNoScore}`);
      continue;
    }
    const missing = score.controls.filter((c) => c.status === "not_evaluated" && CONTROL_DIMENSION[c.controlId] === dimension);
    if (missing.length === 0) continue;
    const parts = missing.map((c) => {
      const what = COPY.checks[c.controlId] ?? c.controlId;
      return `${c.observation === PAID ? COPY.paidReject : COPY.generic} ${what}`;
    });
    out.push(COPY.sentence(COPY.names[dimension], parts.join("; ")));
  }
  return out;
}

/** Privacidad puntuada sin haber podido probar el rechazo porque exigía pagar. */
function paidRejectionUntested(score: PublicAuditPublishedSingleScoreV1): boolean {
  return score.controls.some(({ observation }) => observation === PAID) &&
    score.controls.some(({ controlId, status }) => status === "not_evaluated" && AFTER_REJECT_PRIVACY.has(controlId));
}

/** Comprobaciones de la nota que no se pudieron hacer. Las de peso cero (accesibilidad y transparencia) no cuentan. */
export function countNotEvaluatedControls(score: PublicAuditPublishedSingleScoreV1 | undefined): number {
  return score?.controls.filter((c) => c.status === "not_evaluated" && c.controlId in CONTROL_DIMENSION).length ?? 0;
}
