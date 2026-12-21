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
 * Declaración de una cookie o clave no reconocida por el catálogo, según la política del sitio (dictamen #12, sección 1 y
 * sección 3.b). `undeclared`: no aparece en la política. `declared_technical`: la política la declara técnica o necesaria
 * (no exime). `declared_tracking`: la política la declara en analítica, publicidad, seguimiento, mapa de calor o redes
 * sociales (indicio cualificado de finalidad no exenta).
 */
export const UNRECOGNIZED_KEY_DECLARATIONS = ["undeclared", "declared_technical", "declared_tracking"] as const;
export type UnrecognizedKeyDeclaration = (typeof UNRECOGNIZED_KEY_DECLARATIONS)[number];

/**
 * Estado de la política de cookies del sitio. `read`: localizada y leída. `located_unread`: localizada pero no leída por un
 * motivo cerrado (caso J). `not_located`: no localizada. Una política no localizada no impide «no aplica» (dictamen #11,
 * sección 1 y dictamen #12, sección 4.b): solo cambia la declaración con la que se clasifican las cookies no reconocidas.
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
   * D10 (dictamen #12): cookies y claves no reconocidas por el catálogo, de primera y de tercera parte. El llamador las
   * clasifica por declaración en la política. La distinción propia/tercero (dominio registrable, dictamen #12, sección 3.a)
   * no cambia el resultado y por eso no es entrada de este módulo.
   */
  readonly unrecognizedKeys: ReadonlyArray<{ readonly declaration: UnrecognizedKeyDeclaration }>;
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

/** Estados de la etapa para el módulo NA1. `applicable` solo con flujo normal de cookies o control de consentimiento. */
export const CONSENT_STAGE_STATUSES = ["not_applicable", "applicable", "indeterminate"] as const;
export type ConsentStageStatus = (typeof CONSENT_STAGE_STATUSES)[number];

/** Motivos cerrados. Cada motivo corresponde a una condición D1 a D11 o a un caso de la spec (dictámenes #11 y #12). */
export const CONSENT_STAGE_MOTIVES = [
  "no_unexempt_cookies_two_loads", // no aplica: D1 a D11 cumplidos, sin cookies no exentas ni desconocidas (criterio 1).
  "consent_control_located", // caso A (y B): hay un control de aceptar, rechazar o configurar.
  "unexempt_cookies_normal_flow", // caso D: cookie no exenta reconocida por el catálogo.
  "cookie_policy_not_located", // caso H con cookies no exentas: hallazgo candidato «Información sobre cookies no localizada» (dictamen #11, 11.1).
  "location_not_declared", // D7.
  "clean_profile_not_observed", // D1: perfil no limpio.
  "interaction_observed", // D1: observación con interacción.
  "page_load_incomplete", // D3.
  "observation_truncated", // D3 y D9: truncado por tree, dom, budget o time.
  "observation_failed", // D9: fallo de captura o de lectura.
  "storage_read_incomplete", // D4: lectura de almacenamiento sin marca de completitud.
  "loads_discordant", // caso E y D2: las cargas no concuerdan en D5 o D10.
  "unrecognized_declared_tracking", // indicio: cookie desconocida declarada en seguimiento, analítica o publicidad (dictamen #12, 1.b).
  "unrecognized_undeclared", // cookie desconocida no declarada en la política (dictamen #12, 3.b; caso I).
  "unrecognized_declared_technical", // cookie desconocida declarada técnica o necesaria (dictamen #12, 1.a; no exime).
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
