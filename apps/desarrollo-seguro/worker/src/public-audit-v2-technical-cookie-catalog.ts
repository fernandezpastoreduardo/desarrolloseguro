/**
 * Catálogo técnico de cookies y claves de almacenamiento con fuente oficial citada (INC56, ampliado por CLAVES).
 * Solo sirve para que D10 no las cuente como sin catalogar: no las publica como clasificadas ni exime a otras. El catálogo
 * de rastreadores se consulta antes y la declaración de seguimiento del sitio prevalece. Cambiarlo requiere revisión
 * jurídica. Las cookies de sesión reconocidas vienen del catálogo C6 de core: no se repiten aquí.
 *
 * Contexto exigido (el nombre no basta para los nombres genéricos):
 * - `guarded`: la cookie es HttpOnly o de sesión del navegador (un script de seguimiento no puede fijar HttpOnly).
 * - `platform`: en la misma carga hay otra clave propia de la plataforma (`marker`).
 * `ServerID` y `SERVERID` no se catalogan por el nombre: requieren leer el contenido (ver `preference-keys`).
 */
import { recognizeSessionCookieV1 } from "@desarrolloseguro/core/public-audit-recognized-session-cookies-v1";
import { hostBelongsToDomain, normalizeCookieDomain, normalizeTrackerHostname } from "./privacy-tracker-host-match.js";

export type TechnicalKeySource = "cookie" | "local_storage" | "session_storage" | "indexed_db";

export type TechnicalKeyEntry = {
  readonly name: RegExp;
  readonly label: string;
  readonly sources: readonly TechnicalKeySource[];
  readonly purpose: string;
  readonly sourceUrl: string;
  readonly reviewedAt: "2026-12-25";
  readonly context?: "guarded" | { readonly marker: RegExp };
  /** Dominios ajenos al sitio en los que el proveedor documenta la clave. Sin ellos, solo primera parte. */
  readonly providerDomains?: readonly string[];
};

const COOKIE: readonly TechnicalKeySource[] = ["cookie"];
const LOCAL: readonly TechnicalKeySource[] = ["local_storage"];
const SESSION: readonly TechnicalKeySource[] = ["session_storage"];
const COOKIE_OR_LOCAL: readonly TechnicalKeySource[] = ["cookie", "local_storage"];

const MS_ASPNET = "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/app-state";
const MS_ANTIFORGERY = "https://learn.microsoft.com/en-us/aspnet/core/security/anti-request-forgery";
const WP = "https://developer.wordpress.org/advanced-administration/wordpress/cookies/";
const WOO = "https://woocommerce.com/document/woocommerce-cookies/";
const ADOBE = "https://experienceleague.adobe.com/en/docs/commerce-admin/start/compliance/privacy/compliance-cookie-law";
const SHOPIFY = "https://www.shopify.com/legal/cookies";
const AWS = "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/sticky-sessions.html";
const CLOUDFLARE = "https://developers.cloudflare.com/fundamentals/reference/policies-compliances/cloudflare-cookies/";
const RECAPTCHA = "https://developers.google.com/recaptcha/docs/faq";

const SHOPIFY_MARKER = /^(?:_shopify_essential|_secure_customer_sig|secure_customer_sig|_shopify_country|_shopify_tm|_shopify_m)$/u;
const MAGENTO_MARKER = /^(?:mage-[a-z-]+|X-Magento-Vary|private_content_version)$/u;

function entry(
  name: string | RegExp,
  sources: readonly TechnicalKeySource[],
  purpose: string,
  sourceUrl: string,
  extra: Pick<TechnicalKeyEntry, "context" | "providerDomains"> = {},
): TechnicalKeyEntry {
  const pattern = typeof name === "string" ? new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}$`, "u") : name;
  const label = typeof name === "string" ? name : name.source;
  return Object.freeze({ name: pattern, label, sources, purpose, sourceUrl, reviewedAt: "2026-12-25", ...extra });
}

export const PUBLIC_AUDIT_V2_TECHNICAL_KEYS: readonly TechnicalKeyEntry[] = Object.freeze([
  // .NET
  entry("ASP.NET_SessionId", COOKIE, "Sesión de ASP.NET.", "https://learn.microsoft.com/en-us/dotnet/api/system.web.configuration.sessionstatesection.cookiename"),
  entry("__RequestVerificationToken", COOKIE, "Protección anti-XSRF de ASP.NET.", "https://learn.microsoft.com/en-us/aspnet/mvc/overview/security/xsrfcsrf-prevention-in-aspnet-mvc-and-web-pages"),
  entry(/^\.AspNetCore\.(?:Session|Culture|Mvc\.CookieTempDataProvider)$/u, COOKIE, "Sesión, cultura o datos temporales de ASP.NET Core.", MS_ASPNET),
  entry(/^\.AspNetCore\.(?:Antiforgery\.[A-Za-z0-9_-]+|Cookies|Identity\.Application)$/u, COOKIE, "Anti-XSRF y autenticación de ASP.NET Core.", MS_ANTIFORGERY),
  // Laravel, Django, Rails, Spring
  entry("XSRF-TOKEN", COOKIE, "Protección CSRF (Laravel, Spring Security, Angular).", "https://laravel.com/docs/csrf#csrf-x-xsrf-token"),
  entry("csrftoken", COOKIE, "Protección CSRF de Django.", "https://docs.djangoproject.com/en/stable/ref/csrf/"),
  entry("django_language", COOKIE, "Idioma elegido en Django.", "https://docs.djangoproject.com/en/stable/topics/i18n/translation/", { context: "guarded" }),
  entry(/^_[a-z0-9_]{1,64}_session$/u, COOKIE, "Sesión de Ruby on Rails (nombre de la aplicación).", "https://guides.rubyonrails.org/security.html#sessions", { context: "guarded" }),
  entry("remember-me", COOKIE, "Autenticación recordada de Spring Security.", "https://docs.spring.io/spring-security/reference/servlet/authentication/rememberme.html", { context: "guarded" }),
  // WordPress y WooCommerce (las de sesión y autenticación están en el catálogo de core)
  entry("wordpress_test_cookie", COOKIE, "Comprueba que el navegador admite cookies.", WP),
  entry(/^wp-settings(?:-time)?-\d+$/u, COOKIE, "Preferencias del usuario registrado de WordPress.", WP),
  entry("woocommerce_cart_hash", COOKIE, "Contenido del carrito de WooCommerce.", WOO),
  entry("woocommerce_items_in_cart", COOKIE, "Contenido del carrito de WooCommerce.", WOO),
  entry(/^wc_(?:cart_hash|fragments)_[0-9a-f]{32}$/u, [...SESSION, ...LOCAL], "Caché del carrito de WooCommerce.", WOO),
  // PrestaShop, Magento, Shopify
  entry(/^PrestaShop-[0-9a-f]{32}$/u, COOKIE, "Sesión de la tienda PrestaShop.", "https://devdocs.prestashop-project.org/8/development/components/cookie/"),
  entry("X-Magento-Vary", COOKIE, "Variante de caché de Magento.", ADOBE),
  entry("private_content_version", COOKIE, "Caché de contenido privado de Magento.", ADOBE),
  entry(/^mage-(?:cache-sessid|cache-storage|cache-storage-section-invalidation|messages|translation-storage|translation-file-version)$/u, COOKIE_OR_LOCAL, "Caché y mensajes de Magento.", ADOBE),
  entry("form_key", COOKIE_OR_LOCAL, "Protección CSRF de Magento.", ADOBE, { context: { marker: MAGENTO_MARKER } }),
  entry("_shopify_essential", COOKIE, "Cookie esencial de Shopify.", SHOPIFY),
  entry("secure_customer_sig", COOKIE, "Identificación de cliente registrado de Shopify.", SHOPIFY),
  entry("cart", COOKIE, "Carrito de Shopify.", SHOPIFY, { context: { marker: SHOPIFY_MARKER } }),
  entry("cart_currency", COOKIE, "Moneda del carrito de Shopify.", SHOPIFY, { context: { marker: SHOPIFY_MARKER } }),
  entry("localization", COOKIE, "País o idioma de la tienda Shopify.", SHOPIFY, { context: { marker: SHOPIFY_MARKER } }),
  // Drupal y Joomla (el nombre de la sesión de Joomla es aleatorio: no se puede reconocer)
  entry(/^S?SESS[0-9a-f]{32}$/u, COOKIE, "Sesión de Drupal.", "https://www.drupal.org/docs/administering-a-drupal-site/security-in-drupal", { context: "guarded" }),
  entry("joomla_user_state", COOKIE, "Estado de sesión iniciada en Joomla.", "https://docs.joomla.org/Special:MyLanguage/Cookies", { context: "guarded" }),
  // Balanceadores
  entry(/^AWSALB(?:TG)?(?:CORS)?$/u, COOKIE, "Afinidad del balanceador de aplicaciones de AWS.", AWS),
  entry(/^AWSELB(?:CORS)?$/u, COOKIE, "Afinidad del balanceador clásico de AWS.", "https://docs.aws.amazon.com/elasticloadbalancing/latest/classic/elb-sticky-sessions.html"),
  // Cloudflare (solo en el dominio del sitio)
  entry(/^(?:__cf_bm|cf_clearance|__cflb|_cfuvid|__cfwaitingroom)$/u, COOKIE, "Protección contra bots, reto de seguridad y balanceo de Cloudflare.", CLOUDFLARE),
  // reCAPTCHA (su carácter exento está pendiente del abogado)
  entry("_GRECAPTCHA", COOKIE, "Análisis de riesgo de reCAPTCHA.", RECAPTCHA, { providerDomains: ["google.com", "recaptcha.net"] }),
  entry("_grecaptcha", LOCAL, "Análisis de riesgo de reCAPTCHA.", RECAPTCHA),
  // Registro del consentimiento de los gestores habituales
  entry("CookieConsent", COOKIE, "Registro de consentimiento de Cookiebot.", "https://support.cookiebot.com/hc/en-us/articles/360003793854-Cookie-Consent-Cookie"),
  entry(/^Optanon(?:Consent|AlertBoxClosed)$/u, COOKIE, "Registro de consentimiento de OneTrust.", "https://my.onetrust.com/s/article/UUID-2dc719a8-4be5-8d16-1dc8-c7b4147b88e0"),
  entry(/^(?:didomi_token|euconsent-v2)$/u, COOKIE_OR_LOCAL, "Registro de consentimiento (Didomi, IAB TCF).", "https://developers.didomi.io/cmp/web-sdk/consent-notice/cookies"),
  entry(/^cmplz_[a-z0-9_-]{1,64}$/u, COOKIE_OR_LOCAL, "Registro de consentimiento de Complianz.", "https://complianz.io/cookies-used-by-complianz/"),
  entry(/^(?:cookieyes-consent|cookielawinfo-checkbox-[a-z0-9-]{1,64}|cookielawinfo-checkbox|viewed_cookie_policy|CookieLawInfoConsent)$/u, COOKIE, "Registro de consentimiento de CookieYes.", "https://www.cookieyes.com/documentation/cookies-set-by-cookieyes/"),
  entry(/^cookie_notice_accepted$/u, COOKIE, "Respuesta al aviso del plugin Cookie Notice.", "https://wordpress.org/plugins/cookie-notice/"),
  entry(/^borlabs-cookie$/u, COOKIE, "Registro de consentimiento de Borlabs Cookie.", "https://borlabs.io/borlabs-cookie/"),
  entry(/^moove_gdpr_popup$/u, COOKIE, "Registro de consentimiento de GDPR Cookie Compliance (Moove).", "https://wordpress.org/plugins/gdpr-cookie-compliance/"),
  entry(/^cc_cookie$/u, COOKIE, "Registro de consentimiento de CookieConsent (Orestbida).", "https://cookieconsent.orestbida.com/reference/configuration-reference.html", { context: "guarded" }),
  entry(/^klaro$/u, COOKIE_OR_LOCAL, "Registro de consentimiento de Klaro.", "https://klaro.org/docs/integration/annotated-configuration"),
  entry(/^axeptio_(?:cookies|authorized_vendors|all_vendors)$/u, COOKIE, "Registro de consentimiento de Axeptio.", "https://support.axeptio.eu/"),
  entry(/^(?:uc_settings|uc_user_interaction)$/u, LOCAL, "Registro de consentimiento de Usercentrics.", "https://usercentrics.com/docs/browser-ui-implementation"),
  entry(/^osano_consentmanager(?:_uuid)?$/u, LOCAL, "Registro de consentimiento de Osano.", "https://docs.osano.com/"),
  entry(/^_iub_cs-(?:s-)?\d+$/u, COOKIE, "Registro de consentimiento de iubenda.", "https://www.iubenda.com/en/help/1177-cookie-solution-getting-started/"),
  entry(/^tarteaucitron$/u, COOKIE, "Registro de consentimiento de tarteaucitron.", "https://tarteaucitron.io/en/"),
]);

export type TechnicalKeyObservation = {
  readonly source: TechnicalKeySource;
  readonly name: string;
  readonly domain: string;
  /** Solo cookies. */
  readonly httpOnly?: boolean;
  readonly session?: boolean;
};

/**
 * `true` si la clave está documentada como técnica en su contexto. `loadKeyNames` son los nombres de la misma carga, para
 * las entradas que exigen un marcador de la plataforma.
 */
export function isDocumentedTechnicalKey(
  key: TechnicalKeyObservation,
  siteHostname: string,
  loadKeyNames: readonly string[],
): boolean {
  const domain = normalizeCookieDomain(key.domain);
  const site = normalizeTrackerHostname(siteHostname);
  if (domain === null || site === null) return false;
  const firstParty = hostBelongsToDomain(domain, site) || (domain.includes(".") && hostBelongsToDomain(site, domain));
  const listed = PUBLIC_AUDIT_V2_TECHNICAL_KEYS.some((candidate) =>
    candidate.sources.includes(key.source) && candidate.name.test(key.name) &&
    (firstParty || (candidate.providerDomains ?? []).some((provider) => hostBelongsToDomain(domain, provider))) &&
    contextHolds(candidate, key, loadKeyNames));
  if (listed) return true;
  return key.source === "cookie" && firstParty && isRecognizedSession(key);
}

function contextHolds(entry: TechnicalKeyEntry, key: TechnicalKeyObservation, loadKeyNames: readonly string[]): boolean {
  if (entry.context === undefined) return true;
  if (entry.context === "guarded") return isGuarded(key);
  const { marker } = entry.context;
  return loadKeyNames.some((name) => name !== key.name && marker.test(name));
}

function isGuarded(key: TechnicalKeyObservation): boolean {
  return key.httpOnly === true || key.session === true;
}

/** Nombres de sesión genéricos del catálogo C6: exigen HttpOnly o sesión del navegador. */
const GENERIC_SESSION_NAMES = /^(?:SESSION|sessionid|_session_id|_rails_session|CFID|CFTOKEN|connect\.sid|express:sess)$|^S?SESS/u;

function isRecognizedSession(key: TechnicalKeyObservation): boolean {
  if (recognizeSessionCookieV1(key.name) === null) return false;
  // El prefijo `SESS` de core es demasiado amplio para D10: Drupal se reconoce arriba con su nombre completo.
  if (/^S?SESS/u.test(key.name) && key.name !== "SESSION") return false;
  return !GENERIC_SESSION_NAMES.test(key.name) || isGuarded(key);
}
