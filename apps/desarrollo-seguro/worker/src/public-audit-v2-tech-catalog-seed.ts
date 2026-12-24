/**
 * Semilla del catálogo de tecnologías y finalidades (pieza B). Solo contiene entradas con fuente oficial citada en el
 * repositorio. Cambiar esta semilla requiere revisión jurídica y subir `PUBLIC_AUDIT_V2_TECH_CATALOG_VERSION`.
 *
 * Pendientes, sin entrada hasta aportar fuente técnica primaria y revisión jurídica:
 * - Hotjar: separar `_hjCookieTest` y `_hjSessionStorageTest` (comprobación) del seguimiento individualizado (dictamen #6).
 * - Meta (Pixel), TikTok, Microsoft Ads, HubSpot, Adobe Analytics, Yandex Metrica, Criteo y Taboola.
 */
import { createTechCatalog, type TechCatalogBuild } from "./public-audit-v2-tech-catalog.js";
import type { TechCatalogEntry, TechCatalogExclusion } from "./public-audit-v2-tech-catalog-types.js";

export const TECH_CATALOG_SEED_ENTRIES: readonly TechCatalogEntry[] = [
  {
    providerId: "google-analytics",
    product: "Google Analytics 4 (etiqueta JavaScript)",
    storage: {
      type: "cookie",
      // La ayuda oficial de GA4 documenta `_ga` y `_ga_<container-id>` como cookies de primera parte.
      names: ["_ga", "_ga_*"],
    },
    scope: "first_party",
    hostnames: ["google-analytics.com", "analytics.google.com"],
    endpoints: [
      // `/g/collect` del Measurement Protocol de GA4, con el parámetro `cid` de cliente (regla vigente de identificadores).
      { hostname: "google-analytics.com", pathPrefix: "/g/collect" },
      { hostname: "analytics.google.com", pathPrefix: "/g/collect" },
    ],
    // Dictamen 34, B2: la cookie se reconoce solo con contexto de Google Analytics o de Google Tag (gtag/js).
    // No es un contexto la etiqueta de Tag Manager (gtm.js). No se usan los endpoints retirados para confirmarlo.
    contextEvidence: [
      { hostname: "google-analytics.com" },
      { hostname: "analytics.google.com" },
      { hostname: "googletagmanager.com", pathPrefix: "/gtag/js" },
    ],
    purpose: "individualized_tracking",
    purposeDescription: "Medición con identificador de cliente persistente (cookie _ga y parámetro cid del endpoint /g/collect).",
    // No verificado en la lista de proveedores del TCF: no se asigna identificador.
    tcf: { vendorId: null, purposeIds: [] },
    primarySourceUrl: "https://support.google.com/analytics/answer/11397207",
    legalBasis: "No declarado en la fuente primaria.",
    exceptions: [],
    reviewedAt: "2026-12-18",
    ruleVersion: "tech-catalog-rule-v1",
    // Confianza media: la cookie está en la fuente oficial, pero la URL oficial del endpoint aún no está citada en el repo.
    confidence: "medium",
  },
];

/** Tecnologías que el catálogo no evalúa, con su motivo. Su presencia no produce finalidad ni candidato. */
export const TECH_CATALOG_EXCLUSIONS: readonly TechCatalogExclusion[] = [
  {
    product: "Google Tag Manager",
    reason: "Contenedor de etiquetas: no atribuye finalidad por su presencia (dictamen #6).",
  },
  {
    product: "Matomo Cloud",
    reason: "Exclusión prudencial del dictamen #6, pendiente de decisión (pregunta abierta 3).",
  },
];

/** Resultado de construir el catálogo con la semilla. Debe ser `ok` en todas las ejecuciones. */
export const TECH_CATALOG_SEED_BUILD: TechCatalogBuild = createTechCatalog(TECH_CATALOG_SEED_ENTRIES);
