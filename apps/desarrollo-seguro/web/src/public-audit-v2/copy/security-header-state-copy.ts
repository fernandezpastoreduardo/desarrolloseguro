/**
 * Textos de los tres estados de una cabecera de seguridad: no existe, existe pero no protege, aplicable.
 * Provisional hasta que los revise el abogado (textos-a-comprobar-por-el-abogado.md). Nunca dicen «ausente» si existe.
 */
export const SECURITY_HEADER_STATE_COPY = {
  states: {
    absent: "no existe",
    present_not_effective: "existe pero no protege lo suficiente",
    applicable: "aplicable",
    unknown_presence: "no cumple el listón (sin dato de si existe)",
  },
  hsts: {
    title: "La cabecera HSTS existe pero no protege lo suficiente",
    description: "La respuesta HTTPS incluye Strict-Transport-Security, pero su valor no alcanza el criterio publicado de este análisis.",
  },
  referrerPolicy: {
    title: "La política de referencia existe pero no limita lo suficiente",
    description: "La respuesta HTTPS incluye Referrer-Policy, pero su valor no alcanza el criterio publicado de este análisis.",
  },
  csp: {
    /** Se añade al literal aprobado «no se observó una política CSP aplicable en la respuesta examinada». */
    existsPrefix: "Sí existe una cabecera Content-Security-Policy, pero solo define:",
    onlyFraming: "solo limita desde qué páginas puede incrustarse este sitio en un marco (frame-ancestors); no restringe de dónde se cargan scripts ni otros recursos.",
    notStrict: "no alcanza el listón de una política estricta sobre scripts y recursos.",
    noDirectives: "no contiene directivas reconocidas.",
  },
} as const;
