/**
 * Tipos cerrados de la etapa de consentimiento «no aplica» (spec `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-not-applicable.md`,
 * NA1). Son entradas ya reducidas por el llamador: este módulo no lee páginas, no observa navegadores y no conoce nombres,
 * valores ni dominios de cookies.
 */
import type { PublishedConsentStageNoteV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import type { NonExemptCookieCount } from "./public-audit-non-exempt-cookies-classifier.js";
import type { PublicAuditV2BrowserFailureCode } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2NoticeTruncationReason } from "./public-audit-v2-notice-snapshot.js";
import type { PUBLIC_AUDIT_V2_CAPTURE_LOCATION } from "./public-audit-v2-notice-two-loads-compare.js";

/**
 * Clases de control que devuelve el detector (dictamen #13, sección 2). Solo algunas cuentan para D8; ver
 * `COUNTED_CONSENT_CONTROL_KINDS`.
 * - `ambiguous`: texto que requiere corroboración contextual («De acuerdo», «OK»). No cuenta sin corroboración.
 * - `informational` y `dismiss`: avisos («Entendido», «Continuar navegando», «Cerrar»). Nunca cuentan.
 */
export const CONSENT_CONTROL_CLASSES = [
  "accept",
  "reject",
  "configure",
  "save_preferences",
  "ambiguous",
  "informational",
  "dismiss",
] as const;
export type ConsentControlClass = (typeof CONSENT_CONTROL_CLASSES)[number];

/**
 * Controles que cuentan para D8 sin corroboración: aceptar, rechazar, configurar (con contexto) y guardar preferencias
 * (con estado). Un mecanismo visible de selección y confirmación cuenta aunque no tenga aceptar, rechazar ni configurar
 * (dictamen #13, 2.c).
 */
export const COUNTED_CONSENT_CONTROL_KINDS = ["accept", "reject", "configure", "save_preferences"] as const;
export type ConsentControlKind = (typeof COUNTED_CONSENT_CONTROL_KINDS)[number];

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
 * motivo cerrado (caso J). `not_located`: no localizada. `disabled`: lectura de la política apagada por bandera (sección 9,
 * Q4 de la spec de integración MVP). Una política no localizada no impide «no aplica» (dictamen #11, sección 1 y dictamen
 * #12, sección 4.b): solo cambia la declaración con la que se clasifican las cookies no reconocidas. Con `disabled`,
 * `located_unread` o `not_located`, las cookies no reconocidas se tratan como no declaradas (Q6).
 */
export const COOKIE_POLICY_STATES = ["read", "located_unread", "not_located", "disabled"] as const;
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
  /** `loadHungThirdParty` de la observación: hosts de terceros que no respondieron. Ausente si no hubo tercero colgado. */
  readonly hungThirdPartyHosts?: readonly string[];
  /** D5: recuento de cookies y claves no exentas reconocidas por el catálogo, ya clasificadas (E4). */
  readonly nonExempt: NonExemptCookieCount;
  /**
   * D10 (dictamen #12): cookies y claves no reconocidas por el catálogo, de primera y de tercera parte. El llamador las
   * clasifica por declaración en la política. La distinción propia/tercero (dominio registrable, dictamen #12, sección 3.a)
   * no cambia el resultado y por eso no es entrada de este módulo.
   */
  readonly unrecognizedKeys: ReadonlyArray<{ readonly declaration: UnrecognizedKeyDeclaration }>;
  /** Claves reconocidas con exención no determinada (CLAVES). Ausente si no hay: por sí solas impiden «no aplica». */
  readonly exemptionUndetermined?: true;
  /** Notas publicables de la carga (CLAVES): qué faltó a claves sin reconocer. No cambian la decisión. */
  readonly notes?: readonly PublishedConsentStageNoteV2[];
  /** D8: clases de control localizadas en la carga por el detector. Vacío si no hay ninguna. */
  readonly consentControls: readonly ConsentControlClass[];
  /**
   * D8 (dictamen #14, 14.1): controles de consentimiento localizados sin contexto del llamador. No se clasifican y no
   * cuentan como control; si no hay ningún control con contexto en las cargas, la etapa es no concluyente. `0` si no hay.
   */
  readonly contextlessConsentControls: number;
  /**
   * Corroboración contextual aportada por el llamador para los controles `ambiguous` de esta carga (dictamen #13, 2.a).
   * Con `true`, esos controles cuentan para D8; con `false`, solo pueden dar `indeterminate` si son el único candidato.
   */
  readonly ambiguousCorroborated: boolean;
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
  "ambiguous_consent_control", // control ambiguo sin corroboración como único candidato (dictamen #13, 2.a).
  "consent_control_without_context", // control de consentimiento sin contexto y sin otro con contexto: no concluyente (dictamen #14, 14.1).
  "recognized_exemption_undetermined", // solo quedan claves reconocidas cuya exención no está determinada (reCAPTCHA; CLAVES).
  "third_party_unresponsive", // carga incompleta porque un servicio de tercero no respondió (mac/tercero): etapa concluida, sin ausencias.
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
  /** Solo con `third_party_unresponsive`: hosts (únicos, hasta 5) de las dos cargas. */
  readonly unresponsiveThirdParties?: readonly string[];
};
