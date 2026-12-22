import type {
  PublicAuditAccessibilityCheckCodeV1,
  PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";

/**
 * Copy del bloque «Accesibilidad» (F2). Tres orígenes, en tres objetos:
 * - `ACCESSIBILITY_APPROVED_COPY`: literales del dictamen n.º 9 (spec public-audit-v2-accessibility.md, «Texto publicado»).
 *   Se publican sin cambiar una palabra; `N` y `M` marcan los recuentos. La prueba los compara con la spec.
 * - `ACCESSIBILITY_LAMINA_COPY`: rótulos de la lámina UI-0 y de la lámina F2 aprobada.
 * - `ACCESSIBILITY_PROVISIONAL_COPY`: textos sin aprobar por el abogado (regla del usuario, 2026-12-22). Cada uno está
 *   anotado en `textos-a-comprobar-por-el-abogado.md` y una prueba exige que coincidan.
 */
export const ACCESSIBILITY_BLOCK_ID = "accessibility";

export const ACCESSIBILITY_APPROVED_COPY = {
  title: "Comprobaciones automáticas de accesibilidad",
  method:
    "Desarrollo Seguro realiza comprobaciones automatizadas y limitadas de determinados aspectos técnicos de accesibilidad sobre la página de inicio, utilizando criterios relacionados con las recomendaciones WCAG.",
  limitations:
    "Este análisis no incluye una revisión manual de accesibilidad, pruebas de navegación mediante teclado, evaluación completa del contraste ni comprobaciones de todos los contenidos y funcionalidades del sitio.",
  legalScope:
    "Los resultados describen características técnicas observadas. No constituyen una declaración de incumplimiento legal ni una certificación de conformidad con la normativa de accesibilidad.",
  revisionRectification:
    "El titular del sitio puede solicitar la revisión de los resultados y una nueva comprobación cuando considere que existe un error o que las circunstancias observadas han cambiado.",
  common:
    "Las comprobaciones técnicas se realizan con independencia del régimen jurídico del titular del sitio web. No se ha determinado mediante este análisis si le resultan exigibles obligaciones legales específicas de accesibilidad.",
  pageScope:
    "Los resultados corresponden exclusivamente a la página de inicio y al estado de carga observados en la fecha indicada. No se han evaluado otras páginas, recorridos de navegación ni estados interactivos del sitio web.",
  noIssues:
    "No se han detectado incidencias en las comprobaciones automáticas de accesibilidad realizadas sobre la página analizada. El resultado no acredita la conformidad con un estándar de accesibilidad ni sustituye una auditoría completa.",
  checks: {
    language_not_declared: {
      title: "Idioma del documento no declarado",
      text: "El documento HTML de la página analizada no declara su idioma principal mediante el atributo correspondiente. Esta circunstancia puede dificultar la interpretación del contenido por tecnologías de asistencia.",
      reference: "WCAG 3.1.1",
    },
    page_title_missing: {
      title: "Página sin título de documento",
      text: "La página analizada carece de un título de documento no vacío que permita identificarla mediante el navegador y las tecnologías de asistencia.",
      reference: "WCAG 2.4.2",
    },
    image_text_alternative_missing: {
      title: "Imágenes sin alternativa textual identificada",
      text: "Se han detectado {N} elementos de imagen para los que la comprobación automática no ha identificado una alternativa textual accesible ni una declaración decorativa reconocida. Su finalidad y la necesidad de dicha alternativa requieren una evaluación contextual.",
      textAltOnly: "Se han detectado {N} imágenes sin atributo alt en la página analizada.",
      reference: "WCAG 1.1.1",
    },
    form_field_name_missing: {
      title: "Campos de formulario sin nombre accesible identificado",
      text: "Se han detectado {N} campos de formulario para los que no se ha identificado un nombre accesible mediante los mecanismos evaluados. Esta circunstancia puede dificultar su identificación y utilización por personas que emplean tecnologías de asistencia.",
      reference: "WCAG 1.3.1, 3.3.2 y 4.1.2",
    },
    link_or_button_name_missing: {
      title: "Enlaces o botones sin nombre accesible identificado",
      text: "Se han detectado {N} enlaces y {M} botones cuyo nombre accesible está vacío según los mecanismos evaluados. Esta circunstancia puede dificultar que determinados usuarios identifiquen su función.",
      note: "Nota: la comprobación no acredita que los nombres existentes sean descriptivos.",
      reference: "WCAG 2.4.4 y 4.1.2",
    },
    viewport_zoom_restricted: {
      title: "Configuración del viewport potencialmente restrictiva del zoom",
      text: "La página analizada declara parámetros de viewport que pueden restringir la ampliación del contenido en determinados navegadores. No se ha comprobado el funcionamiento efectivo de la ampliación ni la existencia de mecanismos alternativos.",
      reference: "WCAG 1.4.4",
    },
  },
} as const satisfies Record<string, unknown>;

/** Rótulos de las láminas UI-0 y F2 aprobadas (nombres de perfil, etiquetas de las fichas de recuento y plegable). */
export const ACCESSIBILITY_LAMINA_COPY = {
  profiles: { mobile: "Móvil de prueba", desktop: "Escritorio de prueba" } as const satisfies Record<PublicAuditAccessibilityProfileV1, string>,
  tiles: { images: "elementos de imagen", fields: "campos de formulario", links: "enlaces", buttons: "botones" },
  notEvaluatedLabel: "No evaluada",
  technicalSummary: "Detalle técnico: comprobaciones y versiones",
} as const;

/**
 * Textos provisionales (regla del usuario de 2026-12-22): sin aprobar por el abogado, en lenguaje llano y sin
 * vocabulario prohibido. Los ids (A1...) son los de la Consulta 13 A y los de `textos-a-comprobar-por-el-abogado.md`.
 */
export const ACCESSIBILITY_PROVISIONAL_COPY = {
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A1)
  eyebrow: "Accesibilidad básica",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A2)
  checkNames: {
    language_not_declared: "Idioma del documento",
    page_title_missing: "Título de la página",
    image_text_alternative_missing: "Alternativa textual de las imágenes",
    form_field_name_missing: "Nombre de los campos de formulario",
    link_or_button_name_missing: "Nombre de los enlaces y botones",
    viewport_zoom_restricted: "Zoom del viewport",
  } as const satisfies Record<PublicAuditAccessibilityCheckCodeV1, string>,
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A3)
  restWithoutIncidents: "En las demás comprobaciones de esta lista no se ha publicado ninguna incidencia durante el análisis.",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A4)
  profileWithoutIncidents: "En este perfil no se ha publicado ninguna incidencia en las comprobaciones evaluadas.",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A5)
  unconfirmedCandidate: "Se observó un posible problema que no pudo confirmarse; queda pendiente de revisión y no se publica como incidencia.",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A7a)
  singularImagesTextAlternative:
    "Se ha detectado 1 elemento de imagen para el que la comprobación automática no ha identificado una alternativa textual accesible ni una declaración decorativa reconocida. Su finalidad y la necesidad de dicha alternativa requieren una evaluación contextual.",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A7b)
  singularImagesAltOnly: "Se ha detectado 1 imagen sin atributo alt en la página analizada.",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A7c)
  singularFormFields:
    "Se ha detectado 1 campo de formulario para el que no se ha identificado un nombre accesible mediante los mecanismos evaluados. Esta circunstancia puede dificultar su identificación y utilización por personas que emplean tecnologías de asistencia.",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A7d)
  singularLink: "enlace",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A7e)
  singularButton: "botón",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A7f)
  singularTileImages: "elemento de imagen",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A7g)
  singularTileFields: "campo de formulario",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A7h)
  singularTileLinks: "enlace",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A7i)
  singularTileButtons: "botón",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A8)
  zeroWeight: "Estas comprobaciones se muestran a título informativo y no modifican la evaluación global.",
  // PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (A9)
  observedOn: "Observado el",
} as const;

/** Registro técnico del detalle (D-UI-6): nombres del contrato, sin traducir. */
export const ACCESSIBILITY_TECHNICAL_COPY = {
  tableCaption: "Valores crudos por comprobación",
  columns: { code: "code", state: "state", variant: "variant", counts: "counts", reference: "WCAG (nivel)" },
  profileCaption: (profile: string) => `Perfil ${profile}`,
} as const;
