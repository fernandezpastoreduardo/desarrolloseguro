/**
 * Categorías cerradas de no exención de la política de cookies (R1 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookie-policy-evidence.md).
 *
 * Los grupos de sinónimos son los escritos en la especificación. No se amplían sin decisión del
 * desarrollador: cualquier otra declaración (técnica, funcional, necesaria o no listada) se ignora.
 */
import { normalizeLabel } from "./public-audit-v2-cookie-policy-text.js";

export const POLICY_COOKIE_CATEGORIES = ["analytics", "advertising", "tracking", "heatmap", "social"] as const;
export type PolicyCookieCategory = (typeof POLICY_COOKIE_CATEGORIES)[number];

const SYNONYMS: Readonly<Record<PolicyCookieCategory, readonly string[]>> = Object.freeze({
  analytics: ["analítica", "estadística", "medición"],
  advertising: ["publicidad", "marketing", "personalización de anuncios", "rendimiento publicitario"],
  tracking: ["seguimiento"],
  heatmap: ["mapa de calor", "mapas de calor"],
  social: ["redes sociales"],
});

const LABEL_TO_CATEGORY: ReadonlyMap<string, PolicyCookieCategory> = new Map(
  POLICY_COOKIE_CATEGORIES.flatMap((category) =>
    SYNONYMS[category].map((synonym): [string, PolicyCookieCategory] => [normalizeLabel(synonym), category]),
  ),
);

/**
 * Finalidades que el sitio puede declarar y que no son de R1 (CLAVES). Se atribuyen al sitio («según la información
 * publicada por el titular»): no se verifican, no eximen y no cambian el cruce de R1.
 */
export const STATED_PURPOSES = ["technical", "preferences"] as const;
export type StatedPurpose = (typeof STATED_PURPOSES)[number];

const STATED_SYNONYMS: Readonly<Record<StatedPurpose, readonly string[]>> = Object.freeze({
  technical: [
    "técnica", "técnicas", "cookies técnicas", "necesaria", "necesarias", "cookies necesarias",
    "estrictamente necesaria", "estrictamente necesarias", "cookies estrictamente necesarias", "esencial", "esenciales",
    // Lista mínima del dictamen 34, C1. «preferencias» tiene su propia finalidad.
    "imprescindible", "funcional", "personalización", "seguridad", "sesión", "consentimiento", "gestión del CMP",
  ],
  preferences: ["preferencias", "cookies de preferencias"],
});

const LABEL_TO_STATED: ReadonlyMap<string, StatedPurpose> = new Map(
  STATED_PURPOSES.flatMap((purpose) =>
    STATED_SYNONYMS[purpose].map((synonym): [string, StatedPurpose] => [normalizeLabel(synonym), purpose]),
  ),
);

export function statedPurposeOfLabel(label: string): StatedPurpose | null {
  return LABEL_TO_STATED.get(normalizeLabel(label)) ?? null;
}

/** Categoría de un encabezado o etiqueta que coincide exactamente con un sinónimo de R1; `null` si no coincide. */
export function categoryOfLabel(label: string): PolicyCookieCategory | null {
  return LABEL_TO_CATEGORY.get(normalizeLabel(label)) ?? null;
}
