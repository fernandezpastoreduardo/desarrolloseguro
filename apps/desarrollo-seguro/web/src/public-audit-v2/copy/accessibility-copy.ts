import type {
  PublicAuditAccessibilityCheckCodeV1,
  PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";

/**
 * Copy del bloque «Accesibilidad» (F2). Tres orígenes, en tres objetos (sin textos provisionales: el dictamen n.º 18 los aprobó):
 * - `ACCESSIBILITY_APPROVED_COPY`: literales del dictamen n.º 9 (spec public-audit-v2-accessibility.md, «Texto publicado»).
 *   Se publican sin cambiar una palabra; `N` y `M` marcan los recuentos. La prueba los compara con la spec.
 * - `ACCESSIBILITY_LAMINA_COPY`: rótulos de la lámina UI-0 y de la lámina F2 aprobada.
 * - `ACCESSIBILITY_D18_APPROVED_COPY`: textos del dictamen n.º 18 (Consulta 13 A), que sustituyen a los provisionales.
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
  /** Provisional (lista del abogado, causa de aviso): describe solo lo observado. */
  noticeCoveringPage: "No se pudo evaluar porque un aviso o ventana emergente cubría la página y limitó la lectura de sus elementos.",
  technicalSummary: "Detalle técnico: comprobaciones y versiones",
} as const;

/**
 * Textos aprobados por el dictamen n.º 18 (Consulta 13 A, 2026-12-22; spec §18). Se publican sin retocar puntuación ni
 * mayúsculas. Sustituyen a los provisionales A1-A11 anteriores («decidido por el abogado (dictamen n.º 18), sustituye
 * a la decisión previa»). Los singulares de A7 son la concordancia determinista de los literales del dictamen n.º 9.
 */
export const ACCESSIBILITY_D18_APPROVED_COPY = {
  /** A1: rótulo superior; el título del bloque sigue siendo el del dictamen n.º 9. */
  eyebrow: "Comprobaciones de accesibilidad",
  /** A2: lista cerrada de nombres. «Formulario»: el motor exige un nombre accesible utilizable, no solo la etiqueta. */
  checkNames: {
    language_not_declared: "Declaración del idioma del documento",
    page_title_missing: "Presencia del título de la página",
    image_text_alternative_missing: "Alternativas textuales de las imágenes",
    form_field_name_missing: "Nombre accesible de los campos de formulario",
    link_or_button_name_missing: "Nombre accesible de enlaces y botones",
    viewport_zoom_restricted: "Configuración del zoom de la página",
  } as const satisfies Record<PublicAuditAccessibilityCheckCodeV1, string>,
  /** A2: criterio WCAG de cada nombre. */
  checkCriteria: {
    language_not_declared: "WCAG 3.1.1",
    page_title_missing: "WCAG 2.4.2",
    image_text_alternative_missing: "WCAG 1.1.1",
    form_field_name_missing: "WCAG 4.1.2",
    link_or_button_name_missing: "WCAG 4.1.2",
    viewport_zoom_restricted: "WCAG 1.4.4",
  } as const satisfies Record<PublicAuditAccessibilityCheckCodeV1, string>,
  /** A4: solo con al menos una comprobación evaluada en el perfil. */
  profileWithoutIncidents: "En las comprobaciones evaluadas de este perfil no se ha publicado ninguna incidencia.",
  /** A5: preparados para cuando el motor publique el estado «pendiente de revisión»; hoy la interfaz no los pinta. */
  pendingCheck: "Esta comprobación queda pendiente de revisión.",
  pendingCountSingular: "1 comprobación pendiente de revisión",
  pendingCountPlural: "{N} comprobaciones pendientes de revisión",
  /** A7: concordancia en singular (N = 1) de los literales del dictamen n.º 9 con recuento. */
  singular: {
    imagesTextAlternative:
      "Se ha detectado 1 elemento de imagen para el que la comprobación automática no ha identificado una alternativa textual accesible ni una declaración decorativa reconocida. Su finalidad y la necesidad de dicha alternativa requieren una evaluación contextual.",
    imagesAltOnly: "Se ha detectado 1 imagen sin atributo alt en la página analizada.",
    formFields:
      "Se ha detectado 1 campo de formulario para el que no se ha identificado un nombre accesible mediante los mecanismos evaluados. Esta circunstancia puede dificultar su identificación y utilización por personas que emplean tecnologías de asistencia.",
    link: "enlace",
    button: "botón",
    tileImages: "elemento de imagen",
    tileFields: "campo de formulario",
    tileLinks: "enlace",
    tileButtons: "botón",
    /** Verbo en singular cuando la suma de enlaces y botones es 1. */
    linksAndButtonsVerbPlural: "Se han detectado",
    linksAndButtonsVerbSingular: "Se ha detectado",
  },
  /** A8: peso cero, justo después del texto consolidado. */
  zeroWeight: "Estas comprobaciones son informativas y no modifican la puntuación de la Evaluación global.",
  /** A9: solo en perfiles medidos. */
  observedOn: "Observado el",
  /** A10: limitación esencial, siempre visible. */
  languageScope:
    "Se comprueba la presencia de una declaración de idioma, no la validez de su código ni su correspondencia con el contenido de la página.",
  /** A11: texto consolidado siempre visible. */
  consolidated:
    "Análisis automatizado y limitado de la página de inicio en el estado observado, mediante seis comprobaciones relacionadas con las WCAG. No incluye revisión manual, evaluación del contraste, navegación por teclado ni análisis de otras páginas del sitio. No constituye una certificación de accesibilidad ni una valoración jurídica del sitio.",
  /** A11: título del plegable y enlace de revisión. */
  methodFoldTitle: "Metodología y alcance de las comprobaciones",
  reviewLink: "Solicitar revisión o rectificación",
} as const;

/**
 * Registro técnico del detalle (D-UI-6). Los nombres de campo y los códigos del contrato no se publican (dictamen n.º 18:
 * ni siquiera en el detalle técnico); los valores ausentes se rotulan «Sin dato», nunca con el literal del contrato.
 */
export const ACCESSIBILITY_TECHNICAL_COPY = {
  tableCaption: "Valores por comprobación",
  columns: { check: "Comprobación", state: "Estado", variant: "Variante", counts: "Recuentos", reference: "Criterios WCAG (nivel)" },
  fields: {
    measurementVersion: "Versión de la medición",
    referenceVersion: "Versión de la referencia WCAG",
    status: "Estado de la medición",
    observedAt: "Instante de la observación (UTC)",
    noIssuesPublished: "Todas las comprobaciones sin incidencia",
  },
  statuses: { measured: "Medido", not_measured_failed: "No medido" },
  states: { confirmed_issue: "Incidencia confirmada", no_issue_published: "Sin incidencia publicada", not_evaluated: "No evaluada" },
  variants: { text_alternative: "Nombre accesible completo", alt_attribute_only: "Solo atributo alt" },
  countKeys: { images: "imágenes", fields: "campos de formulario", links: "enlaces", buttons: "botones" } as Record<string, string>,
  yes: "Sí",
  no: "No",
  noData: "Sin dato",
} as const;
