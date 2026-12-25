/**
 * Catálogo técnico de cookies de sesión o autenticación RECONOCIDAS (C6 de la dimensión Seguridad).
 * Decisión del desarrollador (2026-12-25): solo se evalúan las cookies de este catálogo documentado; una cookie
 * no reconocida no se evalúa ni penaliza. Cada entrada cita la documentación oficial de su servidor o CMS.
 */
export type RecognizedSessionCookieV1 = {
  readonly purpose: "session" | "authentication";
  readonly technology: string;
  readonly source: string;
  readonly match: "exact" | "prefix";
};

const EXACT: Record<string, Omit<RecognizedSessionCookieV1, "match">> = {
  PHPSESSID: { purpose: "session", technology: "PHP", source: "https://www.php.net/manual/en/session.configuration.php#ini.session.name" },
  "ASP.NET_SessionId": { purpose: "session", technology: "ASP.NET", source: "https://learn.microsoft.com/en-us/dotnet/api/system.web.configuration.sessionstatesection.cookiename" },
  ".ASPXAUTH": { purpose: "authentication", technology: "ASP.NET Forms", source: "https://learn.microsoft.com/en-us/dotnet/api/system.web.security.formsauthentication.formscookiename" },
  JSESSIONID: { purpose: "session", technology: "Java Servlet", source: "https://jakarta.ee/specifications/servlet/6.0/jakarta-servlet-spec-6.0#session-tracking-mechanisms" },
  laravel_session: { purpose: "session", technology: "Laravel", source: "https://laravel.com/docs/session" },
  "connect.sid": { purpose: "session", technology: "Express (express-session)", source: "https://expressjs.com/en/resources/middleware/session.html" },
  sessionid: { purpose: "session", technology: "Django", source: "https://docs.djangoproject.com/en/stable/ref/settings/#session-cookie-name" },
  _rails_session: { purpose: "session", technology: "Ruby on Rails", source: "https://guides.rubyonrails.org/security.html#sessions" },
  CFID: { purpose: "session", technology: "ColdFusion", source: "https://helpx.adobe.com/coldfusion/developing-applications/developing-cfml-applications/configuring-and-using-session-variables.html" },
  CFTOKEN: { purpose: "session", technology: "ColdFusion", source: "https://helpx.adobe.com/coldfusion/developing-applications/developing-cfml-applications/configuring-and-using-session-variables.html" },
  "express:sess": { purpose: "session", technology: "Express (cookie-session)", source: "https://expressjs.com/en/resources/middleware/cookie-session.html" },
  SESSION: { purpose: "session", technology: "Spring Session", source: "https://docs.spring.io/spring-session/reference/configuration/common.html" },
  "_session_id": { purpose: "session", technology: "Rack", source: "https://github.com/rack/rack/blob/main/lib/rack/session/abstract/id.rb" },
};

const PREFIX: Record<string, Omit<RecognizedSessionCookieV1, "match">> = {
  wordpress_logged_in_: { purpose: "authentication", technology: "WordPress", source: "https://developer.wordpress.org/apis/security/" },
  wordpress_sec_: { purpose: "authentication", technology: "WordPress", source: "https://developer.wordpress.org/apis/security/" },
  wp_woocommerce_session_: { purpose: "session", technology: "WooCommerce", source: "https://woocommerce.com/document/cookies/" },
  SESS: { purpose: "session", technology: "Drupal", source: "https://www.drupal.org/docs/administering-a-drupal-site/security-in-drupal" },
  SSESS: { purpose: "session", technology: "Drupal (HTTPS)", source: "https://www.drupal.org/docs/administering-a-drupal-site/security-in-drupal" },
};

/** Devuelve la entrada del catálogo para el nombre de cookie, o null si no está reconocida. */
export function recognizeSessionCookieV1(name: string): RecognizedSessionCookieV1 | null {
  if (Object.hasOwn(EXACT, name)) return { ...EXACT[name], match: "exact" };
  for (const prefix of Object.keys(PREFIX)) {
    if (name.length > prefix.length && name.startsWith(prefix)) return { ...PREFIX[prefix], match: "prefix" };
  }
  return null;
}

/** Texto por atributo ausente: qué falta y qué hacer. */
export const SESSION_COOKIE_ADVICE_V1 = Object.freeze({
  secure: "Falta el atributo Secure: la cookie puede viajar por HTTP sin cifrar. Añádelo al emitirla.",
  httpOnly: "Falta el atributo HttpOnly: un script de la página puede leer la cookie. Añádelo al emitirla.",
  sameSite: "Falta el atributo SameSite (o SameSite=None sin Secure): el navegador la envía en peticiones entre sitios. Usa Lax o Strict.",
});
