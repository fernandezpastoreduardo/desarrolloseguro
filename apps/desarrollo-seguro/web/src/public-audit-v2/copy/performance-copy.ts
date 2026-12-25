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
 * Textos aprobados por el abogado (dictamen n.º 18, Consulta 13, sección B), literales. B1-B11 más el texto global del
 * bloque y el texto asociado a la puntuación técnica (B6). «Sin dato» es el estado de una métrica sin valor. Ninguno
 * nombra campos del contrato (`transferBytes`, `score`, `null`): esos nombres solo existen en la documentación interna.
 */
export const PERFORMANCE_APPROVED_COPY = {
  /** Texto global, visible bajo el título del bloque. */
  globalNote: "Mediciones realizadas en condiciones de prueba. Los resultados pueden variar según el dispositivo, la conexión y el contenido servido por la página.",
  /** B1. Perfil móvil con limitación simulada. */
  throttlingMobile: "Perfil móvil con condiciones simuladas de conexión y procesamiento.",
  /** B2. Perfil de escritorio sin limitación. */
  throttlingDesktop: "Sin limitaciones adicionales de conexión ni de procesamiento aplicadas por la prueba.",
  /** B3. Causa de `not_measured_budget`. */
  causeBudget: "No se obtuvo una medición completa dentro del tiempo previsto para esta etapa.",
  /** B4. Causa de `not_measured_failed`. */
  causeFailed: "No se pudo completar la medición en esta ocasión.",
  /** B5. Tiempo hasta el primer byte (la métrica es `responseStart − startTime` de la entrada de navegación). */
  ttfb: "Tiempo hasta recibir el primer byte (TTFB)",
  /** B6. Rótulo de la puntuación técnica por perfil (solo en el detalle técnico). */
  scoreLabel: "Puntuación técnica de rendimiento del perfil (0–100)",
  /** B6. Texto asociado a la puntuación, junto a ella. */
  scoreNote: "Esta puntuación corresponde a la medición técnica de rendimiento del perfil y no equivale a la Evaluación global de DesarrolloSeguro.",
  /** B7. Título de la comparativa. */
  comparisonTitle: "Móvil y escritorio, lado a lado",
  /** B8. Título del plegable técnico. */
  technicalSummary: "Detalle técnico: mediciones de rendimiento",
  /** B9. Título de la tabla de valores del detalle técnico. */
  rawValuesTitle: "Valores numéricos por perfil",
  /** B10. Pie con las unidades (detalle técnico). */
  unitsNote: "Tiempos en milisegundos (ms), CLS sin unidad, datos transferidos en bytes y puntuación en una escala de 0 a 100. Cuando un valor no está disponible, se indica como Sin dato.",
  /** B11. Nota de escala de las barras comparativas (visible bajo la comparativa solo cuando hay barras). */
  scaleNote: "Las barras solo permiten comparar móvil y escritorio dentro de una misma medición. No son comparables entre mediciones diferentes.",
  /** Estado de una métrica sin valor (nunca cero). */
  noData: "Sin dato",
} as const;

/**
 * Medición parcial (corte por tiempo). Textos en registro llano aún sin aprobar: anotados como PERF3-1 a PERF3-3 en
 * `textos-a-comprobar-por-el-abogado.md` hasta que el abogado los apruebe o los sustituya.
 */
export const PERFORMANCE_PARTIAL_COPY = {
  /** PERF3-1. Explicación bajo la ficha del perfil. */
  cause: "La prueba llegó a su tiempo límite antes de terminar. Estas cifras son lo observado hasta ese momento: donde dice «al menos», el valor real puede ser mayor. Este perfil no recibe puntuación.",
  /** PERF3-2. Delante de cada cifra que es una cota inferior. */
  atLeast: "al menos",
  /** PERF3-3. Estado en la fila de evidencia. */
  evidenceStatus: "medición parcial: se agotó el tiempo",
} as const;

/** Rótulos del detalle técnico: registro técnico en español, sin nombres de campos del contrato. */
export const PERFORMANCE_TECHNICAL_COPY = {
  fieldColumn: "Dato",
  state: "Estado de la medición",
  throttling: "Condiciones de la prueba",
  scoringVersion: "Versión del cálculo de la puntuación",
  observedAt: "Observado el (UTC)",
  evidenceRef: "Referencia de la evidencia",
} as const;
