/**
 * Categorías cerradas de cookies no exentas (E4 de agentic-guidelines/desarrollo-seguro/public-audit-v2-no-notice-cookies.md).
 *
 * Cuentan como seguimiento las categorías del catálogo de rastreadores que se instalan en la carga:
 * analítica (`analytics`), publicidad (`advertising`), mapas de calor (`heatmap`, decisión del desarrollador, 2026-12-21)
 * y redes sociales (`social`, corrección del desarrollador, 2026-12-21).
 *
 * Criterio de redes sociales: una cookie social cuenta solo si está presente en la carga limpia. Un botón de compartir
 * que no instala cookies hasta el clic no genera cookies en la carga y no cuenta. Ese criterio lo aplica la captura
 * (T2) al observar la carga; este módulo solo clasifica las cookies que recibe.
 */
import type { PrivacyTrackerCategory } from "./privacy-tracker-catalog-types.js";

export const NON_EXEMPT_COOKIE_CATEGORIES = ["analytics", "advertising", "heatmap", "social"] as const;
export type NonExemptCookieCategory = (typeof NON_EXEMPT_COOKIE_CATEGORIES)[number];

const COUNTED_CATEGORIES: Readonly<Partial<Record<PrivacyTrackerCategory, NonExemptCookieCategory>>> = Object.freeze({
  analytics: "analytics",
  advertising: "advertising",
  heatmap: "heatmap",
  social: "social",
});

/** Categoría de cookie no exenta de una categoría del catálogo de rastreadores; `null` si no cuenta. */
export function nonExemptCategoryOf(category: PrivacyTrackerCategory): NonExemptCookieCategory | null {
  return COUNTED_CATEGORIES[category] ?? null;
}
