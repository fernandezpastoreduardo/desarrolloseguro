import type { PublicAuditConsentUiNodeV1 } from "./public-audit-consent-ui-capture-v1.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";
import { groupPublicAuditV2RejectCandidatesByMechanism } from "./public-audit-v2-consent-reject-mechanism.js";
import { orderPublicAuditV2RejectControls } from "./public-audit-v2-consent-reject-order.js";
import {
  isPublicAuditV2ConsentControlVisible,
  type PublicAuditV2RejectControlMeasure,
  type PublicAuditV2Viewport,
} from "./public-audit-v2-consent-reject-visibility.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_ROLES,
  type PublicAuditV2RejectControlRole,
} from "./public-audit-v2-consent-reject-vocabulary.js";

export { PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES, PUBLIC_AUDIT_V2_REJECT_CONTROL_ROLES } from "./public-audit-v2-consent-reject-vocabulary.js";
export type { PublicAuditV2RejectControlRole } from "./public-audit-v2-consent-reject-vocabulary.js";
export { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";

export type PublicAuditV2RejectControlLocation =
  | { status: "found"; nodeIndex: number; role: PublicAuditV2RejectControlRole }
  | { status: "not_found" }
  | { status: "ambiguous" };

export type PublicAuditV2RejectLocatorNode = Pick<PublicAuditConsentUiNodeV1, "role" | "text"> & {
  /** Identificador DOM; solo presente si la captura se pidió con `includeDomIds`. Nunca se publica. */
  domId?: string | null;
  /**
   * Clave del mecanismo de consentimiento (contenedor, diálogo u origen). Sin clave, el nodo pertenece al mecanismo
   * único por defecto. Nunca se publica.
   */
  mechanismKey?: string | null;
  /**
   * Medición del control en el navegador. Sin medición (`undefined`) el nodo no se filtra por visibilidad, como antes
   * de esta línea. Con medición, solo cuenta si `isPublicAuditV2ConsentControlVisible` la acepta.
   */
  measure?: PublicAuditV2RejectControlMeasure;
};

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

const ALLOWED_NAMES = new Set<string>(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map(normalizePublicAuditV2ControlName));
const ALLOWED_DOM_IDS = new Set<string>(PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS);
const ALLOWED_ROLES = new Set<string>(PUBLIC_AUDIT_V2_REJECT_CONTROL_ROLES);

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
  const candidates: Array<{ nodeIndex: number; role: PublicAuditV2RejectControlRole; mechanismKey: string | null }> = [];
  nodes.forEach((node, nodeIndex) => {
    if (!ALLOWED_ROLES.has(node.role)) return;
    if (!matchesName(node.text) && !matchesDomId(node.domId)) return;
    if (node.measure !== undefined && !isPublicAuditV2ConsentControlVisible(node.measure, viewport)) return;
    candidates.push({
      nodeIndex,
      role: node.role as PublicAuditV2RejectControlRole,
      mechanismKey: node.mechanismKey ?? null,
    });
  });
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

function matchesName(text: string): boolean {
  return ALLOWED_NAMES.has(normalizePublicAuditV2ControlName(text));
}

function matchesDomId(domId: string | null | undefined): boolean {
  return typeof domId === "string" && ALLOWED_DOM_IDS.has(domId);
}
