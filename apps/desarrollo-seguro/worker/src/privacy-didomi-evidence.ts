/**
 * Evidencia de Didomi por carga y matriz de estados de sus cookies técnicas (dictamen 21, L6 y L8; decidido por el
 * abogado, sustituye a la decisión previa del dictamen 20: una petición de script a `*.didomi.io` no basta).
 *
 * Criterio mínimo para una técnica exenta: nombre documentado + dominio de almacenamiento coherente (lo verifica el
 * catálogo) + SDK operativo + evidencia de finalidad de gestión del consentimiento.
 * No es obligatorio detectar una petición a un dominio concreto: el SDK puede servirse desde un dominio personalizado
 * acreditado. Funciones puras: no leen el navegador ni devuelven hosts ni URLs.
 */

/** Cookies técnicas de Didomi candidatas (dictamen 21, L6). Sin duración fija. */
export const DIDOMI_TECHNICAL_COOKIE_NAMES = ["didomi_token", "didomi_dcs", "euconsent-v2"] as const;
export type DidomiTechnicalCookieName = (typeof DIDOMI_TECHNICAL_COOKIE_NAMES)[number];

/** Origen del SDK: dominio por defecto de Didomi, dominio personalizado acreditado, o no acreditado. */
export type DidomiSdkHost = "didomi_default_domain" | "custom_domain_accredited" | "not_accredited";

/**
 * Observación del SDK en la carga. `null` (en el contexto que la recibe) significa «no capturada»: no hay señal.
 * Los campos se leen del propio SDK (API pública dentro de `didomiOnReady`) o del código de la página.
 */
export type DidomiSdkObservation = {
  readonly host: DidomiSdkHost;
  /** La API pública del SDK está inicializada. */
  readonly apiInitialized: boolean;
  /** Corroboración técnica: configuración observable del SDK. */
  readonly configurationObserved: boolean;
  /** Corroboración técnica: atribución del código de la página a Didomi. */
  readonly codeAttribution: boolean;
  /** Corroboración técnica: estructura de almacenamiento documentada por Didomi observada. */
  readonly storageStructureDocumented: boolean;
  /** Evidencia de finalidad: uso de la API de gestión del consentimiento. */
  readonly consentManagementPurpose: boolean;
};

export type DidomiCookieState =
  | "not_didomi_cookie"
  | "exempt_conditioned"
  | "attribution_pending"
  | "purpose_indeterminate"
  | "tracking_use_observed";

export type DidomiCookieStateInput = {
  /** Hay una petición de tipo script completada a un host `*.didomi.io` (no basta por sí sola). */
  readonly scriptRequestToDidomiHost: boolean;
  /** Evidencia de uso de la cookie para seguimiento. */
  readonly trackingUseObserved: boolean;
};

export function isDidomiTechnicalCookieName(name: unknown): name is DidomiTechnicalCookieName {
  return typeof name === "string" && (DIDOMI_TECHNICAL_COOKIE_NAMES as readonly string[]).includes(name);
}

/** SDK operativo: API inicializada, origen acreditado, corroboración técnica y evidencia de finalidad. */
export function isDidomiSdkOperative(sdk: DidomiSdkObservation | null): boolean {
  if (sdk === null) return false;
  const accredited = sdk.host === "didomi_default_domain" || sdk.host === "custom_domain_accredited";
  const corroborated = sdk.configurationObserved || sdk.codeAttribution || sdk.storageStructureDocumented;
  return accredited && sdk.apiInitialized && corroborated && sdk.consentManagementPurpose;
}

/** Señales de página de Didomi para el reconocedor de cookies: solo con SDK operativo. */
export function didomiPageSignals(sdk: DidomiSdkObservation | null): readonly "didomi_sdk_operative"[] {
  return isDidomiSdkOperative(sdk) ? ["didomi_sdk_operative"] : [];
}

/**
 * Matriz de estado de una cookie técnica de Didomi (dictamen 21, L8):
 * - cookie reconocida + SDK operativo + finalidad corroborada => técnica exenta condicionada;
 * - evidencia de uso para seguimiento => no exenta (`tracking_use_observed`);
 * - solo petición a `*.didomi.io` => atribución pendiente (no hallazgo, pero no permite «no aplica»);
 * - cualquier otro caso (SDK no acreditado, no operativo o sin corroboración del CMP) => finalidad indeterminada.
 * Una cookie que no es de Didomi no recibe estado de Didomi.
 */
export function classifyDidomiCookieState(
  name: unknown,
  sdk: DidomiSdkObservation | null,
  input: DidomiCookieStateInput,
): DidomiCookieState {
  if (!isDidomiTechnicalCookieName(name)) return "not_didomi_cookie";
  if (input.trackingUseObserved) return "tracking_use_observed";
  if (isDidomiSdkOperative(sdk)) return "exempt_conditioned";
  if (sdk === null && input.scriptRequestToDidomiHost) return "attribution_pending";
  return "purpose_indeterminate";
}
