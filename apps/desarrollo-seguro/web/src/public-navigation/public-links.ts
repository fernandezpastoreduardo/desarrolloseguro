// Enlaces del sitio público. Este módulo lo importa siempre el shell V2 (vía public-navigation), así que
// queda en el paquete de entrada: los paquetes diferidos (informe y portal) lo reutilizan sin generar un
// chunk propio. Un módulo compartido solo por paquetes diferidos se emitía aparte (https-url-*.js, 141 B).

export const LINKS = [
  { href: "/desarrollo-seguro/", label: "Inicio" },
  { href: "/desarrollo-seguro/metodologia.html", label: "Qué hacemos" },
  { href: "/desarrollo-seguro/para-personas.html", label: "Para personas" },
  { href: "/desarrollo-seguro/para-empresas.html", label: "Para empresas" },
  { href: "/desarrollo-seguro/actualidad.html", label: "Actualidad" },
];

export const FOOTER_LINKS = [
  ...LINKS,
  { href: "/app/", label: "Analizar una web" },
  { href: "/desarrollo-seguro/politica-de-privacidad.html", label: "Política de privacidad" },
];

/**
 * Defensa en profundidad: cualquier `href` construido con datos del informe pasa por aquí.
 * Solo se acepta una URL absoluta con esquema https; javascript:, data:, http:, cadenas vacías
 * o valores que no se pueden interpretar devuelven undefined (el llamador muestra texto sin enlace).
 */
export function httpsUrlOrUndefined(value: string | null | undefined): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) return undefined;
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}
