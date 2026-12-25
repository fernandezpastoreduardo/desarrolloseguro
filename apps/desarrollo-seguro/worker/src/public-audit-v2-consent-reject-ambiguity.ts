/**
 * Descripción de una ambigüedad del control de rechazo (CUB2). Solo cuenta candidatos ya filtrados por el localizador:
 * no lee ni devuelve textos de la página, identificadores DOM ni claves de mecanismo. Función pura.
 *
 * Límites de la medición actual: no hay z-index ni tipo de contenedor en la medición del navegador, así que el
 * diagnóstico solo puede dar la posición gruesa (cuadrante del viewport) del centro de cada candidato.
 */
import {
  selectPublicAuditV2ConsentControlCandidates,
  createPublicAuditV2ControlMatcher,
  type PublicAuditV2ConsentControlNode,
} from "./public-audit-v2-consent-control-candidates.js";
import { groupPublicAuditV2RejectCandidatesByMechanism } from "./public-audit-v2-consent-reject-mechanism.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
} from "./public-audit-v2-consent-reject-vocabulary.js";
import {
  isPublicAuditV2ConsentControlVisible,
  type PublicAuditV2Viewport,
} from "./public-audit-v2-consent-reject-visibility.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";

export type PublicAuditV2RejectAmbiguityPosition = "top_left" | "top_right" | "bottom_left" | "bottom_right" | "unmeasured";

export type PublicAuditV2RejectAmbiguityDetail = {
  /** Candidatos visibles que pasan el localizador. */
  candidateCount: number;
  /** Mecanismos distintos (contenedores, diálogos u orígenes) con al menos un candidato. */
  mechanismCount: number;
  /** Candidatos por mecanismo, en orden de primera aparición en el DOM, máximo 8 entradas. */
  perMechanismCounts: number[];
  roleCounts: { button: number; link: number };
  /** Cuadrante del viewport del centro de cada candidato, en orden DOM, máximo 8 entradas. */
  positions: PublicAuditV2RejectAmbiguityPosition[];
  /** Candidatos con nombre o identificador de la lista cerrada que la medición descarta por no visibles. */
  hiddenCount: number;
  /** Criterio que empata: varios candidatos en un mecanismo, o candidatos en varios mecanismos. */
  tieReason: "multiple_candidates_same_mechanism" | "multiple_mechanisms";
};

const MAX_LISTED = 8;
const POSITIONS: ReadonlyArray<PublicAuditV2RejectAmbiguityPosition> = ["top_left", "top_right", "bottom_left", "bottom_right", "unmeasured"];
const TIE_REASONS: ReadonlyArray<PublicAuditV2RejectAmbiguityDetail["tieReason"]> = ["multiple_candidates_same_mechanism", "multiple_mechanisms"];
const DETAIL_KEYS = ["candidateCount", "mechanismCount", "perMechanismCounts", "roleCounts", "positions", "hiddenCount", "tieReason"];

/**
 * Validación estricta del detalle recibido de otra capa: objeto con exactamente las claves conocidas, enteros no negativos,
 * listas acotadas y valores de lista cerrada. Cualquier texto, identificador o clave extra lo rechaza.
 */
export function isPublicAuditV2RejectAmbiguityDetail(value: unknown): value is PublicAuditV2RejectAmbiguityDetail {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== DETAIL_KEYS.length || !DETAIL_KEYS.every((key) => Object.hasOwn(record, key))) return false;
  const isCount = (n: unknown): boolean => Number.isSafeInteger(n) && (n as number) >= 0;
  const roles = record.roleCounts as Record<string, unknown> | null;
  const counts = record.perMechanismCounts;
  const positions = record.positions;
  return isCount(record.candidateCount) && isCount(record.mechanismCount) && isCount(record.hiddenCount) &&
    typeof roles === "object" && roles !== null && Object.keys(roles).sort().join() === "button,link" &&
    isCount(roles.button) && isCount(roles.link) &&
    Array.isArray(counts) && counts.length <= MAX_LISTED && counts.every((n) => Number.isSafeInteger(n) && n >= 1) &&
    Array.isArray(positions) && positions.length <= MAX_LISTED &&
    positions.every((p) => POSITIONS.includes(p as PublicAuditV2RejectAmbiguityPosition)) &&
    TIE_REASONS.includes(record.tieReason as PublicAuditV2RejectAmbiguityDetail["tieReason"]);
}
const MATCHER = createPublicAuditV2ControlMatcher(
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  normalizePublicAuditV2ControlName,
);

/**
 * Devuelve el detalle cerrado de la ambigüedad, o `null` si el localizador no la encuentra. La ambigüedad coincide con
 * el criterio de `locatePublicAuditV2RejectControls`: más de un candidato en algún mecanismo, o más de un mecanismo.
 */
export function describePublicAuditV2RejectAmbiguity(
  nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
  viewport: PublicAuditV2Viewport | null,
): PublicAuditV2RejectAmbiguityDetail | null {
  const candidates = selectPublicAuditV2ConsentControlCandidates(nodes, MATCHER, viewport);
  const groups = groupPublicAuditV2RejectCandidatesByMechanism(candidates);
  const sameMechanism = groups.some((group) => group.length > 1);
  if (!sameMechanism && groups.length <= 1) return null;

  const roleCounts = { button: 0, link: 0 };
  for (const candidate of candidates) roleCounts[candidate.role] += 1;
  const positions = candidates.slice(0, MAX_LISTED).map((candidate) => positionOf(nodes[candidate.nodeIndex]!, viewport));
  return {
    candidateCount: candidates.length,
    mechanismCount: groups.length,
    perMechanismCounts: groups.map((group) => group.length).slice(0, MAX_LISTED),
    roleCounts,
    positions,
    hiddenCount: countHidden(nodes, viewport),
    tieReason: sameMechanism ? "multiple_candidates_same_mechanism" : "multiple_mechanisms",
  };
}

function positionOf(node: PublicAuditV2ConsentControlNode, viewport: PublicAuditV2Viewport | null): PublicAuditV2RejectAmbiguityPosition {
  if (node.measure === undefined || viewport === null) return "unmeasured";
  const { box } = node.measure;
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const vertical = centerY < viewport.height / 2 ? "top" : "bottom";
  const horizontal = centerX < viewport.width / 2 ? "left" : "right";
  return `${vertical}_${horizontal}` as PublicAuditV2RejectAmbiguityPosition;
}

function countHidden(nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>, viewport: PublicAuditV2Viewport | null): number {
  let hidden = 0;
  for (const node of nodes) {
    if (node.role !== "button" && node.role !== "link") continue;
    if (!MATCHER.names.has(MATCHER.normalize(node.text))) continue;
    if (node.measure !== undefined && !isPublicAuditV2ConsentControlVisible(node.measure, viewport)) hidden += 1;
  }
  return hidden;
}
