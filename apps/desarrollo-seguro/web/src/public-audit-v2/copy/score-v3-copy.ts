/**
 * Textos de la nota V3 («Evaluación global») del veredicto. Literales versionados del dictamen n.º 16 del abogado
 * (2026-12-22; agentic-guidelines/desarrollo-seguro/legal-dictamen-16-etapa-consentimiento-evaluacion-global.md), apartados D1, D3, D4, D5 y D6. Se copian exactos: no se parafrasean ni se generan.
 * Decidido por el abogado (dictamen 16), sustituye a las decisiones previas (norma 32).
 */
export const SCORE_V3_COPY = {
  /** D6: etiqueta junto a la nota. */
  provisionalLabel: "Provisional",
  /** D6: texto breve. */
  provisionalShort: "Nota calculada con las comprobaciones que se pudieron evaluar.",
  /** Título del plegable de D6 (rótulo de interfaz, sin contenido jurídico). */
  provisionalSummary: "Qué significa que la nota sea provisional",
  /** D6: párrafo ampliado del plegable. */
  provisionalExtended:
    "Esta nota se ha calculado a partir de las comprobaciones que han podido evaluarse durante el análisis. Algunas comprobaciones no han podido completarse o no disponen de información suficiente para emitir una conclusión. Los aspectos no evaluados no se consideran favorables ni desfavorables. La nota podrá variar cuando se disponga de información adicional o se realice un nuevo análisis.",
  /** D6: segundo párrafo cuando conviven tope acreditado y nota provisional. */
  provisionalWithCap:
    "La nota también incorpora las limitaciones de puntuación derivadas de los hallazgos acreditados en este informe. Su carácter provisional se debe exclusivamente a las comprobaciones que permanecen pendientes de resolución. Un informe provisional no invalida los hallazgos que hayan sido acreditados de manera independiente.",
  /** D3: texto del control que lleva al hallazgo del tope (solo con `appliedCapFindingRef` y tarjeta legal en el informe). */
  capFindingLink: "Consultar el hallazgo que determina este límite.",
  /** D4: etiqueta y texto de informes con nota de una versión anterior de la metodología. */
  previousMethodologyLabel: "Metodología anterior",
  previousMethodologyText:
    "Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.",
  /** D5: etiqueta y texto genérico de respaldo cuando no hay nota. */
  noScoreLabel: "Sin nota",
  noScoreFallback: "No se dispone de resultados suficientes para calcular una nota mediante la metodología aplicable a este análisis.",
} as const;

/** Tope máximo de nota admitido por D3: la metodología solo emite 39 o 50. */
/** D1: cobertura en cifras. N = comprobaciones resueltas, M = comprobaciones previstas; nunca un porcentaje. */
export function scoreCoverageSentence(resolved: number, total: number): string {
  return `${resolved} de ${total} comprobaciones resueltas.`;
}

export type ScoreCapValue = 39 | 50;

export function isScoreCapValue(value: number): value is ScoreCapValue {
  return value === 39 || value === 50;
}

/**
 * Origen del tope, según el hallazgo que lo determina en el informe publicado:
 * - `technical`: hallazgo técnico acreditado (certificado, HTTPS, TLS…; dictámenes 24 y 38 p.6).
 * - `legal`: hallazgo legal acreditado (dictamen 16, literal jurídico).
 * - `unknown`: el informe no permite identificar el hallazgo; se usa el literal jurídico, sin frase inventada.
 */
export type ScoreCapOrigin = "legal" | "technical" | "unknown";

/** D3: fragmento que sigue a «por» según el origen del tope. */
const CAP_PHRASE_BY_ORIGIN: Record<ScoreCapOrigin, string> = {
  legal: "por un hallazgo acreditado",
  technical: "por una deficiencia técnica acreditada",
  unknown: "por un hallazgo acreditado",
};

/** D3: literal completo del tope 39 o 50 con el origen indicado. El origen es obligatorio: no hay valor por defecto. */
export function scoreCapSentence(cap: ScoreCapValue, origin: ScoreCapOrigin): string {
  return `La metodología de DesarrolloSeguro limita esta nota a un máximo de ${cap} sobre 100 ${CAP_PHRASE_BY_ORIGIN[origin]} que se detalla en este informe.`;
}
