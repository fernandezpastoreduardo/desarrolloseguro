/** Textos llanos de la cabecera y del veredicto del informe. Copy aprobado en la lámina UI-0 («copy nuevo»). */
export const VERDICT_COPY = {
  headerEyebrow: "Informe de análisis",
  verdictEyebrow: "Veredicto",
  /** Denominación de la nota global (dictamen #15, B.5; decidido por el abogado, sustituye a «Evaluación global»). */
  scoreName: "Evaluación global",
  /** Pie aprobado por el abogado (dictamen #15, B.5), literal, bajo la nota global. */
  scoreFootnote: "Resultado basado en las comprobaciones y criterios definidos en la metodología de DesarrolloSeguro.",
  /** Se muestra siempre junto a la nota: la cifra no es una certificación (norma 19 y spec §5). */
  scoreExplanation: "Es una nota de 0 a 100 sobre lo que pudimos comprobar desde fuera. No es una certificación ni un sello.",
  /** Se muestra en el bloque de método (rediseño RD-1). */
  unmeasuredSentence: "Lo que no se pudo medir no suma ni resta.",
  noScoreTitle: "Nota no disponible con la evidencia actual",
  /** Alcance, encima del dominio (provisional, RS-1): todo informe publicado analizó solo la portada. */
  pageScope: (date: string, time: string) => `Analizamos solo la portada de esta web, el ${date} a las ${time} UTC.`,
  countsLabel: "Recuento por nivel",
  countLegal: "Hallazgos jurídicos acreditados",
  countPending: "Pendientes de confirmar o de revisar",
  countUnmeasured: "Comprobaciones sin medir",
  capsHeading: "Límites aplicados por hechos acreditados",
  capsGroupLabel: "Límites de nota por severidad acreditada",
  disclaimer: "El resultado describe esta observación acotada; no certifica el sitio ni garantiza seguridad completa.",
} as const;
