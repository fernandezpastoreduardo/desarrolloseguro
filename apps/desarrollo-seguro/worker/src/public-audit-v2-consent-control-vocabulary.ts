/**
 * Vocabulario cerrado de los controles de consentimiento del detector (NA2 y NA2b, spec
 * `public-audit-v2-consent-not-applicable.md`, sección 15; dictamen #13, sección 2 y dictamen #14, sección 3). El de «rechazar» vive en
 * `public-audit-v2-consent-reject-vocabulary.ts`.
 *
 * Clases y uso:
 * - `accept`, `reject`, `configure`, `save_preferences`, `informational` y `dismiss` exigen contexto de consentimiento
 *   aportado por el llamador (dictamen #14, 14.1). Sin contexto no se clasifican: el detector los cuenta aparte.
 * - `accept`, `configure` y `reject` cuentan como control de consentimiento (con contexto).
 * - `save_preferences` cuenta como mecanismo de consentimiento presente aunque no tenga aceptar, rechazar ni configurar.
 * - `ambiguous` no cuenta salvo corroboración contextual del llamador. El motor nunca pulsa un control ambiguo.
 * - `informational` y `dismiss` no cuentan: un control que solo cierra o informa de un aviso no es de consentimiento
 *   (decisión del desarrollador, 2026-12-21, U4).
 *
 * Los nombres de «guardar preferencias» del dictamen #13 eran propuesta; el dictamen #14 (14.2) aprueba el vocabulario
 * actual. Cambiar cualquier lista exige decisión expresa.
 */

import {
  ACCEPT_TRANSLATIONS,
  CONFIGURE_TRANSLATIONS,
  SAVE_PREFERENCES_TRANSLATIONS,
  AMBIGUOUS_TRANSLATIONS,
  INFORMATIONAL_TRANSLATIONS,
  DISMISS_TRANSLATIONS,
} from "./public-audit-v2-consent-translations.js";

/** Estados del panel de preferencias para un control de guardar (dictamen #13, 2.c). */
export const PUBLIC_AUDIT_V2_SAVE_CATEGORY_STATES = [
  "all_off", // todas las categorías opcionales desactivadas: confirmación potencial de rechazo.
  "some_on", // algunas categorías seleccionadas expresamente: confirmación potencial de consentimiento parcial.
  "all_on", // todas las categorías seleccionadas expresamente: confirmación potencial de consentimiento general.
  "defaults_on_or_unknown", // categorías activadas por defecto o estado desconocido: indeterminado.
  "non_cookie", // preferencias ajenas a las cookies: no es control de consentimiento.
] as const;
export type PublicAuditV2SaveCategoryState = (typeof PUBLIC_AUDIT_V2_SAVE_CATEGORY_STATES)[number];

/**
 * Controles que aceptan el consentimiento (acción afirmativa posible). Exigen contexto de consentimiento. Los nombres que no
 * aparecen en la lista aprobada del dictamen #13 están marcados como pendientes de confirmar por el abogado.
 */
export const PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES = [
  // es
  "Aceptar",
  "Aceptar todo",
  "Aceptar todas",
  "Aceptar todas las cookies",
  "Aceptar cookies",
  "Acepto",
  "Acepto todas las cookies",
  "Aceptar y continuar",
  "Permitir todas",
  "Permitir todas las cookies",
  "Permitir cookies",
  "Consentir",
  // en
  "Accept",
  "Accept all",
  "Accept all cookies",
  "Accept cookies",
  "Accept and continue",
  "I accept",
  "Allow all",
  "Allow all cookies",
  "Allow cookies",
  ...ACCEPT_TRANSLATIONS,
] as const;

/** Controles que abren un mecanismo de elección de consentimiento. Exigen contexto de consentimiento del llamador. */
export const PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES = [
  // es
  "Configurar",
  "Configurar cookies",
  "Configurar las cookies",
  "Configurar preferencias",
  "Configuración de cookies",
  "Gestionar cookies",
  "Gestionar las cookies",
  "Gestionar preferencias",
  "Gestionar consentimiento",
  "Administrar cookies",
  "Personalizar",
  "Personalizar cookies",
  "Preferencias",
  "Preferencias de cookies",
  "Ajustes",
  "Ajustes de cookies",
  "Privacy settings",
  // en
  "Configure",
  "Cookie settings",
  "Cookie preferences",
  "Configure cookies",
  "Manage cookies",
  "Manage preferences",
  "Manage settings",
  "Customize",
  "Customise",
  "Settings",
  ...CONFIGURE_TRANSLATIONS,
] as const;

/**
 * Controles que confirman el estado del panel de preferencias (clase `save_preferences` o `ambiguous` según el estado).
 * Vocabulario aprobado por el abogado (dictamen #14, 14.2). Exigen contexto de consentimiento.
 */
export const PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES = [
  // es
  "Guardar preferencias",
  "Guardar configuración",
  "Guardar selección",
  "Confirmar selección",
  // en
  "Save preferences",
  "Save settings",
  "Save choices",
  "Confirm choices",
  ...SAVE_PREFERENCES_TRANSLATIONS,
] as const;

/** Textos que no bastan por sí solos para decidir: el motor no los pulsa y solo cuentan con corroboración. */
export const PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES = [
  // es
  "De acuerdo",
  "OK",
  ...AMBIGUOUS_TRANSLATIONS,
] as const;

/** Textos que solo informan o confirman lectura de un aviso. No cuentan como control. */
export const PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES = [
  // es
  "Entendido",
  "Continuar navegando",
  ...INFORMATIONAL_TRANSLATIONS,
] as const;

/** Textos que solo cierran un aviso. No cuentan como control. */
export const PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES = [
  // es
  "Cerrar",
  ...DISMISS_TRANSLATIONS,
] as const;
