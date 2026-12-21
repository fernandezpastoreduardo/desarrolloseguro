/**
 * Vocabulario cerrado de controles de consentimiento para «aceptar» y «configurar» (NA2, spec
 * `public-audit-v2-consent-not-applicable.md`). El de «rechazar» vive en `public-audit-v2-consent-reject-vocabulary.ts`.
 *
 * Fuera a propósito: «Entendido», «Cerrar», «OK», «Continuar navegando» y «Guardar preferencias». Un control que solo
 * cierra un aviso informativo no es un control de consentimiento (decisión del desarrollador, 2026-12-21, U4; dictamen
 * #12, 4.a), y «Guardar preferencias» depende del estado de los controles de su panel. Cambiar esta lista exige decisión
 * expresa.
 */

/** Controles que aceptan el consentimiento (acción afirmativa posible). */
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
] as const;

/** Controles que abren un mecanismo de elección de consentimiento. */
export const PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES = [
  // es
  "Configurar",
  "Configurar cookies",
  "Configurar las cookies",
  "Configurar preferencias",
  "Gestionar cookies",
  "Gestionar preferencias",
  "Administrar cookies",
  "Personalizar",
  "Personalizar cookies",
  "Preferencias de cookies",
  "Ajustes de cookies",
  // en
  "Configure",
  "Cookie settings",
  "Cookie preferences",
  "Manage cookies",
  "Manage preferences",
  "Manage settings",
  "Customize",
  "Customise",
] as const;
