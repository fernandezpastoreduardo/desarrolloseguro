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

const MS_APP_STATE = "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/app-state";
const WP = "https://developer.wordpress.org/advanced-administration/wordpress/cookies/";
const WOO = "https://woocommerce.com/document/woocommerce-cookies/";
const ADOBE = "https://experienceleague.adobe.com/en/docs/commerce-admin/start/compliance/privacy/compliance-cookie-law";
const SHOPIFY = "https://www.shopify.com/legal/cookies";
const AWS = "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/sticky-sessions.html";
const AWS_TG = "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/rule-action-types.html";
const CLOUDFLARE = "https://developers.cloudflare.com/fundamentals/reference/policies-compliances/cloudflare-cookies/";
const RECAPTCHA_HOSTS = ["google.com", "recaptcha.net"] as const;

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

/**
 * Cada URL se abrió el 2026-12-25 (`reviewedAt`) y nombra la clave: documentación oficial o, si no la hay, el código fuente
 * oficial en una versión etiquetada (va en la URL). Sin ninguna de las dos, no hay entrada.
 */
export const PUBLIC_AUDIT_V2_TECHNICAL_KEYS: readonly TechnicalKeyEntry[] = Object.freeze([
  // .NET
  entry("ASP.NET_SessionId", COOKIE, "Sesión de ASP.NET.", "https://learn.microsoft.com/en-us/dotnet/api/system.web.configuration.sessionstatesection.cookiename"),
  entry("__RequestVerificationToken", COOKIE, "Protección anti-XSRF de ASP.NET.", "https://learn.microsoft.com/en-us/aspnet/mvc/overview/security/xsrfcsrf-prevention-in-aspnet-mvc-and-web-pages"),
  entry(".AspNetCore.Session", COOKIE, "Sesión de ASP.NET Core.", MS_APP_STATE),
  entry(".AspNetCore.Culture", COOKIE, "Cultura elegida en ASP.NET Core.", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/localization/select-language-culture"),
  entry(/^\.AspNetCore\.Antiforgery\.[A-Za-z0-9_-]+$/u, COOKIE, "Anti-XSRF de ASP.NET Core.", "https://learn.microsoft.com/en-us/dotnet/api/microsoft.aspnetcore.antiforgery.antiforgeryoptions.defaultcookieprefix"),
  entry(".AspNetCore.Cookies", COOKIE, "Autenticación por cookie de ASP.NET Core.", "https://learn.microsoft.com/en-us/dotnet/api/microsoft.aspnetcore.builder.cookieauthenticationoptions.cookiename"),
  entry(".AspNetCore.Mvc.CookieTempDataProvider", COOKIE, "Datos temporales de ASP.NET Core MVC.", "https://raw.githubusercontent.com/dotnet/aspnetcore/v9.0.0/src/Mvc/Mvc.ViewFeatures/src/CookieTempDataProvider.cs"),
  // El código compone el nombre: prefijo `.AspNetCore.` y el esquema `Identity.Application`.
  entry(".AspNetCore.Identity.Application", COOKIE, "Autenticación de ASP.NET Core Identity.", "https://raw.githubusercontent.com/dotnet/aspnetcore/v9.0.0/src/Security/Authentication/Cookies/src/PostConfigureCookieAuthenticationOptions.cs"),
  // Laravel, Django, Rails, Spring
  entry(/^_[a-z0-9_]{1,64}_session$/u, COOKIE, "Sesión de Ruby on Rails (nombre de la aplicación).", "https://github.com/rails/rails/blob/v8.0.2/railties/lib/rails/application/finisher.rb", { context: "guarded" }),
  entry("XSRF-TOKEN", COOKIE, "Protección CSRF (Laravel, Spring Security, Angular).", "https://laravel.com/docs/csrf#csrf-x-xsrf-token"),
  entry("csrftoken", COOKIE, "Protección CSRF de Django.", "https://docs.djangoproject.com/en/stable/ref/settings/"),
  entry("django_language", COOKIE, "Idioma elegido en Django.", "https://docs.djangoproject.com/en/stable/topics/i18n/translation/", { context: "guarded" }),
  entry("remember-me", COOKIE, "Autenticación recordada de Spring Security.", "https://docs.spring.io/spring-security/reference/api/java/constant-values.html", { context: "guarded" }),
  // WordPress y WooCommerce (las de sesión y autenticación están en el catálogo de core)
  entry("wordpress_test_cookie", COOKIE, "Comprueba que el navegador admite cookies.", WP),
  entry(/^wp-settings(?:-time)?-\d+$/u, COOKIE, "Preferencias del usuario registrado de WordPress.", WP),
  entry("woocommerce_cart_hash", COOKIE, "Contenido del carrito de WooCommerce.", WOO),
  entry("woocommerce_items_in_cart", COOKIE, "Contenido del carrito de WooCommerce.", WOO),
  entry(/^wc_(?:cart_hash|fragments)_[0-9a-f]{32}$/u, [...SESSION, ...LOCAL], "Caché del carrito de WooCommerce.", "https://raw.githubusercontent.com/woocommerce/woocommerce/9.5.1/plugins/woocommerce/includes/class-wc-frontend-scripts.php"),
  // PrestaShop, Magento y Shopify
  entry(/^PrestaShop-[0-9a-f]{32}$/u, COOKIE, "Sesión de la tienda PrestaShop.", "https://raw.githubusercontent.com/PrestaShop/PrestaShop/8.2.0/classes/Cookie.php"),
  // Magento hasta 2.3.x; las versiones posteriores ya no las usan.
  entry(/^mage-translation-(?:storage|file-version)$/u, COOKIE_OR_LOCAL, "Caché de traducciones de Magento.", "https://raw.githubusercontent.com/magento/magento2/2.3.4/app/code/Magento/Translation/view/base/templates/translate.phtml"),
  entry("X-Magento-Vary", COOKIE, "Variante de caché de Magento.", ADOBE),
  entry("private_content_version", COOKIE, "Caché de contenido privado de Magento.", ADOBE),
  entry(/^mage-(?:cache-sessid|cache-storage|cache-storage-section-invalidation|messages)$/u, COOKIE_OR_LOCAL, "Caché y mensajes de Magento.", ADOBE),
  entry("form_key", COOKIE_OR_LOCAL, "Protección CSRF de Magento.", ADOBE, { context: { marker: MAGENTO_MARKER } }),
  entry("_shopify_essential", COOKIE, "Cookie esencial de Shopify.", SHOPIFY),
  entry("cart", COOKIE, "Carrito de Shopify.", SHOPIFY, { context: { marker: SHOPIFY_MARKER } }),
  entry("cart_currency", COOKIE, "Moneda del carrito de Shopify.", SHOPIFY, { context: { marker: SHOPIFY_MARKER } }),
  entry("localization", COOKIE, "País o idioma de la tienda Shopify.", SHOPIFY, { context: { marker: SHOPIFY_MARKER } }),
  // Drupal
  entry(/^S?SESS[0-9a-f]{32}$/u, COOKIE, "Sesión de Drupal.", "https://api.drupal.org/api/drupal/core%21lib%21Drupal%21Core%21Session%21SessionConfiguration.php/11.x", { context: "guarded" }),
  entry("joomla_user_state", COOKIE, "Estado de sesión iniciada en Joomla.", "https://raw.githubusercontent.com/joomla/joomla-cms/5.2.0/plugins/user/joomla/src/Extension/Joomla.php", { context: "guarded" }),
  // Balanceadores
  entry(/^AWSALB(?:CORS)?$/u, COOKIE, "Afinidad del balanceador de aplicaciones de AWS.", AWS),
  entry(/^AWSALBTG(?:CORS)?$/u, COOKIE, "Afinidad de grupo de destino del balanceador de AWS.", AWS_TG),
  entry(/^AWSELB(?:CORS)?$/u, COOKIE, "Afinidad del balanceador clásico de AWS.", "https://docs.aws.amazon.com/elasticloadbalancing/latest/classic/elb-sticky-sessions.html"),
  // Cloudflare (solo en el dominio del sitio)
  entry(/^(?:__cf_bm|cf_clearance|__cflb|_cfuvid|__cfwaitingroom)$/u, COOKIE, "Protección contra bots, reto de seguridad y balanceo de Cloudflare.", CLOUDFLARE),
  // Registro del consentimiento de los gestores habituales
  entry("CookieConsent", COOKIE, "Registro de consentimiento de Cookiebot.", "https://www.cookiebot.com/en/developer"),
  entry(/^Optanon(?:Consent|AlertBoxClosed)$/u, COOKIE, "Registro de consentimiento de OneTrust.", "https://my.onetrust.com/articles/en_US/Knowledge/UUID-2dc719a8-4be5-8d16-1dc8-c7b4147b88e0"),
  entry(/^(?:didomi_token|euconsent-v2)$/u, COOKIE_OR_LOCAL, "Registro de consentimiento (Didomi, IAB TCF).", "https://developers.didomi.io/cmp/web-sdk/consent-notice/cookies"),
  entry(/^cmplz_(?:all|event_[A-Za-z0-9_-]{1,64}|id|choice|stats|user_data)$/u, COOKIE_OR_LOCAL, "Registro de consentimiento de Complianz.", "https://complianz.io/cookies/"),
  // Nombres que CookieYes documenta como los de la versión anterior de su plugin.
  entry(/^(?:cookielawinfo-checkbox-(?:necessary|functional|performance|analytics|advertisement|others)|CookieLawInfoConsent|viewed_cookie_policy)$/u, COOKIE, "Registro de consentimiento de GDPR Cookie Consent (CookieYes).", "https://www.cookieyes.com/documentation/ui-migration/"),
  entry("cookielawinfo-checkbox-non-necessary", COOKIE, "Registro de consentimiento de GDPR Cookie Consent (CookieYes).", "https://plugins.svn.wordpress.org/cookie-law-info/tags/1.9.4/public/class-cookie-law-info-public.php"),
  entry("cookie_notice_accepted", COOKIE, "Respuesta al aviso del plugin Cookie Notice.", "https://plugins.svn.wordpress.org/cookie-notice/tags/2.5.5/cookie-notice.php"),
  entry("moove_gdpr_popup", COOKIE, "Registro de consentimiento de GDPR Cookie Compliance (Moove).", "https://plugins.svn.wordpress.org/gdpr-cookie-compliance/tags/4.15.0/dist/scripts/main.js"),
  entry("tarteaucitron", COOKIE, "Registro de consentimiento de tarteaucitron.", "https://raw.githubusercontent.com/AmauriC/tarteaucitron.js/v1.19.0/tarteaucitron.js"),
  entry("cookieyes-consent", COOKIE, "Registro de consentimiento de CookieYes.", "https://wordpress.org/plugins/cookie-law-info/"),
  entry("borlabs-cookie", COOKIE, "Registro de consentimiento de Borlabs Cookie.", "https://de.borlabs.io/kb/welche-daten-speichert-borlabs-cookie"),
  entry("cc_cookie", COOKIE, "Registro de consentimiento de CookieConsent (Orestbida).", "https://cookieconsent.orestbida.com/reference/configuration-reference.html", { context: "guarded" }),
  entry("klaro", COOKIE_OR_LOCAL, "Registro de consentimiento de Klaro.", "https://klaro.org/docs/integration/annotated-configuration"),
  entry(/^axeptio_(?:cookies|authorized_vendors|all_vendors)$/u, COOKIE, "Registro de consentimiento de Axeptio.", "https://support.axeptio.eu/en/articles/274085-does-axeptio-deposit-cookies"),
  entry(/^(?:uc_settings|uc_user_interaction)$/u, LOCAL, "Registro de consentimiento de Usercentrics.", "https://usercentrics.com/docs/web-cmp-browser-storage-earlier-version"),
  entry(/^_iub_cs-\d+$/u, COOKIE, "Registro de consentimiento de iubenda.", "https://www.iubenda.com/en/help/21982/"),
]);

/**
 * Reconocidas cuya exención no está determinada: no son técnicas. Se nombran (reCAPTCHA, de Google, contra abusos, según su
 * proveedor), no cuentan como no exentas ni como sin catalogar y por sí solas no permiten «no aplica». `rc::a` y `rc::c` no
 * están: ninguna documentación oficial consultada los nombra, así que siguen «no reconocidas».
 */
export const PUBLIC_AUDIT_V2_EXEMPTION_UNDETERMINED_KEYS = Object.freeze([
  { name: "_GRECAPTCHA", sources: COOKIE, sourceUrl: "https://developers.google.com/recaptcha/docs/faq" },
  { name: "_grecaptcha", sources: LOCAL, sourceUrl: "https://docs.cloud.google.com/recaptcha/docs/faq" },
]);

/** `true` si la clave es de las reconocidas con exención no determinada, del propio sitio o de los dominios de reCAPTCHA. */
export function isExemptionUndeterminedKey(key: TechnicalKeyObservation, siteHostname: string): boolean {
  return PUBLIC_AUDIT_V2_EXEMPTION_UNDETERMINED_KEYS.some((candidate) =>
    candidate.name === key.name && candidate.sources.includes(key.source) && isOwnOrProvider(key, siteHostname, RECAPTCHA_HOSTS));
}

function isOwnOrProvider(key: TechnicalKeyObservation, siteHostname: string, providers: readonly string[]): boolean {
  const domain = normalizeCookieDomain(key.domain);
  const site = normalizeTrackerHostname(siteHostname);
  if (domain === null || site === null) return false;
  return isFirstParty(domain, site) || providers.some((provider) => hostBelongsToDomain(domain, provider));
}

function isFirstParty(domain: string, site: string): boolean {
  return hostBelongsToDomain(domain, site) || (domain.includes(".") && hostBelongsToDomain(site, domain));
}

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
  const firstParty = isOwnOrProvider(key, siteHostname, []);
  const listed = PUBLIC_AUDIT_V2_TECHNICAL_KEYS.some((candidate) =>
    candidate.sources.includes(key.source) && candidate.name.test(key.name) &&
    (firstParty || isOwnOrProvider(key, siteHostname, candidate.providerDomains ?? [])) &&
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
const GENERIC_SESSION_NAMES = /^(?:SESSION|sessionid|_session_id|CFID|connect\.sid|express:sess)$|^S?SESS/u;

function isRecognizedSession(key: TechnicalKeyObservation): boolean {
  if (recognizeSessionCookieV1(key.name) === null) return false;
  // El prefijo `SESS` de core es demasiado amplio para D10: Drupal se reconoce arriba con su nombre completo.
  if (/^S?SESS/u.test(key.name) && key.name !== "SESSION") return false;
  return !GENERIC_SESSION_NAMES.test(key.name) || isGuarded(key);
}
