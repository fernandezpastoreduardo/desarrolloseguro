/** Textos llanos de la cabecera y del veredicto del informe. Copy aprobado en la lámina UI-0 («copy nuevo»). */
export const VERDICT_COPY = {
  headerEyebrow: "Informe de análisis",
  verdictEyebrow: "Veredicto",
  /** Se muestra siempre junto a la nota: la cifra no es una certificación (norma 19 y spec §5). */
  scoreExplanation: "Es una nota de 0 a 100 sobre lo que pudimos comprobar desde fuera. No es una certificación ni un sello.",
  capsLegalSentence: "Hay un incumplimiento legal acreditado, y eso limita la nota máxima posible.",
  unmeasuredSentence: "Lo que no se pudo medir no suma ni resta.",
  noScoreTitle: "Nota no disponible con la evidencia actual",
  countsLabel: "Recuento por nivel",
  countLegal: "Incumplimiento legal acreditado",
  countPending: "Pendientes de confirmar o de revisar",
  countUnmeasured: "Comprobaciones sin medir",
  capsHeading: "Límites aplicados por hechos acreditados",
  capsGroupLabel: "Límites de nota por severidad acreditada",
  disclaimer: "El resultado describe esta observación acotada; no certifica el sitio ni garantiza seguridad completa.",
} as const;
