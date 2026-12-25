import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-locator.js";
import { OPEN_TRANSLATIONS } from "./public-audit-v2-consent-translations.js";

/*
 * Vocabulario de apertura de opciones de consentimiento del segundo nivel (dictamen 39, §4; dictamen #13, secciones 2.b
 * y 3.b). Lista cerrada, literal. Solo se usa para abrir un panel de opciones antes del rechazo, y únicamente dentro de un
 * contenedor de consentimiento (criterio Q13, en `public-audit-v2-consent-opener.ts`). Cambiar la lista exige decisión
 * expresa y revisión jurídica.
 *
 * «Guardar preferencias» NO está aquí: es la confirmación tras modificar opciones, no una apertura.
 */
export const PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES = [
  "Configurar",
  "Personalizar",
  "Gestionar cookies",
  "Gestionar preferencias",
  "Preferencias",
  "Ajustes de privacidad",
  "Configuración de privacidad",
  "Settings",
  "Manage cookies",
  "Manage preferences",
  "Privacy settings",
  "Customize",
] as const;

/*
 * Lista negativa (dictamen 39, §4): nombres que nunca se tratan como apertura de opciones, ni como aceptar, rechazar o
 * guardar. Solo se consulta en el vocabulario; la apertura se decide únicamente por `PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES`.
 */
export const PUBLIC_AUDIT_V2_OPEN_CONSENT_EXCLUDED_NAMES = [
  "Continuar",
  "Entendido",
  "De acuerdo",
  "OK",
  "Cerrar",
  "Ver más",
  "Más información",
  "Ir a la política",
] as const;

const OPEN_NORMALIZED = new Set(
  [...PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES, ...OPEN_TRANSLATIONS].map(normalizePublicAuditV2ControlName),
);

/** Verdadero si el nombre normalizado está en la lista cerrada de apertura. Comparación exacta, sin coincidencias parciales. */
export function isOpenConsentOptionsName(name: string): boolean {
  return OPEN_NORMALIZED.has(normalizePublicAuditV2ControlName(name));
}
