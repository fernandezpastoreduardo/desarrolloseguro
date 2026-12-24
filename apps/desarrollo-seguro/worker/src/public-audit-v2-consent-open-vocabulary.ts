import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-locator.js";

/*
 * Vocabulario de apertura de opciones de consentimiento (clase `configure` del dictamen #13, secciones 2.b y 3.b, y
 * sección 15.1 de `public-audit-v2-consent-not-applicable.md`). Lista cerrada, literal. Solo se usa para abrir un panel
 * de opciones antes del rechazo de segundo nivel. Cambiar la lista exige decisión expresa y revisión jurídica.
 */
export const PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES = [
  "Configurar",
  "Configurar cookies",
  "Configurar las cookies",
  "Configuración de cookies",
  "Personalizar",
  "Gestionar cookies",
  "Gestionar las cookies",
  "Gestionar consentimiento",
  "Ajustes",
  "Settings",
  "Preferencias",
  "Cookie settings",
  "Privacy settings",
  "Manage preferences",
  "Customize",
  "Configure cookies",
  "Manage cookies",
] as const;

const OPEN_NORMALIZED = new Set(PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES.map(normalizePublicAuditV2ControlName));

/** Verdadero si el nombre normalizado está en la lista cerrada de apertura. Comparación exacta, sin coincidencias parciales. */
export function isOpenConsentOptionsName(name: string): boolean {
  return OPEN_NORMALIZED.has(normalizePublicAuditV2ControlName(name));
}
