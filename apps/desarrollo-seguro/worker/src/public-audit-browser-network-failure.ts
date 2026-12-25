/**
 * Causa de red de un error `net::` del navegador, como categoría cerrada. Solo diagnóstico interno: no contiene el
 * mensaje, URLs ni hosts. `ERR_NETWORK_CHANGED` e `ERR_INTERNET_DISCONNECTED` son fallos del equipo, no del sitio.
 */
export type BrowserNetworkFailureCause =
  | "network_changed" | "internet_disconnected" | "network_suspended" | "network_access_denied"
  | "address_unreachable" | "dns_failed" | "proxy_failed"
  | "connection_refused" | "connection_reset" | "connection_closed" | "connection_timed_out" | "empty_response"
  | "tls_failed" | "blocked" | "aborted" | "other";

export type BrowserNetworkFailureListener = (cause: BrowserNetworkFailureCause) => void;

const CAUSE_BY_CODE: ReadonlyArray<readonly [RegExp, BrowserNetworkFailureCause]> = [
  [/^ERR_NETWORK_CHANGED$/u, "network_changed"],
  [/^ERR_INTERNET_DISCONNECTED$/u, "internet_disconnected"],
  [/^ERR_NETWORK_IO_SUSPENDED$/u, "network_suspended"],
  [/^ERR_NETWORK_ACCESS_DENIED$/u, "network_access_denied"],
  [/^ERR_ADDRESS_UNREACHABLE$/u, "address_unreachable"],
  [/^ERR_(NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED)$/u, "dns_failed"],
  [/^ERR_(PROXY_|TUNNEL_CONNECTION_FAILED$)/u, "proxy_failed"],
  [/^ERR_CONNECTION_REFUSED$/u, "connection_refused"],
  [/^ERR_CONNECTION_RESET$/u, "connection_reset"],
  [/^ERR_CONNECTION_CLOSED$/u, "connection_closed"],
  [/^ERR_CONNECTION_TIMED_OUT$/u, "connection_timed_out"],
  [/^ERR_EMPTY_RESPONSE$/u, "empty_response"],
  [/^ERR_(CERT|SSL)_/u, "tls_failed"],
  [/^ERR_BLOCKED_BY_/u, "blocked"],
  [/^ERR_ABORTED$/u, "aborted"],
];

/** Acepta el error de Playwright o el `errorText` de una petición fallida; `null` si no hay error `net::`. */
export function browserNetworkFailureCauseOf(failure: unknown): BrowserNetworkFailureCause | null {
  const text = failure instanceof Error ? failure.message : typeof failure === "string" ? failure : "";
  const code = /net::(ERR_[A-Z0-9_]+)/u.exec(text)?.[1];
  if (code === undefined) return null;
  return CAUSE_BY_CODE.find(([pattern]) => pattern.test(code))?.[1] ?? "other";
}
