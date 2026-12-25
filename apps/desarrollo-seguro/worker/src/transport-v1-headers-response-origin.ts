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
