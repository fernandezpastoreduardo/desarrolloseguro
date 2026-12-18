import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import type { NavigationCauseCode } from "./public-audit-v2-browser-navigation-cause.js";

/** Límites de cada lista del resultado. Superarlos produce un fallo cerrado, nunca un recorte silencioso. */
export const MAX_COOKIES = 400;
export const MAX_STORAGE_KEYS = 400;
export const MAX_THIRD_PARTY_REQUESTS = 400;

/** Presupuestos de navegación idénticos a V1 (`PRIVACY_BROWSER_BUDGET`): V2 nunca los supera. */
export const MAX_OBSERVATION_DURATION_MS = PRIVACY_BROWSER_BUDGET.durationMs;
export const MAX_OBSERVATION_REQUESTS = PRIVACY_BROWSER_BUDGET.requests;
export const MAX_OBSERVATION_RECEIVED_BYTES = PRIVACY_BROWSER_BUDGET.receivedBytes;

export const PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES = [
  "invalid_target",
  "invalid_proxy",
  "browser_launch_failed",
  "navigation_failed",
  "navigation_timeout",
  "navigation_no_response",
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

/** Carga de la portada: completa si llegó `load`, la red quedó en reposo y el documento principal respondió con código < 400. */
export type PublicAuditV2BrowserPageLoad = "complete" | "incomplete";

/**
 * Resultado de observar una portada antes de cualquier elección del usuario.
 * Cuando status es "failed", las listas van vacías, failureCode indica el motivo y pageLoad y pendingRequestCount son null.
 */
export type PublicAuditV2BrowserObservation = {
  status: "observed" | "failed";
  failureCode: PublicAuditV2BrowserFailureCode | null;
  requestedHostname: string;
  observedAt: string;
  /** Solo en "observed". "incomplete" marca que los datos reflejan la portada hasta el cierre, no la carga completa. */
  pageLoad: PublicAuditV2BrowserPageLoad | null;
  /** Peticiones abiertas al cerrar la observación: 0 si pageLoad es "complete". Solo un recuento, sin URLs. */
  pendingRequestCount: number | null;
  cookies: PublicAuditV2BrowserCookie[];
  webStorage: PublicAuditV2BrowserWebStorageEntry[];
  thirdPartyRequests: PublicAuditV2BrowserThirdPartyRequest[];
  /**
   * Entradas descartadas (no incluidas en las listas): hostname inválido, duplicadas o peticiones bloqueadas por
   * la puerta de peticiones. Una petición bloqueada nunca se observa como hecho.
   */
  discardedEntries: number;
  /**
   * Solo en "failed" con navegación sin respuesta HTTP: causa interna cerrada que el ejecutor transporta al worker
   * para el diagnóstico interno. Nunca forma parte del informe publicado.
   */
  navigationCauseCode?: NavigationCauseCode;
  /**
   * Solo si se pidió `afterReject` en la entrada: lectura posterior al clic de rechazo (paso de consentimiento).
   * Ausente cuando no se pidió; nunca contiene textos, URLs ni valores.
   */
  afterReject?: PublicAuditV2AfterReject;
  /**
   * Solo si se pidió la medición sin cookies (C2a) y la observación fue `observed`. Solo categórico: proveedores con
   * prueba «almacenado». Nunca valores, huellas, sal, nombres de parámetro ni URLs.
   */
  cookielessIdentifier?: PublicAuditV2CookielessIdentifier;
};

/** Estados de la medición sin cookies. `not_measured_disabled` queda reservado: con la bandera apagada el campo no aparece. */
export const PUBLIC_AUDIT_V2_COOKIELESS_STATUSES = ["measured", "not_measured_disabled", "not_measured_failed"] as const;

export type PublicAuditV2CookielessStatus = (typeof PUBLIC_AUDIT_V2_COOKIELESS_STATUSES)[number];

/** Proveedor del catálogo curado cuya petición completada lleva un identificador igual a un valor guardado. */
export type PublicAuditV2CookielessProvider = {
  providerId: string;
  proof: "stored";
};

export type PublicAuditV2CookielessIdentifier = {
  status: PublicAuditV2CookielessStatus;
  /** Ordenados por `providerId`, sin duplicados. Vacío si el estado no es `measured`. */
  providers: PublicAuditV2CookielessProvider[];
};

/** Estados cerrados del rechazo. Una incertidumbre nunca es una fase observada: solo `applied` incluye lecturas. */
export const PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES = [
  "control_not_found",
  "control_ambiguous",
  "click_not_applied",
  "click_uncertain",
  "capture_failed",
  "reading_failed",
] as const;

export type PublicAuditV2AfterRejectNonAppliedStatus = (typeof PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES)[number];

/**
 * Resultado de la observación posterior al rechazo. Solo `applied` trae lecturas: cookies y almacenamiento con los
 * mismos topes que la observación previa, peticiones de terceros posteriores al clic (delta) y carga tras el clic.
 */
export type PublicAuditV2AfterReject =
  | {
      status: "applied";
      /** Instante canónico ISO del fin de la lectura posterior al clic (mismo formato que `observedAt` de la observación). */
      observedAt: string;
      cookies: PublicAuditV2BrowserCookie[];
      webStorage: PublicAuditV2BrowserWebStorageEntry[];
      thirdPartyRequests: PublicAuditV2BrowserThirdPartyRequest[];
      pageLoad: PublicAuditV2BrowserPageLoad;
      pendingRequestCount: number;
    }
  | { status: PublicAuditV2AfterRejectNonAppliedStatus };
