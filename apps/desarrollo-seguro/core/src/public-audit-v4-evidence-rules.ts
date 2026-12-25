/**
 * Reglas de evidencia de la nota V4 (DIC40D; dictamen 41, puntos 6 y 7).
 * Punto 6: cumplimiento legal parcial solo con ≥ 2 controles independientes medidos y ≥ 50 % del peso; un CMP declarado
 * no sustituye la observación. Punto 7: tope 39 con dos cargas limpias, pasivas y concordantes; una variante extra solo
 * si hay dependencia de viewport, geo, idioma, UA o CMP.
 */
import type { DimensionStateV4 } from "./public-audit-rubric-v4-score.js";

export type LegalControlV4 = {
  /** Peso del control dentro de cumplimiento legal. */
  readonly weight: number;
  /** Control independiente de los demás (no comparte hecho ni medición con otro). */
  readonly independent: boolean;
  /** Control observado en las cargas (no declarado). */
  readonly measured: boolean;
  /** El control se apoya en un CMP declarado y no en observación: no cuenta como medido (dictamen 41 §6). */
  readonly declaredByCmp: boolean;
};

const MIN_INDEPENDENT_CONTROLS = 2;

/**
 * Dictamen 41 §6. Cumplimiento legal se puntúa solo si ≥ 2 controles independientes medidos (sin CMP declarado) suman
 * al menos el 50 % del peso de todos los controles. Si no, queda «No evaluada». La puntuación `legalScore` la calcula
 * el llamador con los controles medidos.
 */
export function legalPartialStateV4(controls: readonly LegalControlV4[], legalScore: number): DimensionStateV4 {
  const totalWeight = controls.reduce((sum, control) => sum + control.weight, 0);
  const counted = controls.filter((control) => control.independent && control.measured && !control.declaredByCmp);
  const countedWeight = counted.reduce((sum, control) => sum + control.weight, 0);
  const eligible = totalWeight > 0 && counted.length >= MIN_INDEPENDENT_CONTROLS && countedWeight * 2 >= totalWeight;
  return eligible ? { status: "scored", score: legalScore } : { status: "not_evaluated" };
}

export type CapLoadV4 = {
  readonly clean: boolean;
  readonly passive: boolean;
  readonly concordant: boolean;
  /** Carga realizada en la variante (viewport, geo, idioma, UA o CMP distintos). */
  readonly variant: boolean;
};

export type CapDependencyV4 = "viewport" | "geo" | "language" | "ua" | "cmp" | null;

/**
 * Dictamen 41 §7. El tope 39 necesita dos cargas limpias, pasivas y concordantes. Solo si la comprobación depende de
 * viewport, geo, idioma, UA o CMP hace falta además una variante válida, también limpia, pasiva y concordante.
 */
export function cap39EligibleV4(loads: readonly CapLoadV4[], dependency: CapDependencyV4): boolean {
  const valid = loads.filter((load) => load.clean && load.passive && load.concordant);
  const base = valid.filter((load) => !load.variant);
  if (base.length < 2) return false;
  if (dependency === null) return true;
  return valid.some((load) => load.variant);
}
