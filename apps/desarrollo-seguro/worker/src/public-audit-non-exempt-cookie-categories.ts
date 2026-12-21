/**
 * Categorías cerradas de cookies no exentas (E4 de agentic-guidelines/desarrollo-seguro/public-audit-v2-no-notice-cookies.md).
 *
 * Solo cuentan las categorías del catálogo de rastreadores que la especificación enumera: analítica (`analytics`) y
 * publicidad (`advertising`). Las categorías `heatmap` y `social` del catálogo no entran aquí: la especificación no
 * las incluye y el recuento de una infracción acreditada no debe ampliarse por inferencia (norma 10 de AGENTS.md).
 */
import type { PrivacyTrackerCategory } from "./privacy-tracker-catalog-types.js";

export const NON_EXEMPT_COOKIE_CATEGORIES = ["analytics", "advertising"] as const;
export type NonExemptCookieCategory = (typeof NON_EXEMPT_COOKIE_CATEGORIES)[number];

const COUNTED_CATEGORIES: Readonly<Partial<Record<PrivacyTrackerCategory, NonExemptCookieCategory>>> = Object.freeze({
  analytics: "analytics",
  advertising: "advertising",
});

/** Categoría de cookie no exenta de una categoría del catálogo de rastreadores; `null` si no cuenta. */
export function nonExemptCategoryOf(category: PrivacyTrackerCategory): NonExemptCookieCategory | null {
  return COUNTED_CATEGORIES[category] ?? null;
}
