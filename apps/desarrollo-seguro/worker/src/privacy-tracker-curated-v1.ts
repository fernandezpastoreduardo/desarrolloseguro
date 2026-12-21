import type { PrivacyTrackerCuratedEntry } from "./privacy-tracker-catalog-types.js";

/**
 * Curación propia v1 (2026-12-16): proveedores frecuentes en sitios españoles.
 * Ampliación 2026-12-21: proveedores de redes sociales (categoría `social`, al final del array).
 * Cada `sourceUrl` se comprobó accesible desde el repositorio. Los hostnames son endpoints de referencia
 * del proveedor. Un `cookieNames` vacío significa que no se ha verificado un nombre en la fuente oficial.
 *
 * Criterio de reconocimiento: que un nombre de cookie o un host coincida con esta curación NO prueba que el
 * proveedor reciba datos ni que el sitio los transmita. Los nombres se reconocen solo si son propios del proveedor.
 * Un nombre genérico o compartido con instalaciones autoalojadas (p. ej. `_pk_*` de Matomo, que también usa
 * Matomo autoalojado) no se declara como primera parte: el proveedor queda reconocido solo por sus hosts.
 * Los dominios de plugins sociales (p. ej. `www.facebook.com`) tampoco se incluyen en un proveedor de píxel.
 */
export const PRIVACY_TRACKER_CURATED_V1: readonly PrivacyTrackerCuratedEntry[] = [
  {
    // La ayuda oficial de GA4 declara que sus etiquetas JavaScript usan "first-party cookies" y documenta `_ga` y
    // `_ga_<container-id>`. Las cookies adicionales de la vinculación con Google Ads no se nombran en esa página.
    providerId: "google-analytics",
    provider: "Google Analytics",
    category: "analytics",
    hostnames: ["google-analytics.com", "analytics.google.com"],
    cookieNames: ["_ga", "_ga_*"],
    firstPartyNames: ["_ga", "_ga_*"],
    sourceUrl: "https://support.google.com/analytics/answer/11397207",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "google-tag-manager",
    provider: "Google Tag Manager",
    category: "analytics",
    hostnames: ["googletagmanager.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://developers.google.com/tag-platform/tag-manager",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "google-ads",
    provider: "Google Ads",
    category: "advertising",
    hostnames: ["doubleclick.net", "googleadservices.com", "googlesyndication.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://developers.google.com/google-ads/api/docs/conversions/overview",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "meta-pixel",
    provider: "Meta Pixel",
    category: "advertising",
    hostnames: ["connect.facebook.net", "facebook.net"],
    cookieNames: ["_fbp"],
    firstPartyNames: ["_fbp"],
    sourceUrl: "https://developers.facebook.com/documentation/ads-commerce/conversions-api/parameters/fbp-and-fbc",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "tiktok-pixel",
    provider: "TikTok Pixel",
    category: "advertising",
    hostnames: ["analytics.tiktok.com"],
    cookieNames: ["_ttp", "ttcsid_*", "ttclid"],
    firstPartyNames: ["_ttp", "ttcsid_*", "ttclid"],
    sourceUrl: "https://ads.tiktok.com/help/article/using-cookies-with-tiktok-pixel",
    reviewedAt: "2026-12-16",
  },
  {
    // Hosts literales de la guía oficial: script `static.ads-twitter.com/uwt.js` y la nota CSP que pide permitir
    // "ads-twitter.com", "ads-api.twitter.com" y "analytics.twitter.com". No se incluyen `platform.twitter.com`
    // ni `t.co`: también sirven embeds y enlaces. La guía menciona una "first-party cookie" para `twclid` sin
    // documentar su nombre literal, así que no se registran cookies.
    providerId: "x-pixel",
    provider: "X Pixel",
    category: "advertising",
    hostnames: ["ads-twitter.com", "ads-api.twitter.com", "analytics.twitter.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://help.x.com/en/business-and-advertising/conversion-tracking-for-websites",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "linkedin-insight",
    provider: "LinkedIn Insight Tag",
    category: "advertising",
    hostnames: ["px.ads.linkedin.com", "snap.licdn.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://www.linkedin.com/help/lms/answer/a427660",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "microsoft-clarity",
    provider: "Microsoft Clarity",
    category: "heatmap",
    hostnames: ["clarity.ms"],
    cookieNames: ["_clck", "_clsk", "CLID"],
    firstPartyNames: ["_clck", "_clsk"],
    sourceUrl: "https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-cookies",
    reviewedAt: "2026-12-16",
  },
  {
    // Hosts: plantilla CSP oficial (https://help.hotjar.com/hc/en-us/articles/36820026388881-Content-Security-Policies),
    // que declara *.hotjar.com y *.hotjar.io. Cookies: la fuente afirma que todas son de primera parte.
    providerId: "hotjar",
    provider: "Hotjar",
    category: "heatmap",
    hostnames: ["hotjar.com", "hotjar.io"],
    cookieNames: [
      "_hjSessionUser_*",
      "_hjSession_*",
      "_hjHasCachedUserAttributes",
      "_hjUserAttributesHash",
      "_hjCookieTest",
      "_hjLocalStorageTest",
      "_hjSessionStorageTest",
      "_hjTLDTest",
      "_hjClosedSurveyInvites",
      "_hjDonePolls",
      "_hjMinimizedPolls",
    ],
    firstPartyNames: [
      "_hjSessionUser_*",
      "_hjSession_*",
      "_hjHasCachedUserAttributes",
      "_hjUserAttributesHash",
      "_hjCookieTest",
      "_hjLocalStorageTest",
      "_hjSessionStorageTest",
      "_hjTLDTest",
      "_hjClosedSurveyInvites",
      "_hjDonePolls",
      "_hjMinimizedPolls",
    ],
    sourceUrl: "https://help.hotjar.com/hc/en-us/articles/36819973371409-Cookies-Set-by-the-Hotjar-Tracking-Code",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "matomo-cloud",
    provider: "Matomo Cloud",
    category: "analytics",
    hostnames: ["matomo.cloud"],
    cookieNames: ["_pk_id*", "_pk_ses*", "_pk_ref*"],
    firstPartyNames: [],
    sourceUrl: "https://matomo.org/faq/general/faq_146/",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "hubspot",
    provider: "HubSpot",
    category: "analytics",
    hostnames: ["js.hs-scripts.com", "js.hs-analytics.net", "track.hubspot.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://legal.hubspot.com/cookie-policy",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "pinterest-tag",
    provider: "Pinterest Tag",
    category: "advertising",
    hostnames: ["ct.pinterest.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://help.pinterest.com/en/business/article/track-conversions-with-pinterest-tag",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "criteo",
    provider: "Criteo",
    category: "advertising",
    hostnames: ["criteo.com", "criteo.net"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://www.criteo.com/privacy/",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "taboola",
    provider: "Taboola",
    category: "advertising",
    hostnames: ["cdn.taboola.com", "trc.taboola.com", "log.taboola.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://policies.taboola.com/privacy-policy/",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "outbrain",
    provider: "Outbrain",
    category: "advertising",
    hostnames: ["amplify.outbrain.com", "log.outbrain.com", "widgets.outbrain.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://www.outbrain.com/privacy/",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "adobe-analytics",
    provider: "Adobe Analytics",
    category: "analytics",
    hostnames: ["omtrdc.net", "demdex.net"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://experienceleague.adobe.com/en/docs/analytics/implementation/vars/config-vars/visitorid",
    reviewedAt: "2026-12-16",
  },
  {
    providerId: "yandex-metrica",
    provider: "Yandex Metrica",
    category: "analytics",
    hostnames: ["mc.yandex.ru", "mc.yandex.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://yandex.com/legal/metrica_agreement/en/",
    reviewedAt: "2026-12-16",
  },
  {
    // Ampliación social (2026-12-21). Cookies: tabla oficial de cookies de LinkedIn. Se incluyen solo las que la tabla
    // sitúa en contexto de terceros/seguridad y que identifican el navegador o la cuenta (bcookie, bscookie, lidc).
    // Se excluye `lang` (preferencia de idioma). `li_sugr`, `UserMatchHistory`, `AnalyticsSyncHistory` y `ln_or` son de
    // publicidad o analítica de LinkedIn; no se registran aquí para no mezclar categorías en un proveedor social.
    providerId: "linkedin-social",
    provider: "LinkedIn",
    category: "social",
    hostnames: ["linkedin.com"],
    cookieNames: ["bcookie", "bscookie", "lidc"],
    firstPartyNames: [],
    sourceUrl: "https://www.linkedin.com/legal/l/cookie-table",
    reviewedAt: "2026-12-21",
  },
  {
    // Ampliación social (2026-12-21). Cookies: política oficial de cookies de TikTok, que declara `ttwid` (seguridad y
    // analítica) y `ttp` (anuncios personalizados). No se incluyen `sid_tt`, `default_lang`, `locale` ni
    // `security_verification_ticket` (funcionales o de seguridad), ni `fbp` (cookie de Meta ya cubierta por su entrada).
    // `tt_csrf_token`, `tt_chain_token`, `msToken`, `odin_tt`, `tt_sessionid` y `ttcsid` no aparecen en esa política.
    // El host `tiktok.com` es el dominio de la propia política oficial; no hay doc que nombre el dominio de la cookie.
    providerId: "tiktok-social",
    provider: "TikTok",
    category: "social",
    hostnames: ["tiktok.com"],
    cookieNames: ["ttwid", "ttp"],
    firstPartyNames: [],
    sourceUrl: "https://www.tiktok.com/legal/page/global/cookie-policy/en",
    reviewedAt: "2026-12-21",
  },
  {
    // Ampliación social (2026-12-21). Host: la documentación oficial de incrustación usa `https://www.youtube.com/embed/`.
    // Nombres: página oficial de Google "Tipos de cookies" que las asocia a YouTube. Se incluyen las que su finalidad
    // declarada es analítica o personalización (`VISITOR_INFO1_LIVE`, `__Secure-YENID`, `__Secure-ROLLOUT_TOKEN`).
    // Se excluyen las de finalidad funcional o antispam (`PREF`, `YSC`, `__Secure-YEC`, `AEC`) y `__Secure-YNID`
    // (la página declara solo función de servicio). `NID` no se vincula a YouTube en esa página; `CONSENT` no aparece.
    // `youtube-nocookie.com` no figura en la documentación oficial consultada, así que no se declara.
    providerId: "youtube-embed",
    provider: "YouTube",
    category: "social",
    hostnames: ["youtube.com"],
    cookieNames: ["VISITOR_INFO1_LIVE", "__Secure-YENID", "__Secure-ROLLOUT_TOKEN"],
    firstPartyNames: [],
    sourceUrl: "https://policies.google.com/technologies/types",
    reviewedAt: "2026-12-21",
  },
  {
    // Ampliación social (2026-12-21). Cookies: aviso de privacidad oficial de ShareThis, tabla de cookies con `_stid`
    // (1 año) y `_stidv` (10 años). `__stid` no aparece en esa fuente y no se registra. El host es el dominio de
    // ShareThis que declara su aviso; no se ha verificado el dominio exacto donde se fijan las cookies.
    providerId: "sharethis",
    provider: "ShareThis",
    category: "social",
    hostnames: ["sharethis.com"],
    cookieNames: ["_stid", "_stidv"],
    firstPartyNames: [],
    sourceUrl: "https://sharethis.com/privacy/",
    reviewedAt: "2026-12-21",
  },
];
