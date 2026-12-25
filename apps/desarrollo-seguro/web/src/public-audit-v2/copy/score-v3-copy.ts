import { buildPublicAuditTechnicalCapNoteV1 } from "@desarrolloseguro/core/public-audit-technical-cap-note-v1";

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
  /** Dictamen 40, B3: tope jurídico de 39 (consentimiento previo). */
  capLegal39: "La evaluación global está limitada a un máximo de 39 sobre 100 por un hallazgo jurídico acreditado relacionado con la obtención del consentimiento previo, conforme a los criterios de evaluación de DesarrolloSeguro.",
  /**
   * Dictamen 40, B3: tope de 50 por deber de información. Sin cablear: hoy ningún hallazgo tiene ese origen (el único
   * tope jurídico de 50 que emite el motor es de consentimiento) y la frase sería inexacta sobre el sitio auditado.
   */
  capInformationDuty50: "La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado relacionado con el deber de información, conforme a los criterios de evaluación de DesarrolloSeguro.",
  /** D3 (dictamen 16): sin origen identificable en el informe o, con 50, origen jurídico sin literal propio. */
  capUnattributed39: "La metodología de DesarrolloSeguro limita esta nota a un máximo de 39 sobre 100 por un hallazgo acreditado que se detalla en este informe.",
  capUnattributed50: "La metodología de DesarrolloSeguro limita esta nota a un máximo de 50 sobre 100 por un hallazgo acreditado que se detalla en este informe.",
  /** D3: texto del control que lleva al hallazgo del tope (solo con `appliedCapFindingRef` y tarjeta legal en el informe). */
  capFindingLink: "Consultar el hallazgo que determina este límite.",
  /** D4: etiqueta y texto de informes con nota de una versión anterior de la metodología. */
  previousMethodologyLabel: "Metodología anterior",
  previousMethodologyText:
    "Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.",
  /** D5: etiqueta y texto genérico de respaldo cuando no hay nota. */
  noScoreLabel: "Sin nota",
  noScoreFallback: "No se dispone de resultados suficientes para calcular una nota mediante la metodología aplicable a este análisis.",
  /** Dictamen 39, apartado 7: aviso de informes V3 sin la dimensión Seguridad. Literal; no recalcula la nota. */
  rubricWithoutSecurityText:
    "Rúbrica anterior. Este informe se calculó con una versión de la metodología que no incorporaba la dimensión Seguridad. La nota no debe interpretarse como una evaluación completa de los controles de Seguridad ni compararse directamente con informes calculados con la metodología actual.",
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

/** Origen del hallazgo que produce el tope; `null` si el informe publicado no lo identifica. */
export type ScoreCapOrigin = "legal" | "technical" | null;

export function scoreCapSentence(cap: ScoreCapValue, origin: ScoreCapOrigin): string {
  if (origin === "technical") return buildPublicAuditTechnicalCapNoteV1(cap);
  if (origin === "legal" && cap === 39) return SCORE_V3_COPY.capLegal39;
  return cap === 39 ? SCORE_V3_COPY.capUnattributed39 : SCORE_V3_COPY.capUnattributed50;
}
