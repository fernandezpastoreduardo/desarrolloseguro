import type { PublicAuditConsentUiNodeV1 } from "./public-audit-consent-ui-capture-v1.js";

export const PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES = [
  "rechazar",
  "rechazar todo",
  "rechazar todas",
  "rechazar todas las cookies",
  "rechazar cookies",
  "rechazar opcionales",
  "rechazar cookies opcionales",
  "solo necesarias",
  "solo las necesarias",
  "solo cookies necesarias",
  "solo cookies esenciales",
  "continuar sin aceptar",
  "reject",
  "reject all",
  "reject all cookies",
  "decline",
  "decline all",
  "necessary only",
  "only necessary",
  "only essential cookies",
  "continue without accepting",
] as const;

export const PUBLIC_AUDIT_V2_REJECT_CONTROL_ROLES = ["button", "link"] as const;

export type PublicAuditV2RejectControlRole = (typeof PUBLIC_AUDIT_V2_REJECT_CONTROL_ROLES)[number];

export type PublicAuditV2RejectControlLocation =
  | { status: "found"; nodeIndex: number; role: PublicAuditV2RejectControlRole }
  | { status: "not_found" }
  | { status: "ambiguous" };

export type PublicAuditV2RejectLocatorNode = Pick<PublicAuditConsentUiNodeV1, "role" | "text">;

const ALLOWED_NAMES = new Set<string>(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES);
const ALLOWED_ROLES = new Set<string>(PUBLIC_AUDIT_V2_REJECT_CONTROL_ROLES);
const COMBINING_MARKS = /\p{M}+/gu;
const PUNCTUATION_CHARACTER = /^\p{P}$/u;

/** Devuelve el índice donde empieza el último carácter (code point) de `value.slice(0, end)`. */
function lastCharacterStart(value: string, end: number): number {
  const low = value.charCodeAt(end - 1);
  if (end >= 2 && low >= 0xdc00 && low <= 0xdfff) {
    const high = value.charCodeAt(end - 2);
    if (high >= 0xd800 && high <= 0xdbff) return end - 2;
  }
  return end - 1;
}

/** Recorta la puntuación final carácter a carácter; coste lineal, sin backtracking. */
function trimFinalPunctuation(value: string): string {
  let end = value.length;
  while (end > 0) {
    const start = lastCharacterStart(value, end);
    if (!PUNCTUATION_CHARACTER.test(value.slice(start, end))) break;
    end = start;
  }
  return value.slice(0, end);
}

export function normalizePublicAuditV2ControlName(value: string): string {
  return trimFinalPunctuation(
    value
      .normalize("NFD")
      .replace(COMBINING_MARKS, "")
      .toLowerCase()
      .replace(/\s+/gu, " ")
      .trim(),
  ).trim();
}

export function locatePublicAuditV2RejectControl(
  nodes: ReadonlyArray<PublicAuditV2RejectLocatorNode>,
): PublicAuditV2RejectControlLocation {
  let candidateIndex: number | null = null;
  let candidateRole: PublicAuditV2RejectControlRole | null = null;
  let candidateCount = 0;
  nodes.forEach((node, nodeIndex) => {
    if (!ALLOWED_ROLES.has(node.role)) return;
    if (!ALLOWED_NAMES.has(normalizePublicAuditV2ControlName(node.text))) return;
    candidateCount += 1;
    if (candidateIndex === null) {
      candidateIndex = nodeIndex;
      candidateRole = node.role as PublicAuditV2RejectControlRole;
    }
  });
  if (candidateCount === 0 || candidateIndex === null || candidateRole === null) return { status: "not_found" };
  if (candidateCount > 1) return { status: "ambiguous" };
  return { status: "found", nodeIndex: candidateIndex, role: candidateRole };
}
