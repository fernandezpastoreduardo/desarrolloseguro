import type { PublicAuditSingleScoreControlV1 } from "./public-audit-single-score-v1.js";
import type { PublicAuditTransparencySignalCodeV1 } from "./public-audit-transparency-v1.js";

/**
 * Señales de Transparencia cuyo hecho ya resta en Cumplimiento legal y que la nota global no vuelve a contar (U2 de
 * public-audit-v5-weights-accessibility-transparency.md, §4.1). La ficha sigue mostrando su cifra completa. Solo excluye
 * si esa resta entra de verdad en la global, es decir, con Cumplimiento legal puntuada.
 */
export function publicAuditTransparencyCountedElsewhereV1(input: {
  readonly legalScored: boolean;
  readonly controls: readonly PublicAuditSingleScoreControlV1[];
}): ReadonlySet<PublicAuditTransparencySignalCodeV1> {
  const excluded = new Set<PublicAuditTransparencySignalCodeV1>();
  if (!input.legalScored) return excluded;
  for (const control of input.controls) {
    if (control.status !== "failed" || control.deduction === 0) continue;
    if (control.controlId === "L2") excluded.add("TR-B6");
    if (control.controlId !== "L4") continue;
    // Sin `observation`, o con el rechazo solo tras «Configurar», L4 cuenta que no está en la primera capa.
    if (control.observation === undefined || control.observation === "reject_only_behind_configure") {
      excluded.add("TR-B1").add("TR-B5");
    } else {
      excluded.add("TR-B6");
    }
  }
  return excluded;
}
