import type { PublicAuditPublishedSingleScoreV1 } from "@desarrolloseguro/core";
import { DIMENSION_MISSING_COPY as COPY } from "../../copy/dimension-missing-copy.js";

type Dimension = keyof typeof COPY.names;
const CONTROL_DIMENSION: Readonly<Record<string, Dimension>> = {
  P1: "privacy", P2: "privacy", P3: "privacy", P4: "privacy", L1: "legal", L2: "legal", L3: "legal", L4: "legal", R1: "performance",
};
const PAID = "consent_conditioned_to_paid_alternative";
const AFTER_REJECT_PRIVACY: ReadonlySet<string> = new Set(["P2", "P3", "P4"]);

/** Comprobaciones que solo se pueden hacer después de rechazar. */
const AFTER_REJECT_CONTROLS: ReadonlySet<string> = new Set(["P2", "P3", "P4", "L2"]);

export type DimensionMissing = {
  /** Frase completa con las comprobaciones que faltaron. */
  readonly reason: string;
  /** Frase de la primera pantalla: RS-2 si solo faltó probar el rechazo; si no, la completa sin reescribir. */
  readonly headline: string;
};

/**
 * Una entrada por parte «No evaluada», según los controles de la nota publicada. Sin controles que la expliquen no
 * inventa un motivo. La alternativa de pago es un motivo propio y conserva su frase.
 */
export function selectDimensionMissing(score: PublicAuditPublishedSingleScoreV1 | undefined): DimensionMissing[] {
  if (score === undefined) return [];
  const out: DimensionMissing[] = [];
  for (const dimension of Object.keys(COPY.names) as Dimension[]) {
    if (dimension === "privacy" && score.dimensions.privacy.status === "scored" && paidRejectionUntested(score)) {
      const reason = `${COPY.names.privacy}: ${COPY.paidRejectUntested}`;
      out.push({ reason, headline: reason });
    }
    if (score.dimensions[dimension].status !== "not_evaluated") continue;
    const missing = score.controls.filter((c) => c.status === "not_evaluated" && CONTROL_DIMENSION[c.controlId] === dimension);
    if (missing.length === 0) continue;
    const parts = missing.map((c) => {
      const what = COPY.checks[c.controlId] ?? c.controlId;
      return `${c.observation === PAID ? COPY.paidReject : COPY.generic} ${what}`;
    });
    const name = COPY.names[dimension];
    const reason = COPY.sentence(name, parts.join("; "));
    const onlyAfterReject = missing.every((c) => AFTER_REJECT_CONTROLS.has(c.controlId) && c.observation !== PAID);
    const headline = onlyAfterReject ? COPY.onlyAfterReject(name) : reason;
    // «Pagar o aceptar» sin nada que restar: la frase de arriba no cambia; la fila de Privacidad explica que no hay nota.
    const unscoredPaid = dimension === "privacy" && paidRejectionUntested(score);
    out.push({ reason: unscoredPaid ? `${name}: ${COPY.paidRejectNoScore}` : reason, headline });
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
