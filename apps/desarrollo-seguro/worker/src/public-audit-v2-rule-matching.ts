/** Coincidencias compartidas por las reglas de finalidad y de tecnología por petición. Funciones puras. */

/** Host exacto o subdominio por sufijo de dominio completo: `x.google-analytics.com` sí, `evilgoogle-analytics.com` no. */
export function hostMatches(hostname: string, listedHosts: readonly string[]): boolean {
  return listedHosts.some((listed) => hostname === listed || hostname.endsWith(`.${listed}`));
}

/** Ruta exacta o ruta bajo el prefijo por segmentos: `/collect/x` sí, `/collection` no. */
export function pathMatches(pathname: string, pathPrefix: string): boolean {
  return pathname === pathPrefix || pathname.startsWith(`${pathPrefix}/`);
}
