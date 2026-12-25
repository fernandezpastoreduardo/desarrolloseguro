import type { TransportV1Evidence } from "./transport-v1-executor.js";

/** Claves de evidencia de la sonda `headers` con host y estado de la respuesta de la que salen las cabeceras. */
export const HEADERS_RESPONSE_HOSTNAME_KEY = "headersResponseHostname";
export const HEADERS_RESPONSE_STATUS_KEY = "headersResponseStatusCode";

/**
 * Las consume solo la auditoría V2. El contrato de escaneo V1 no las admite, así que el ejecutor las retira antes de
 * sanear la evidencia de DS-HDR-01.
 */
export function withoutHeadersResponseOrigin(evidence: TransportV1Evidence): TransportV1Evidence {
  const rest: TransportV1Evidence = { ...evidence };
  delete rest[HEADERS_RESPONSE_HOSTNAME_KEY];
  delete rest[HEADERS_RESPONSE_STATUS_KEY];
  return rest;
}
