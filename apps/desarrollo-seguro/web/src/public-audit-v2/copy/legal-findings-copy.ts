/** Copy llano (D-UI-6) de los bloques de hallazgos (lámina UI-0). El título y la explicación del bloque acreditado son literales del dictamen 39, p.2. */
export const LEGAL_FINDINGS_COPY = {
  eyebrow: "Lo más importante",
  title: "Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro",
  meaning: "La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.",
} as const;

export const LEGAL_PROCEDURE_COPY = {
  eyebrow: "La norma",
  title: "Normativa y procedimiento",
} as const;

export const PENDING_FINDINGS_COPY = {
  eyebrow: "Por confirmar",
  title: "Pendiente de confirmar y pistas de revisión",
  meaning: "No se ha observado un incumplimiento en las comprobaciones realizadas. Este resultado queda pendiente y no se publica como hallazgo jurídico acreditado.",
  /** Texto de los candidatos y de las pistas (se conservan los textos aprobados anteriores). */
  candidateNotice: "Este candidato no se presenta como hecho acreditado y no forma parte de la puntuación.",
  hintsIntro: "Son pistas de Luna para orientar una revisión. No son hechos acreditados ni modifican la nota.",
} as const;

export const TECHNICAL_FINDINGS_SUMMARY = "Otros hechos acreditados";
export const SCORE_BASIS_SUMMARY = "Cómo se formó la nota";
