/**
 * Catálogo versionado de finalidad de identificadores (spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md,
 * sección «Finalidad no exenta por proveedor, endpoint y parámetro»).
 *
 * Solo datos. Cada entrada es cerrada: un proveedor, unos hosts, un prefijo de ruta, unos nombres de parámetro y la
 * finalidad `tracking`. Una petición solo es de finalidad no exenta si coincide con una entrada de esta tabla.
 * Todo lo demás es `undetermined` en la lógica de `public-audit-v2-identifier-purpose-rules.ts`.
 *
 * Solo se incluye lo que documenta una fuente oficial del proveedor. Proveedores pendientes de fuente oficial
 * (Meta, TikTok, Microsoft Ads, HubSpot, Hotjar, etc.) no tienen entradas: todo su tráfico es `undetermined`.
 * Cambiar esta tabla requiere revisión jurídica y actualizar la versión.
 */

/** Versión de la tabla. Cambiarla cuando cambie cualquier entrada. */
export const IDENTIFIER_PURPOSE_RULES_VERSION = "identifier-purpose-rules-v1";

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

/**
 * Proveedores pendientes de fuente oficial antes de añadir entradas (no implementado; ver wanna-bes.md):
 * Meta (Facebook Pixel), TikTok, Microsoft Ads (UET), HubSpot, Hotjar, Adobe Analytics, Yandex Metrica, Criteo, Taboola y cualquier otro
 * proveedor del catálogo sin documentación oficial revisada.
 */
export const IDENTIFIER_PURPOSE_RULES: readonly IdentifierPurposeRule[] = [
  {
    // Fuente: documentación oficial de Google Analytics (Measurement Protocol, GA4): `/g/collect`, parámetro `cid` (client_id).
    providerId: "google-analytics",
    hostnames: ["google-analytics.com", "analytics.google.com"],
    pathPrefix: "/g/collect",
    paramNames: ["cid"],
    purpose: "tracking",
  },
  {
    // Ruta `/collect` y parámetro `cid` indicados por el desarrollador (2026-12-18). Pendiente: citar la fuente oficial de
    // esta ruta concreta antes de dar la entrada por acreditada.
    providerId: "google-analytics",
    hostnames: ["google-analytics.com", "analytics.google.com"],
    pathPrefix: "/collect",
    paramNames: ["cid"],
    purpose: "tracking",
  },
];
