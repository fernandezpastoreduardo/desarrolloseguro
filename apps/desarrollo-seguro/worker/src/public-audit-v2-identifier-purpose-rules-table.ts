/**
 * Catálogo versionado de finalidad de identificadores y de tecnología por petición (spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md,
 * sección «Finalidad no exenta por proveedor, endpoint y parámetro»).
 *
 * Solo datos. Dos tablas cerradas:
 * - `IDENTIFIER_PURPOSE_RULES`: parámetros identificadores con finalidad `tracking` (no exenta). Vacía: el dictamen 32
 *   (2026-12-24) retiró como reglas activas `/g/collect` y `/collect` con `cid` de Google Analytics.
 * - `REQUEST_TECHNOLOGY_RULES`: peticiones con endpoint documentado. Nunca generan hallazgo ni finalidad por sí solas.
 *
 * Todo lo demás es `undetermined` en la lógica de `public-audit-v2-identifier-purpose-rules.ts`.
 * Solo se incluye lo que documenta una fuente oficial del proveedor. Cambiar esta tabla requiere revisión jurídica y
 * actualizar la versión.
 */

/** Versión de la tabla. Cambiarla cuando cambie cualquier entrada. */
export const IDENTIFIER_PURPOSE_RULES_VERSION = "identifier-purpose-rules-v2";

export type IdentifierPurposeRule = {
  /** Identificador del proveedor en el catálogo curado. */
  providerId: string;
  /**
   * Hosts en minúsculas. Coincide el host exacto o cualquier subdominio de él por sufijo de dominio completo
   * (`www.google-analytics.com` sí; `evilgoogle-analytics.com` no).
   */
  hostnames: readonly string[];
  /** Prefijo de ruta en minúsculas. Coincide la ruta exacta o cualquier ruta que empiece por `pathPrefix` + `/`. */
  pathPrefix: string;
  /** Nombres de parámetro en minúsculas. Coincidencia exacta. */
  paramNames: readonly string[];
  purpose: "tracking";
};

/** Parámetros identificadores con finalidad no exenta. Vacía hasta contar con fuente oficial que la justifique. */
export const IDENTIFIER_PURPOSE_RULES: readonly IdentifierPurposeRule[] = [];

/** Parámetro de consulta exigido por una regla de tecnología. */
export type RequiredQueryParam = {
  /** Nombre en minúsculas, coincidencia exacta. */
  name: string;
  /** Expresión regular que debe cumplir el valor completo (sin distinguir mayúsculas), si la fuente documenta su forma. */
  valuePattern?: string;
};

/**
 * Regla de tecnología por petición. Coincide host (sufijo de dominio completo), ruta (por segmentos) y todos los
 * parámetros exigidos. Ninguna regla atribuye finalidad jurídica, ni acredita falta de consentimiento, ni genera
 * hallazgo por sí sola.
 * - `probable_technology`: tecnología probable según documentación oficial.
 * - `inconclusive`: el endpoint no basta para identificar la tecnología.
 * `active: false` deja la regla documentada pero sin aplicar (pendiente de cumplir todas sus condiciones).
 */
export type RequestTechnologyRule = {
  providerId: string;
  hostnames: readonly string[];
  pathPrefix: string;
  requiredQueryParams: readonly RequiredQueryParam[];
  level: "probable_technology" | "inconclusive";
  active: boolean;
  /** Literal interno de registro. */
  registration: string;
};

const GOOGLE_ANALYTICS_HOSTS = ["google-analytics.com", "analytics.google.com"] as const;

export const REQUEST_TECHNOLOGY_RULES: readonly RequestTechnologyRule[] = [
  {
    // Fuentes (consultadas 2026-12-24): developers.google.com/analytics/devguides/collection/protocol/ga4/reference
    // y developers.google.com/analytics/devguides/collection/protocol/ga4/verify-implementation.
    // Inactiva: la condición «observación anterior a cualquier elección» no está verificada en el registro de peticiones
    // (no hay fase etiquetada en cada petición) y la corroboración con el script no es posible con la captura actual.
    providerId: "google-analytics",
    hostnames: GOOGLE_ANALYTICS_HOSTS,
    pathPrefix: "/mp/collect",
    requiredQueryParams: [{ name: "measurement_id", valuePattern: "^G-[A-Z0-9]+$" }],
    level: "probable_technology",
    active: false,
    registration: "Petición compatible con Google Analytics 4 Measurement Protocol observada en el endpoint documentado por Google.",
  },
  {
    // `/collect` con `cid`: retirado del catálogo activo por el dictamen 32 (2026-12-24). Se registra sin atribuir proveedor
    // ni finalidad, y solo sirve de literal cuando el informe afecta a la atribución sin afectar a la nota.
    providerId: "google-analytics",
    hostnames: GOOGLE_ANALYTICS_HOSTS,
    pathPrefix: "/collect",
    requiredQueryParams: [{ name: "cid" }],
    level: "inconclusive",
    active: true,
    registration: "Tecnología de analítica no identificada de forma concluyente.",
  },
];
