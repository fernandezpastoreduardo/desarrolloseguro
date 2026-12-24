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

/** Categoría de un encabezado o etiqueta que coincide exactamente con un sinónimo de R1; `null` si no coincide. */
export function categoryOfLabel(label: string): PolicyCookieCategory | null {
  return LABEL_TO_CATEGORY.get(normalizeLabel(label)) ?? null;
}

/**
 * Grupo técnico o necesario (decisión del desarrollador, 2026-12-24, opción A). No es una categoría de R1: sus nombres no
 * producen no exención. Solo se conservan como `technicalNames` para la correspondencia Q6 de la etapa de consentimiento.
 */
const TECHNICAL_LABELS: ReadonlySet<string> = new Set(
  [
    "técnica",
    "técnicas",
    "necesaria",
    "necesarias",
    "estrictamente necesaria",
    "imprescindible",
    "funcional",
    "preferencias",
    "personalización",
    "seguridad",
    "sesión",
    "consentimiento",
    "gestión del CMP",
  ].map(normalizeLabel),
);

/** True si la etiqueta coincide exactamente con un sinónimo del grupo técnico o necesario. */
export function isTechnicalLabel(label: string): boolean {
  return TECHNICAL_LABELS.has(normalizeLabel(label));
}
