/**
 * Buscador determinista del catálogo de tecnologías (pieza B). Dada una cookie, una clave de almacenamiento o un
 * endpoint, devuelve la entrada única, «no catalogada» o «ambigua». Ninguno de los resultados es un candidato:
 * la finalidad sin entrada única es `not_evaluated`.
 */
import type { TechCatalog } from "./public-audit-v2-tech-catalog.js";
import {
  TECH_CATALOG_NOT_EVALUATED,
  type TechCatalogEndpoint,
  type TechCatalogEntry,
  type TechCatalogLookupResult,
  type TechCatalogQuery,
} from "./public-audit-v2-tech-catalog-types.js";

export function lookupTechCatalog(catalog: TechCatalog, query: TechCatalogQuery): TechCatalogLookupResult {
  const matches = catalog.entries.filter((entry) => matchesQuery(entry, query));
  if (matches.length === 0) return { status: "not_catalogued", purpose: TECH_CATALOG_NOT_EVALUATED };
  if (matches.length > 1) return { status: "ambiguous", purpose: TECH_CATALOG_NOT_EVALUATED, matchCount: matches.length };
  const [entry] = matches;
  return { status: "catalogued", purpose: entry.purpose, entry, catalogVersion: catalog.version };
}

function matchesQuery(entry: TechCatalogEntry, query: TechCatalogQuery): boolean {
  if (query.kind === "storage") {
    return entry.storage.type === query.type && entry.storage.names.some((pattern) => nameMatches(pattern, query.name));
  }
  const hostname = query.hostname.toLowerCase();
  const pathname = query.pathname.toLowerCase();
  return entry.endpoints.some((endpoint) => endpointMatches(endpoint, hostname, pathname));
}

/** Nombre exacto, o patrón `prefijo*` que coincide con cualquier nombre que empiece por ese prefijo. */
function nameMatches(pattern: string, name: string): boolean {
  if (pattern.endsWith("*")) return name.startsWith(pattern.slice(0, -1));
  return name === pattern;
}

/** Host exacto o subdominio por sufijo de dominio completo; ruta exacta o bajo el prefijo por segmentos. */
function endpointMatches(endpoint: TechCatalogEndpoint, hostname: string, pathname: string): boolean {
  const hostMatches = hostname === endpoint.hostname || hostname.endsWith(`.${endpoint.hostname}`);
  const pathMatches = pathname === endpoint.pathPrefix || pathname.startsWith(`${endpoint.pathPrefix}/`);
  return hostMatches && pathMatches;
}
