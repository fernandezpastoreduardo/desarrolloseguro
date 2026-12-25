import { isPublicAuditV2PayControlNode } from "./public-audit-v2-consent-pay-vocabulary.js";
import {
  createPublicAuditV2ControlMatcher,
  selectPublicAuditV2ConsentControlCandidates,
  type PublicAuditV2ConsentControlNode,
} from "./public-audit-v2-consent-control-candidates.js";
import { groupPublicAuditV2RejectCandidatesByMechanism } from "./public-audit-v2-consent-reject-mechanism.js";
import { orderPublicAuditV2RejectControls } from "./public-audit-v2-consent-reject-order.js";
import type { PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
  type PublicAuditV2RejectControlRole,
} from "./public-audit-v2-consent-reject-vocabulary.js";

export { PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES, PUBLIC_AUDIT_V2_REJECT_CONTROL_ROLES } from "./public-audit-v2-consent-reject-vocabulary.js";
export type { PublicAuditV2RejectControlRole } from "./public-audit-v2-consent-reject-vocabulary.js";
export { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";

export type PublicAuditV2RejectControlLocation =
  | { status: "found"; nodeIndex: number; role: PublicAuditV2RejectControlRole }
  | { status: "not_found" }
  | { status: "ambiguous" };

export type PublicAuditV2RejectLocatorNode = PublicAuditV2ConsentControlNode;

/** Un control de rechazo localizado: posición en la entrada y rol permitido. */
export type PublicAuditV2RejectControl = { nodeIndex: number; role: PublicAuditV2RejectControlRole };

/**
 * Resultado con varios mecanismos: `found` lista un control por mecanismo, en orden DOM y congelada. `ambiguous` si
 * algún mecanismo tiene más de un candidato visible (no se elige ninguno).
 */
export type PublicAuditV2RejectControlsLocation =
  | { status: "found"; controls: ReadonlyArray<PublicAuditV2RejectControl> }
  | { status: "not_found" }
  | { status: "ambiguous" };

const REJECT_MATCHER = createPublicAuditV2ControlMatcher(
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
);

/**
 * Indica si un nodo es candidato de rechazo por rol, nombre o identificador, sin mirar su medición (CUB2). Lo usa la captura
 * para decidir qué botones se miden. Función pura.
 */
export function isPublicAuditV2RejectControlCandidateNode(node: PublicAuditV2RejectLocatorNode): boolean {
  return selectPublicAuditV2ConsentControlCandidates([{ ...node, measure: undefined }], REJECT_MATCHER, null).length === 1;
}

/**
 * Localiza los controles de rechazo por mecanismo. Candidato = rol permitido, (nombre normalizado en la lista cerrada o
 * identificador DOM exacto en la lista cerrada) y visible según `isPublicAuditV2ConsentControlVisible` cuando hay medición.
 * Los candidatos visibles se agrupan por mecanismo; cada mecanismo con un único candidato aporta un control. Un mecanismo
 * con varios candidatos es ambiguo. Función pura: no lee ni devuelve textos de la página.
 */
export function locatePublicAuditV2RejectControls(
  nodes: ReadonlyArray<PublicAuditV2RejectLocatorNode>,
  viewport: PublicAuditV2Viewport | null = null,
): PublicAuditV2RejectControlsLocation {
  // Un botón de pago («Pagar y rechazar») nunca es un control de rechazo: el motor no lo pulsa jamás.
  const candidates = selectPublicAuditV2ConsentControlCandidates(nodes, REJECT_MATCHER, viewport)
    .filter(({ nodeIndex }) => !isPublicAuditV2PayControlNode(nodes[nodeIndex]));
  const groups = groupPublicAuditV2RejectCandidatesByMechanism(candidates);
  if (groups.some((group) => group.length > 1)) return { status: "ambiguous" };
  const controls = orderPublicAuditV2RejectControls(
    groups.flatMap((group) => group.map(({ nodeIndex, role }) => ({ nodeIndex, role }))),
  );
  if (controls.length === 0) return { status: "not_found" };
  return { status: "found", controls };
}

/**
 * Localiza el control de rechazo de un solo mecanismo. Contrato anterior, que no cambia: un candidato → found; ninguno →
 * not_found; más de uno → ambiguous. Con varios mecanismos devuelve ambiguous, porque el paso de rechazo todavía no
 * gestiona listas.
 */
export function locatePublicAuditV2RejectControl(
  nodes: ReadonlyArray<PublicAuditV2RejectLocatorNode>,
  viewport: PublicAuditV2Viewport | null = null,
): PublicAuditV2RejectControlLocation {
  const location = locatePublicAuditV2RejectControls(nodes, viewport);
  if (location.status !== "found") return location;
  const [only] = location.controls;
  if (location.controls.length !== 1 || only === undefined) return { status: "ambiguous" };
  return { status: "found", nodeIndex: only.nodeIndex, role: only.role };
}
