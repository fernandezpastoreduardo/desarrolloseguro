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
    // Endpoints retirados del catálogo confirmado (dictamen 32, 2026-12-24): `/g/collect` queda indeterminado y no
    // identifica la tecnología. La cookie `_ga` sigue siendo la entrada de la tecnología.
    endpoints: [],
    // Dictamen 34, B2, y dictamen 35 p.3. Directo: google-analytics.com, sus subdominios y analytics.google.com.
    // Auxiliar: googletagmanager.com y www.googletagmanager.com con /gtag/js; solo corroboran junto a la cookie _ga.
    // No se usan los endpoints retirados para confirmarlo. gtm.js no es contexto.
    contextEvidence: [
      { hostname: "google-analytics.com", role: "direct" },
      { hostname: "analytics.google.com", role: "direct" },
      { hostname: "googletagmanager.com", pathPrefix: "/gtag/js", role: "auxiliary" },
      { hostname: "www.googletagmanager.com", pathPrefix: "/gtag/js", role: "auxiliary" },
    ],
    purpose: "individualized_tracking",
    purposeDescription: "Medición con identificador de cliente persistente (cookie _ga de primera parte).",
    // No verificado en la lista de proveedores del TCF: no se asigna identificador.
    tcf: { vendorId: null, purposeIds: [] },
    primarySourceUrl: "https://support.google.com/analytics/answer/11397207",
    legalBasis: "No declarado en la fuente primaria.",
    exceptions: [],
    reviewedAt: "2026-12-18",
    ruleVersion: "tech-catalog-rule-v1",
    // Confianza media: la cookie está en la fuente oficial; ningún endpoint de Google Analytics se considera confirmado.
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
