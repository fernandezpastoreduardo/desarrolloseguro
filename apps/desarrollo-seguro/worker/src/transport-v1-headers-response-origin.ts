import type { PublicAuditHeaderPresenceV1 } from "@desarrolloseguro/core";
import type { TransportV1Evidence } from "./transport-v1-executor.js";

/** Claves de evidencia de la sonda `headers` con host y estado de la respuesta de la que salen las cabeceras. */
export const HEADERS_RESPONSE_HOSTNAME_KEY = "headersResponseHostname";
export const HEADERS_RESPONSE_STATUS_KEY = "headersResponseStatusCode";

/** Claves de la presencia de HSTS, Referrer-Policy y CSP (y nombres de directivas CSP) de esa misma respuesta. */
export const HEADERS_PRESENCE_EVIDENCE_KEYS = {
  hstsPresent: "headersHstsPresent",
  referrerPolicyPresent: "headersReferrerPolicyPresent",
  cspPresent: "headersCspPresent",
  cspDirectives: "headersCspDirectives",
} as const satisfies Record<keyof PublicAuditHeaderPresenceV1, string>;

const V2_ONLY_KEYS: readonly string[] = [
  HEADERS_RESPONSE_HOSTNAME_KEY, HEADERS_RESPONSE_STATUS_KEY, ...Object.values(HEADERS_PRESENCE_EVIDENCE_KEYS),
];

/** Evidencia de la sonda con la presencia de cabeceras, lista para el canal de evidencia. */
export function headersPresenceEvidence(presence: PublicAuditHeaderPresenceV1 | null): TransportV1Evidence {
  if (presence === null) return {};
  return {
    [HEADERS_PRESENCE_EVIDENCE_KEYS.hstsPresent]: presence.hstsPresent,
    [HEADERS_PRESENCE_EVIDENCE_KEYS.referrerPolicyPresent]: presence.referrerPolicyPresent,
    [HEADERS_PRESENCE_EVIDENCE_KEYS.cspPresent]: presence.cspPresent,
    [HEADERS_PRESENCE_EVIDENCE_KEYS.cspDirectives]: presence.cspDirectives,
  };
}

/**
 * Las consume solo la auditoría V2. El contrato de escaneo V1 no las admite, así que el ejecutor las retira antes de
 * sanear la evidencia de DS-HDR-01.
 */
export function withoutHeadersResponseOrigin(evidence: TransportV1Evidence): TransportV1Evidence {
  const rest: TransportV1Evidence = { ...evidence };
  for (const key of V2_ONLY_KEYS) delete rest[key];
  return rest;
}

/** Solo las claves V2 de la sonda `headers`, para el canal aparte del resultado del ejecutor. */
export function onlyHeadersV2Evidence(evidence: TransportV1Evidence): TransportV1Evidence {
  const picked: TransportV1Evidence = {};
  for (const key of V2_ONLY_KEYS) if (evidence[key] !== undefined) picked[key] = evidence[key];
  return picked;
}

/** Forma estricta del canal en el protocolo del ejecutor: solo claves V2 con boolean, número o texto corto. */
export function parseHeadersV2EvidenceWire(value: unknown): TransportV1Evidence | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const out: TransportV1Evidence = {};
  for (const [key, item] of Object.entries(value)) {
    if (!V2_ONLY_KEYS.includes(key)) return null;
    if (typeof item === "boolean" || (typeof item === "number" && Number.isFinite(item)) ||
        (typeof item === "string" && item.length <= 512)) out[key] = item;
    else return null;
  }
  return out;
}
