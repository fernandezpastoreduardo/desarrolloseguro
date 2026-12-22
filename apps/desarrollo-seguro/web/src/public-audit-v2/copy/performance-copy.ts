/**
 * Copy del bloque «Cuánto tarda en cargar» (rendimiento, F1). Los literales de `PERFORMANCE_COPY` proceden del
 * bloque 100 de la lámina UI-0 aprobada (`references/vista-informe-v2-v1.html`) y de la spec §4.4; la prueba
 * `performance-copy.spec.ts` los compara con esa lámina. Las etiquetas técnicas solo se usan en el detalle técnico.
 */
export const PERFORMANCE_COPY = {
  id: "performance",
  eyebrow: "Rendimiento",
  title: "Cuánto tarda en cargar",
  meaning: "Medimos la carga de la página en un móvil y en un ordenador de prueba. Cada cifra va con su unidad; si no se midió, no hay cifra.",
  profiles: {
    mobile: "Móvil de prueba",
    desktop: "Escritorio de prueba",
  },
  metrics: {
    fcpMs: "Primer contenido (FCP)",
    lcpMs: "Contenido principal (LCP)",
    cls: "Saltos de diseño (CLS)",
    tbtMs: "Bloqueo (TBT)",
    transferBytes: "Peso transferido",
  },
} as const;

/**
 * Textos de interfaz sin aprobar (Consulta 13, sección B). PENDIENTE de aprobación (Consulta 13 B): mientras exista
 * este objeto, el bloque no se registra en el informe (F1b lo registrará con los textos aprobados).
 */
export const PERFORMANCE_PENDING_COPY = {
  /** B1. Limitación del perfil móvil. */
  throttlingMobile: "Conexión móvil lenta simulada y procesador limitado",
  /** B2. Perfil de escritorio sin limitación. */
  throttlingDesktop: "Sin limitación de conexión ni de procesador",
  /** B3. Causa de `not_measured_budget`. */
  causeBudget: "No se midió porque el análisis alcanzó el tiempo máximo previsto para esta etapa.",
  /** B4. Causa de `not_measured_failed`. */
  causeFailed: "No se pudo completar la medición en esta ocasión.",
  /** B5. Nombre llano de TTFB. */
  ttfb: "Primera respuesta del servidor",
  /** B6. Rótulo de la puntuación por perfil (solo en el detalle técnico). */
  scoreLabel: "Puntuación de la herramienta de medición (0-100)",
  /** B7. Título de la comparativa. */
  comparisonTitle: "Móvil y escritorio, lado a lado",
  /** B8. Título del plegable técnico. */
  technicalSummary: "Detalle técnico: mediciones de rendimiento",
} as const;

/** Registro técnico del detalle (D-UI-6): nombres del contrato, sin traducir. */
export const PERFORMANCE_TECHNICAL_COPY = {
  tableCaption: "Valores crudos por perfil",
  fieldColumn: "Campo",
  unitsNote: "Unidades del contrato: tiempos en ms, cls sin unidad, transferBytes en bytes, score entero 0-100 o null.",
} as const;
