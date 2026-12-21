/**
 * Tipos cerrados de la etapa de consentimiento «no aplica» (spec `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-not-applicable.md`,
 * NA1). Son entradas ya reducidas por el llamador: este módulo no lee páginas, no observa navegadores y no conoce nombres,
 * valores ni dominios de cookies.
 */
import type { NonExemptCookieCount } from "./public-audit-non-exempt-cookies-classifier.js";
import type { PublicAuditV2BrowserFailureCode } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2NoticeTruncationReason } from "./public-audit-v2-notice-snapshot.js";
import type { PUBLIC_AUDIT_V2_CAPTURE_LOCATION } from "./public-audit-v2-notice-two-loads-compare.js";

/**
 * Controles de consentimiento que cuentan para D8: aceptar, rechazar o configurar. Un control que solo cierra un aviso
 * informativo («Entendido», «Cerrar», «OK») no es un control de consentimiento (decisión del desarrollador, 2026-12-21, U4)
 * y por eso no tiene representación en este tipo: el llamador no puede pasarlo como control.
 */
export const CONSENT_CONTROL_KINDS = ["accept", "reject", "configure"] as const;
export type ConsentControlKind = (typeof CONSENT_CONTROL_KINDS)[number];

/**
 * Estado de la política de cookies del sitio (D11 y casos H y J). `read`: localizada y leída. `located_unread`: localizada
 * pero no leída por un motivo cerrado (caso J). `not_located`: no localizada (caso H).
 */
export const COOKIE_POLICY_STATES = ["read", "located_unread", "not_located"] as const;
export type CookiePolicyState = (typeof COOKIE_POLICY_STATES)[number];

/** Una carga independiente (dos por análisis). Las listas vacías no bastan: la completitud se declara aparte (D4). */
export type ConsentStageLoadInput = {
  /** D1: navegador nuevo, sin historial, cookies ni preferencias de consentimiento almacenadas. */
  readonly cleanProfile: boolean;
  /** D1: observación pasiva, sin clics ni interacciones interpretables. */
  readonly passiveObservation: boolean;
  /** D3: la carga llega a `load` y se observa la ventana de 5 segundos. */
  readonly pageLoad: "complete" | "incomplete";
  /** D3 y D9: primer límite que trunca la captura (`tree`, `dom`, `budget` o `time`); `null` si no hay truncado. */
  readonly truncation: PublicAuditV2NoticeTruncationReason | null;
  /** D9: fallo de captura o de lectura del documento; `null` si no lo hubo. */
  readonly observationFailure: PublicAuditV2BrowserFailureCode | null;
  /** D4: la lectura de cookies y claves de almacenamiento antes de elegir es completa (marca de completitud). */
  readonly storageReadComplete: boolean;
  /** D5: recuento de cookies y claves no exentas reconocidas por el catálogo, ya clasificadas (E4). */
  readonly nonExempt: NonExemptCookieCount;
  /**
   * D10: cookies y claves de tercero no reconocidas por el catálogo. El llamador solo pasa las de tercero (definición
   * propuesta U3). `declaredAsTracking` indica si la política del sitio las declara en una categoría de seguimiento.
   */
  readonly unrecognizedThirdPartyKeys: ReadonlyArray<{ readonly declaredAsTracking: boolean }>;
  /** D8: controles de consentimiento localizados en la carga. Vacío si no hay ninguno. */
  readonly consentControls: readonly ConsentControlKind[];
};

/** Entrada completa de la etapa: ubicación declarada, política de cookies y las dos cargas en orden de ejecución. */
export type ConsentStageInput = {
  /** D7: ubicación de observación declarada. Solo vale «no aplica» para `EU`. */
  readonly captureLocation: typeof PUBLIC_AUDIT_V2_CAPTURE_LOCATION | null;
  readonly cookiePolicy: CookiePolicyState;
  readonly loads: readonly [ConsentStageLoadInput, ConsentStageLoadInput];
};

/** Estados de la etapa para el módulo NA1. `applicable` agrupa el flujo normal y el hallazgo de política no localizada. */
export const CONSENT_STAGE_STATUSES = ["not_applicable", "applicable", "indeterminate"] as const;
export type ConsentStageStatus = (typeof CONSENT_STAGE_STATUSES)[number];

/** Motivos cerrados. Cada motivo corresponde a una condición D1 a D11 o a un caso A a J de la spec. */
export const CONSENT_STAGE_MOTIVES = [
  "no_unexempt_cookies_two_loads", // no aplica: D1 a D11 cumplidos (criterio 1).
  "consent_control_located", // caso A (y B): hay un control de aceptar, rechazar o configurar.
  "unexempt_cookies_normal_flow", // caso D: cookie reconocida o de tercero declarada de seguimiento.
  "cookie_policy_not_located", // caso H: hallazgo por política no localizable (encuadre pendiente de P-A).
  "location_not_declared", // D7.
  "clean_profile_not_observed", // D1: perfil no limpio.
  "interaction_observed", // D1: observación con interacción.
  "page_load_incomplete", // D3.
  "observation_truncated", // D3 y D9: truncado por tree, dom, budget o time.
  "observation_failed", // D9: fallo de captura o de lectura.
  "storage_read_incomplete", // D4: lectura de almacenamiento sin marca de completitud.
  "loads_discordant", // caso E y D2: las cargas no concuerdan en D5 o D10.
  "third_party_undeclared", // caso I: tercero no reconocido y no declarado como seguimiento.
  "cookie_policy_located_unread", // caso J: política localizada pero no leída.
] as const;
export type ConsentStageMotive = (typeof CONSENT_STAGE_MOTIVES)[number];

/**
 * Resultado de la etapa. `detail` solo se usa en `observation_truncated` (límite que truncó) y `observation_failed`
 * (código de fallo); en el resto es `null`. No hay valor por defecto para un motivo fuera de la lista.
 */
export type ConsentStageDecision = {
  readonly status: ConsentStageStatus;
  readonly motive: ConsentStageMotive;
  readonly detail: PublicAuditV2NoticeTruncationReason | PublicAuditV2BrowserFailureCode | null;
};
