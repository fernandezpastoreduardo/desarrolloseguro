/**
 * INC56: cookies técnicas de primera parte con fuente oficial citada. Solo sirve para que D10 no las cuente como sin
 * catalogar; no las publica como clasificadas ni exime a otras tecnologías. Cada entrada exige nombre exacto y fuente:
 * un nombre genérico (p. ej. `ServerID`) no se cataloga solo por el nombre. Cambiarlo requiere revisión jurídica.
 */
import { hostBelongsToDomain, normalizeCookieDomain, normalizeTrackerHostname } from "./privacy-tracker-host-match.js";

export const PUBLIC_AUDIT_V2_TECHNICAL_COOKIES: ReadonlyArray<{
  readonly name: string;
  readonly purpose: string;
  readonly sourceUrl: string;
  readonly reviewedAt: string;
}> = Object.freeze([
  {
    name: "ASP.NET_SessionId",
    purpose: "Identificador de la sesión de ASP.NET (nombre por defecto).",
    sourceUrl: "https://learn.microsoft.com/en-us/dotnet/api/system.web.configuration.sessionstatesection.cookiename",
    reviewedAt: "2026-12-25",
  },
  {
    name: "__RequestVerificationToken",
    purpose: "Protección contra falsificación de peticiones (anti-XSRF) de ASP.NET MVC y Web Pages.",
    sourceUrl: "https://learn.microsoft.com/en-us/aspnet/mvc/overview/security/xsrfcsrf-prevention-in-aspnet-mvc-and-web-pages",
    reviewedAt: "2026-12-25",
  },
]);

/** `true` solo con el nombre exacto y el dominio del propio sitio (él, un subdominio o un ancestro). */
export function isDocumentedTechnicalCookie(name: string, cookieDomain: string, siteHostname: string): boolean {
  if (!PUBLIC_AUDIT_V2_TECHNICAL_COOKIES.some((entry) => entry.name === name)) return false;
  const domain = normalizeCookieDomain(cookieDomain);
  const site = normalizeTrackerHostname(siteHostname);
  if (domain === null || site === null) return false;
  return hostBelongsToDomain(domain, site) || (domain.includes(".") && hostBelongsToDomain(site, domain));
}
