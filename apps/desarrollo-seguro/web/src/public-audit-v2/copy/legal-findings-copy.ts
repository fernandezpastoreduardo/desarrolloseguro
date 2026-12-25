/** Copy llano (D-UI-6) de los bloques de hallazgos (lámina UI-0). El título y la explicación del bloque acreditado son literales del dictamen 39, p.2. */
export const LEGAL_FINDINGS_COPY = {
  eyebrow: "Lo más importante",
  title: "Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro",
  meaning: "La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.",
} as const;

export const LEGAL_PROCEDURE_COPY = {
  eyebrow: "La norma",
  title: "Alcance jurídico y metodología",
} as const;

/**
 * Alcance de los hallazgos jurídicos (dictamen 41, p.2): fuera de la tarjeta. Redacción llana propia, limitada a los
 * temas fijados: aplicación territorial, art. 22.2 LSSI, almacenamiento técnico exento, consentimiento previo y
 * competencia de la autoridad.
 */
export const LEGAL_SCOPE_PARAGRAPHS: readonly string[] = [
  "El precepto, la calificación y la autoridad indicados se aplican si el titular opera en España; si lo rige la normativa de otro país, pueden ser otros.",
  "El artículo 22.2 de la LSSI permite guardar o leer información en el dispositivo de una persona cuando antes se le ha informado con claridad y ha dado su consentimiento.",
  "El consentimiento se tiene que obtener antes de instalar o leer una cookie u otra tecnología parecida, no después.",
  "No necesita consentimiento el almacenamiento técnico que solo sirve para transmitir la comunicación o que es estrictamente necesario para prestar el servicio que la persona ha pedido. El informe no evalúa la finalidad de la cookie ni las exenciones del artículo 22.2 de la LSSI.",
  "La calificación definitiva corresponde a la Agencia Española de Protección de Datos (AEPD).",
];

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
