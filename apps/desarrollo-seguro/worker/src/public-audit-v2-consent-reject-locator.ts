import type { PublicAuditConsentUiNodeV1 } from "./public-audit-consent-ui-capture-v1.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";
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
};

const ALLOWED_NAMES = new Set<string>(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map(normalizePublicAuditV2ControlName));
const ALLOWED_DOM_IDS = new Set<string>(PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS);
const ALLOWED_ROLES = new Set<string>(PUBLIC_AUDIT_V2_REJECT_CONTROL_ROLES);

/**
 * Localiza el control de rechazo. Candidato = rol permitido y (nombre normalizado en la lista cerrada o identificador
 * DOM exacto en la lista cerrada). Un único nodo candidato → found; ninguno → not_found; más de uno → ambiguous.
 * Función pura: no lee ni devuelve textos de la página.
 */
export function locatePublicAuditV2RejectControl(
  nodes: ReadonlyArray<PublicAuditV2RejectLocatorNode>,
): PublicAuditV2RejectControlLocation {
  const candidates: number[] = [];
  nodes.forEach((node, nodeIndex) => {
    if (!ALLOWED_ROLES.has(node.role)) return;
    if (!matchesName(node.text) && !matchesDomId(node.domId)) return;
    candidates.push(nodeIndex);
  });
  const nodeIndex = candidates[0];
  if (nodeIndex === undefined) return { status: "not_found" };
  if (candidates.length > 1) return { status: "ambiguous" };
  const node = nodes[nodeIndex];
  if (node === undefined) return { status: "not_found" };
  return { status: "found", nodeIndex, role: node.role as PublicAuditV2RejectControlRole };
}

function matchesName(text: string): boolean {
  return ALLOWED_NAMES.has(normalizePublicAuditV2ControlName(text));
}

function matchesDomId(domId: string | null | undefined): boolean {
  return typeof domId === "string" && ALLOWED_DOM_IDS.has(domId);
}
