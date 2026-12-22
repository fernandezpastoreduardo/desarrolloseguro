/**
 * Etiquetas cerradas que sustituyen los marcadores `[categoría declarada]` y `[categoría]` de los textos
 * publicables. Son las primeras palabras de cada grupo de sinónimos de R1 en
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookie-policy-evidence.md. Cualquier cambio requiere decisión
 * del desarrollador y revisión jurídica.
 */
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";

export const COOKIE_CATEGORY_LABELS: Readonly<Record<PolicyCookieCategory, string>> = Object.freeze({
  analytics: "analítica",
  advertising: "publicidad",
  tracking: "seguimiento",
  heatmap: "mapa de calor",
  social: "redes sociales",
});
