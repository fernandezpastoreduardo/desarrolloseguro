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
    referenceProvider: "Google Analytics",
    category: "analytics",
    hostnames: ["google-analytics.com", "analytics.google.com"],
    cookieNames: ["_ga", "_ga_*"],
    firstPartyNames: ["_ga", "_ga_*"],
    sourceUrl: "https://support.google.com/analytics/answer/11397207",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "google-tag-manager",
    provider: "Google Tag Manager",
    referenceProvider: "Google Tag Manager",
    category: "analytics",
    hostnames: ["googletagmanager.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://developers.google.com/tag-platform/tag-manager",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "google-ads",
    provider: "Google Ads",
    referenceProvider: "Google Ads",
    category: "advertising",
    hostnames: ["doubleclick.net", "googleadservices.com", "googlesyndication.com"],
    cookieNames: [],
    firstPartyNames: [],
    // Fuente: nombra `doubleclick.net`, `googlesyndication.com` y `googleadservices.com` con uso publicitario.
    sourceUrl: "https://business.safety.google/adscookies/",
    sourceVerifiedAt: "2026-12-25",
    referencePurpose: "advertising",
    referenceDuration: null,
  },
  {
    providerId: "meta-pixel",
    provider: "Meta Pixel",
    referenceProvider: "Meta Pixel",
    category: "advertising",
    hostnames: ["connect.facebook.net", "facebook.net"],
    cookieNames: ["_fbp"],
    firstPartyNames: ["_fbp"],
    sourceUrl: "https://developers.facebook.com/documentation/ads-commerce/conversions-api/parameters/fbp-and-fbc",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "tiktok-pixel",
    provider: "TikTok Pixel",
    referenceProvider: "TikTok Pixel",
    category: "advertising",
    hostnames: ["analytics.tiktok.com"],
    // `_ttp` de tercera parte en `.tiktok.com` (dictamen n.º 22, 3). Dominio de cookie, no host: `tiktok.com` sigue siendo
    // de `tiktok-social` para las peticiones.
    cookieDomains: ["tiktok.com"],
    cookieNames: ["_ttp", "ttcsid_*", "ttclid"],
    firstPartyNames: ["_ttp", "ttcsid_*", "ttclid"],
    // Cookie `_ttp` (y `ttcsid_*`, `ttclid`): ayuda oficial del píxel, que describe `_ttp` como cookie para relacionar
    // eventos con campañas publicitarias y 13 meses de duración (comprobación 2026-12-21). `ttp` no es esta cookie.
    sourceUrl: "https://ads.tiktok.com/help/article/using-cookies-with-tiktok-pixel",
    sourceVerifiedAt: "2026-12-21",
    referencePurpose: "advertising",
    referenceDuration: "13 meses",
  },
  {
    // Hosts literales de la guía oficial: script `static.ads-twitter.com/uwt.js` y la nota CSP que pide permitir
    // "ads-twitter.com", "ads-api.twitter.com" y "analytics.twitter.com". No se incluyen `platform.twitter.com`
    // ni `t.co`: también sirven embeds y enlaces. La guía menciona una "first-party cookie" para `twclid` sin
    // documentar su nombre literal, así que no se registran cookies.
    providerId: "x-pixel",
    provider: "X Pixel",
    referenceProvider: "X Pixel",
    category: "advertising",
    hostnames: ["ads-twitter.com", "ads-api.twitter.com", "analytics.twitter.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://help.x.com/en/business-and-advertising/conversion-tracking-for-websites",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "linkedin-insight",
    provider: "LinkedIn Insight Tag",
    referenceProvider: "LinkedIn Insight Tag",
    category: "advertising",
    hostnames: ["px.ads.linkedin.com", "snap.licdn.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://www.linkedin.com/help/lms/answer/a427660",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "microsoft-clarity",
    provider: "Microsoft Clarity",
    referenceProvider: "Microsoft Clarity",
    category: "heatmap",
    hostnames: ["clarity.ms"],
    // Third-party MUID, ANONCHK, MR, SM: listed in sourceUrl. _cltk: sessionStorage tab key (Constant.TabKey in
    // github.com/microsoft/clarity, packages/clarity-js/types/data.d.ts).
    cookieNames: ["_clck", "_clsk", "CLID", "MUID", "ANONCHK", "MR", "SM", "_cltk"],
    firstPartyNames: ["_clck", "_clsk", "_cltk"],
    sourceUrl: "https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-cookies",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    // Hosts: plantilla CSP oficial (https://help.hotjar.com/hc/en-us/articles/36820026388881-Content-Security-Policies),
    // que declara *.hotjar.com y *.hotjar.io. Cookies: la fuente afirma que todas son de primera parte.
    providerId: "hotjar",
    provider: "Hotjar",
    referenceProvider: "Hotjar",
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
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "matomo-cloud",
    provider: "Matomo Cloud",
    referenceProvider: "Matomo Cloud",
    category: "analytics",
    hostnames: ["matomo.cloud"],
    cookieNames: ["_pk_id*", "_pk_ses*", "_pk_ref*"],
    firstPartyNames: [],
    sourceUrl: "https://matomo.org/faq/general/faq_146/",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "hubspot",
    provider: "HubSpot",
    referenceProvider: "HubSpot",
    category: "analytics",
    hostnames: ["js.hs-scripts.com", "js.hs-analytics.net", "track.hubspot.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://legal.hubspot.com/cookie-policy",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    // Cookies: "Parámetros de etiquetas y cookies de Pinterest" (2026-12-21). `_pin_unauth` es de primera parte
    // ("placed by the Pinterest tag"); `_pinterest_ct_ua` es su copia de tercera parte. Se reconocen solo por el dominio
    // del proveedor (ct.pinterest.com) o, la de primera parte, por el dominio del sitio. Una cookie en `.pinterest.com`
    // no se atribuye hasta verificar su dominio. Hosts: página "Track conversions with Pinterest Tag" (verificada
    // 2026-12-16). Otras cookies de la página de parámetros (`_pinterest_sess`, `_routing_id`, etc.) no se registran.
    providerId: "pinterest-tag",
    provider: "Pinterest Tag",
    referenceProvider: "Pinterest",
    category: "advertising",
    hostnames: ["ct.pinterest.com"],
    cookieNames: ["_pin_unauth", "_pinterest_ct_ua"],
    firstPartyNames: ["_pin_unauth"],
    sourceUrl: "https://help.pinterest.com/en/business/article/pinterest-tag-parameters-and-cookies",
    sourceVerifiedAt: "2026-12-21",
    referencePurpose: "advertising",
    referenceDuration: "1 año",
  },
  {
    // `_pin_aem`: cookie de primera parte que el píxel de Pinterest fija en ciertas regiones al activar la coincidencia
    // mejorada automática; guarda información de clientes con hash (página oficial de parámetros y cookies, 2026-12-22)
    // y persiste un año (página oficial de coincidencia mejorada automática). Sin host: no se reconoce en dominios de
    // Pinterest, solo como primera parte del sitio auditado.
    providerId: "pinterest-enhanced-match",
    provider: "Pinterest Tag",
    referenceProvider: "Pinterest",
    category: "advertising",
    hostnames: [],
    cookieNames: ["_pin_aem"],
    firstPartyNames: ["_pin_aem"],
    sourceUrl: "https://help.pinterest.com/en/business/article/pinterest-tag-parameters-and-cookies",
    sourceVerifiedAt: "2026-12-22",
    referencePurpose: "advertising",
    referenceDuration: "1 año",
  },
  {
    // `_epik` y `_derived_epik`: cookies de publicidad de la etiqueta de Pinterest que la página de parámetros y cookies
    // describe en un contexto propio en el dominio del sitio, con duración de un año (decisión del desarrollador
    // 2026-12-23, dictamen n.º 14, 9.2). Sin host: no se reconocen en dominios de Pinterest. La duración real sale de la
    // cookie observada, no de esta referencia.
    providerId: "pinterest-epik",
    provider: "Pinterest Tag",
    referenceProvider: "Pinterest",
    category: "advertising",
    hostnames: [],
    cookieNames: ["_epik", "_derived_epik"],
    firstPartyNames: ["_epik", "_derived_epik"],
    sourceUrl: "https://help.pinterest.com/es/business/article/pinterest-tag-parameters-and-cookies",
    sourceVerifiedAt: "2026-12-23",
    referencePurpose: "advertising",
    referenceDuration: "1 año",
  },
  {
    providerId: "criteo",
    provider: "Criteo",
    referenceProvider: "Criteo",
    category: "advertising",
    hostnames: ["criteo.com", "criteo.net"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://www.criteo.com/privacy/",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "taboola",
    provider: "Taboola",
    referenceProvider: "Taboola",
    category: "advertising",
    hostnames: ["cdn.taboola.com", "trc.taboola.com", "log.taboola.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://policies.taboola.com/privacy-policy/",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "outbrain",
    provider: "Outbrain",
    referenceProvider: "Outbrain",
    category: "advertising",
    hostnames: ["amplify.outbrain.com", "log.outbrain.com", "widgets.outbrain.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://www.outbrain.com/privacy/",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "adobe-analytics",
    provider: "Adobe Analytics",
    referenceProvider: "Adobe Analytics",
    category: "analytics",
    hostnames: ["omtrdc.net", "demdex.net"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://experienceleague.adobe.com/en/docs/analytics/implementation/vars/config-vars/visitorid",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    providerId: "yandex-metrica",
    provider: "Yandex Metrica",
    referenceProvider: "Yandex Metrica",
    category: "analytics",
    hostnames: ["mc.yandex.ru", "mc.yandex.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://yandex.com/legal/metrica_agreement/en/",
    sourceVerifiedAt: "2026-12-16",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    // Ampliación social (2026-12-21). Cookies: tabla oficial de cookies de LinkedIn. Se incluyen solo las que la tabla
    // sitúa en contexto de terceros/seguridad y que identifican el navegador o la cuenta (bcookie, bscookie, lidc).
    // Se excluye `lang` (preferencia de idioma). `li_sugr`, `UserMatchHistory`, `AnalyticsSyncHistory` y `ln_or` son de
    // publicidad o analítica de LinkedIn; no se registran aquí para no mezclar categorías en un proveedor social.
    providerId: "linkedin-social",
    provider: "LinkedIn",
    referenceProvider: "LinkedIn",
    category: "social",
    hostnames: ["linkedin.com"],
    cookieNames: ["bcookie", "bscookie", "lidc"],
    firstPartyNames: [],
    sourceUrl: "https://www.linkedin.com/legal/l/cookie-table",
    sourceVerifiedAt: "2026-12-21",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    // Ampliación social (2026-12-21). Cookies: política oficial de cookies de TikTok, que declara `ttwid` (seguridad y
    // analítica) y `ttp` (anuncios personalizados). No se incluyen `sid_tt`, `default_lang`, `locale` ni
    // `security_verification_ticket` (funcionales o de seguridad), ni `fbp` (cookie de Meta ya cubierta por su entrada).
    // `tt_csrf_token`, `tt_chain_token`, `msToken`, `odin_tt`, `tt_sessionid` y `ttcsid` no aparecen en esa política.
    // El host `tiktok.com` es el dominio de la propia política oficial; no hay doc que nombre el dominio de la cookie.
    providerId: "tiktok-social",
    provider: "TikTok",
    referenceProvider: "TikTok",
    category: "social",
    hostnames: ["tiktok.com"],
    cookieNames: ["ttwid"],
    // `ttp` figura en la política oficial, pero no hay fuente que la identifique expresamente como cookie del mismo
    // modo que `_ttp` (dictamen n.º 13, 5.b; dictamen n.º 15, 8.3). Hasta verificarla no clasifica: no se usa en `cookieNames`.
    pendingVerificationCookieNames: ["ttp"],
    firstPartyNames: [],
    sourceUrl: "https://www.tiktok.com/legal/page/global/cookie-policy/en",
    sourceVerifiedAt: "2026-12-21",
    referencePurpose: null,
    referenceDuration: null,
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
    referenceProvider: "YouTube",
    category: "social",
    hostnames: ["youtube.com"],
    cookieNames: ["VISITOR_INFO1_LIVE", "__Secure-YENID", "__Secure-ROLLOUT_TOKEN"],
    firstPartyNames: [],
    sourceUrl: "https://policies.google.com/technologies/types",
    sourceVerifiedAt: "2026-12-21",
    referencePurpose: null,
    referenceDuration: null,
  },
  {
    // Ampliación social (2026-12-21). Cookies: aviso de privacidad oficial de ShareThis, tabla de cookies con `_stid`
    // (1 año) y `_stidv` (10 años). `__stid` no aparece en esa fuente y no se registra. El host es el dominio de
    // ShareThis que declara su aviso; no se ha verificado el dominio exacto donde se fijan las cookies.
    providerId: "sharethis",
    provider: "ShareThis",
    referenceProvider: "ShareThis",
    category: "social",
    hostnames: ["sharethis.com"],
    cookieNames: ["_stid", "_stidv"],
    firstPartyNames: [],
    sourceUrl: "https://sharethis.com/privacy/",
    sourceVerifiedAt: "2026-12-21",
    referencePurpose: null,
    referenceDuration: null,
  },
  // Finalidades con fuente oficial atribuible al dominio (decisión P4, 2026-12-25; spec del catálogo, sección 10).
  {
    providerId: "permutive",
    provider: "Permutive",
    referenceProvider: "Permutive",
    category: "advertising",
    hostnames: ["edge.permutive.app"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://docs.permutive.com/sdks/web/javascript-sdk/overview.md",
    sourceVerifiedAt: "2026-12-25",
    referencePurpose: "advertising",
    referenceDuration: null,
  },
  {
    providerId: "marfeel",
    provider: "Marfeel",
    referenceProvider: "Marfeel",
    category: "analytics",
    // Dominios enteros: la finalidad del proveedor vale para cualquier dominio suyo (decisión del usuario, 2026-12-25).
    hostnames: ["mrf.io", "newsroom.bi"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://www.marfeel.com/docs/analytics/sdk-integrations/cookies-used-by-marfeel",
    sourceVerifiedAt: "2026-12-25",
    referencePurpose: "analytics",
    referenceDuration: null,
  },
  {
    providerId: "comscore",
    provider: "Comscore",
    referenceProvider: "Comscore",
    category: "analytics",
    // `.net`: sus servidores de nombres son de comscore.com (RDAP, 2026-12-25).
    hostnames: ["scorecardresearch.com", "scorecardresearch.net"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://www.scorecardresearch.com/Principle.aspx",
    sourceVerifiedAt: "2026-12-25",
    referencePurpose: "analytics",
    referenceDuration: null,
  },
  {
    providerId: "sensic",
    provider: "SENSIC",
    referenceProvider: "SENSIC",
    category: "analytics",
    hostnames: ["sensic.net"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://sensic.net/privacypolicy_en.html",
    sourceVerifiedAt: "2026-12-25",
    referencePurpose: "analytics",
    referenceDuration: null,
  },
  {
    providerId: "metricool",
    provider: "Metricool",
    referenceProvider: "Metricool",
    category: "analytics",
    hostnames: ["tracker.metricool.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://help.metricool.com/en/article/use-of-cookies-in-metricool-6tkmt1/",
    sourceVerifiedAt: "2026-12-25",
    referencePurpose: "analytics",
    referenceDuration: null,
  },
  {
    providerId: "cloudflare-web-analytics",
    provider: "Cloudflare Web Analytics",
    referenceProvider: "Cloudflare Web Analytics",
    category: "analytics",
    hostnames: ["cloudflareinsights.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/",
    sourceVerifiedAt: "2026-12-25",
    referencePurpose: "analytics",
    referenceDuration: null,
  },
  {
    // La plantilla oficial de etiqueta (org `amzn`) carga de `c.amazon-adsystem.com`; RDAP: titular Amazon Technologies, Inc.
    providerId: "amazon-ads",
    provider: "Amazon Ads",
    referenceProvider: "Amazon Ads",
    category: "advertising",
    hostnames: ["amazon-adsystem.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://github.com/amzn/ads-pao-amznjs-gtm-template",
    sourceVerifiedAt: "2026-12-25",
    referencePurpose: "advertising",
    referenceDuration: null,
  },
  {
    // Atribución: la ayuda oficial de JWX lista `.jwpltx.com` entre sus dominios. Finalidad: analítica del reproductor.
    providerId: "jw-player",
    provider: "JW Player",
    referenceProvider: "JW Player",
    category: "analytics",
    hostnames: ["jwpltx.com"],
    cookieNames: [],
    firstPartyNames: [],
    sourceUrl: "https://docs.jwplayer.com/platform/docs/analytics-reference",
    sourceVerifiedAt: "2026-12-25",
    referencePurpose: "analytics",
    referenceDuration: null,
  },
];
