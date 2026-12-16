/** Límites de cada lista del resultado. Superarlos produce un fallo cerrado, nunca un recorte silencioso. */
export const MAX_COOKIES = 400;
export const MAX_STORAGE_KEYS = 400;
export const MAX_THIRD_PARTY_REQUESTS = 400;

export const PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES = [
  "invalid_target",
  "browser_launch_failed",
  "navigation_failed",
  "navigation_timeout",
  "request_budget_exceeded",
  "observation_aborted",
  "observation_read_failed",
] as const;

export type PublicAuditV2BrowserFailureCode = (typeof PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES)[number];

export type PublicAuditV2BrowserCookie = {
  name: string;
  /** Dominio sin punto inicial y en minúsculas. */
  domain: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite: "strict" | "lax" | "none" | "unspecified";
  session: boolean;
  setBy: "unknown";
};

export type PublicAuditV2BrowserWebStorageEntry = {
  storageKind: "local_storage" | "session_storage" | "indexed_db";
  keyName: string;
  hostname: string;
};

export type PublicAuditV2BrowserThirdPartyRequest = {
  hostname: string;
  resourceType: string;
  statusCode: number | null;
  outcome: "completed" | "failed" | "blocked" | "pending";
  hasIdentifierParam: boolean;
};

/**
 * Resultado de observar una portada antes de cualquier elección del usuario.
 * Cuando status es "failed", las listas van vacías y failureCode indica el motivo.
 */
export type PublicAuditV2BrowserObservation = {
  status: "observed" | "failed";
  failureCode: PublicAuditV2BrowserFailureCode | null;
  requestedHostname: string;
  observedAt: string;
  cookies: PublicAuditV2BrowserCookie[];
  webStorage: PublicAuditV2BrowserWebStorageEntry[];
  thirdPartyRequests: PublicAuditV2BrowserThirdPartyRequest[];
  /** Entradas con hostname inválido descartadas (no incluidas en las listas). */
  discardedEntries: number;
};
