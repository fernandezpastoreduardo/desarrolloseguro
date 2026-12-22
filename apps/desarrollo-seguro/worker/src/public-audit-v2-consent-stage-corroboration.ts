/**
 * Corroboración contextual de los controles `ambiguous` de una carga (dictamen #13, 2.a; decisión del desarrollador de
 * 2026-12-22 para T2b-4, sección 3 de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`).
 *
 * Un `ambiguous` cuenta solo si su mecanismo (`mechanismKey`, o el mecanismo por defecto si no tiene clave) tiene otro control
 * con contexto de las clases contadas. Como `ConsentStageLoadInput` solo admite un booleano por carga, la carga queda
 * corroborada solo si todos sus `ambiguous` lo están. Función pura: no lee páginas ni conserva estado entre cargas.
 */
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import type { PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";
import { COUNTED_CONSENT_CONTROL_KINDS, type ConsentControlClass } from "./public-audit-v2-consent-stage-types.js";

export function isAmbiguousCorroborated(
  controlNodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
  viewport: PublicAuditV2Viewport | null,
): boolean {
  for (const mechanism of groupByMechanism(controlNodes).values()) {
    const classes = analyzePublicAuditV2ConsentControls(mechanism, viewport).classes;
    if (classes.includes("ambiguous") && !classes.some(isCountedClass)) return false;
  }
  return true;
}

function groupByMechanism(
  nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
): Map<string | null, PublicAuditV2ConsentControlNode[]> {
  const groups = new Map<string | null, PublicAuditV2ConsentControlNode[]>();
  for (const node of nodes) {
    const key = node.mechanismKey ?? null;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [node]);
    else group.push(node);
  }
  return groups;
}

function isCountedClass(kind: ConsentControlClass): boolean {
  return (COUNTED_CONSENT_CONTROL_KINDS as ReadonlyArray<string>).includes(kind);
}
