/**
 * Comprobaciones por carga y comparación entre cargas de la etapa de consentimiento (NA1; D1, D3, D4, D9 y D2).
 * Funciones puras: devuelven el primer problema de una carga o si dos cargas concuerdan. No deciden el estado final.
 */
import { NON_EXEMPT_COOKIE_CATEGORIES } from "./public-audit-non-exempt-cookie-categories.js";
import type { NonExemptCookieCount } from "./public-audit-non-exempt-cookies-classifier.js";
import type {
  ConsentStageDecision,
  ConsentStageLoadInput,
  UnrecognizedKeyDeclaration,
} from "./public-audit-v2-consent-stage-types.js";

/** Hechos de una carga que se comparan entre cargas (D2): recuentos de D5 y de D10 por declaración. */
export type ConsentStageLoadSummary = {
  readonly nonExempt: NonExemptCookieCount;
  readonly unrecognized: Readonly<Record<UnrecognizedKeyDeclaration, number>>;
};

/**
 * Primer problema de una carga que impide decidir: observación no concluyente (D1, D3, D9 y D4), en ese orden. Devuelve
 * `null` si la carga está completa y puede compararse.
 */
export function firstLoadProblem(load: ConsentStageLoadInput): ConsentStageDecision | null {
  if (!load.cleanProfile) return indeterminate("clean_profile_not_observed");
  if (!load.passiveObservation) return indeterminate("interaction_observed");
  if (load.truncation !== null) return indeterminate("observation_truncated", load.truncation);
  if (load.observationFailure !== null) return indeterminate("observation_failed", load.observationFailure);
  if (load.pageLoad !== "complete") return indeterminate("page_load_incomplete");
  if (!load.storageReadComplete) return indeterminate("storage_read_incomplete");
  return null;
}

export function summarizeLoad(load: ConsentStageLoadInput): ConsentStageLoadSummary {
  const unrecognized: Record<UnrecognizedKeyDeclaration, number> = { undeclared: 0, declared_technical: 0, declared_tracking: 0 };
  for (const key of load.unrecognizedKeys) unrecognized[key.declaration] += 1;
  return Object.freeze({ nonExempt: load.nonExempt, unrecognized: Object.freeze(unrecognized) });
}

/** D2: mismo recuento de D5 por categoría y mismos recuentos de D10 por declaración en ambas cargas. */
export function summariesConcordant(a: ConsentStageLoadSummary, b: ConsentStageLoadSummary): boolean {
  return (
    a.nonExempt.total === b.nonExempt.total &&
    NON_EXEMPT_COOKIE_CATEGORIES.every((category) => a.nonExempt.byCategory[category] === b.nonExempt.byCategory[category]) &&
    (Object.keys(a.unrecognized) as UnrecognizedKeyDeclaration[]).every((key) => a.unrecognized[key] === b.unrecognized[key])
  );
}

export function indeterminate(
  motive: ConsentStageDecision["motive"],
  detail: ConsentStageDecision["detail"] = null,
): ConsentStageDecision {
  return Object.freeze({ status: "indeterminate", motive, detail });
}
