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
 * PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (B1-B11, sección «Bloque «Cuánto tarda en cargar» (F1/F1b)»).
 * Textos de interfaz sin aprobación jurídica (Consulta 13, sección B). Por decisión del usuario (2026-12-22) no bloquean
 * el registro del bloque. `PERFORMANCE_PROVISIONAL_IDS` enlaza cada Id de la lista con su clave; la prueba
 * `performance-copy-register.spec.ts` compara cada texto con la tabla de la lista.
 */
export const PERFORMANCE_PROVISIONAL_COPY = {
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
  /** B9. Título de la tabla de valores del detalle técnico. */
  rawValuesTitle: "Valores crudos por perfil",
  /** B10. Pie con las unidades (detalle técnico). */
  unitsNote: "Unidades del contrato: tiempos en ms, cls sin unidad, transferBytes en bytes, score entero 0-100 o null.",
  /** B11. Nota de escala de las barras comparativas (visible bajo la comparativa). */
  scaleNote: "La longitud de las barras solo sirve para comparar móvil y escritorio dentro de cada medición; no se pueden comparar barras de mediciones distintas.",
} as const;

/** Id de la lista del abogado -> clave de `PERFORMANCE_PROVISIONAL_COPY`. */
export const PERFORMANCE_PROVISIONAL_IDS = {
  B1: "throttlingMobile",
  B2: "throttlingDesktop",
  B3: "causeBudget",
  B4: "causeFailed",
  B5: "ttfb",
  B6: "scoreLabel",
  B7: "comparisonTitle",
  B8: "technicalSummary",
  B9: "rawValuesTitle",
  B10: "unitsNote",
  B11: "scaleNote",
} as const satisfies Record<string, keyof typeof PERFORMANCE_PROVISIONAL_COPY>;

/** Registro técnico del detalle (D-UI-6): nombres del contrato, sin traducir. */
export const PERFORMANCE_TECHNICAL_COPY = {
  fieldColumn: "Campo",
} as const;
