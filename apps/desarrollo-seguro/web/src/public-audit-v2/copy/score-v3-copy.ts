import { CAP_TEXT_39 } from "@desarrolloseguro/core/public-audit-rubric-v4-copy";

/**
 * Textos de la nota V3 («Evaluación global») del veredicto. Literales versionados del dictamen n.º 16 del abogado
 * (2026-12-22; agentic-guidelines/desarrollo-seguro/legal-dictamen-16-etapa-consentimiento-evaluacion-global.md), apartados D1, D3, D4, D5 y D6. Se copian exactos: no se parafrasean ni se generan.
 * Decidido por el abogado (dictamen 16), sustituye a las decisiones previas (norma 32).
 */
export const SCORE_V3_COPY = {
  /** D6: etiqueta junto a la nota. */
  provisionalLabel: "Provisional",
  /** Nota única (NOTA1): indicio en un control de apoyo de Privacidad. Provisional, pendiente del abogado. */
  candidateNotDeducted: "Privacidad: indicio observado, no resta.",
  /** Dictamen 44, B. Literales: tecnologías previas con el aviso ya visible. */
  installedBeforeChoiceTitle:
    "Hallazgo jurídico acreditado: tecnologías sujetas a consentimiento instaladas antes de una elección pese a existir un aviso visible.",
  installedBeforeChoiceText:
    "Se observaron tecnologías sujetas a consentimiento antes de que se realizara una elección, aunque el aviso de consentimiento ya era visible. La presencia del aviso no acredita por sí sola que se hubiera obtenido consentimiento válido antes de la instalación. Este resultado se refiere al comportamiento observado y no determina por sí solo la existencia de una infracción administrativa.",
  /** Dictamen 45. Literales: antes de mostrarse el aviso, y orden distinto entre cargas. */
  installedBeforeNoticeTitle: "Instalación antes de mostrar el aviso de consentimiento",
  installedBeforeNoticeText:
    "Se observaron tecnologías sujetas a consentimiento antes de que se mostrara el aviso de consentimiento y antes de que se realizara una elección. El resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa.",
  noticeOrderDiscordantText:
    "El orden de aparición del aviso y de las tecnologías varió entre las cargas. En una de las cargas se observaron tecnologías sujetas a consentimiento antes de mostrarse el aviso, pero el orden observado no fue concordante entre las cargas realizadas. No se aplica la penalización.",
  /** Control L4 (dictamen 47 y su corrección; literales). */
  firstLayerTitle: "Hallazgo jurídico acreditado: ausencia de opción equivalente de rechazo en la primera capa.",
  firstLayerText:
    "El aviso ofrecía aceptar todas las cookies, pero no una opción clara y equivalente para rechazarlas en la misma capa. Aceptar y rechazar deben presentarse de forma equivalente. Este resultado describe el aviso observado y no determina por sí solo la existencia de una infracción administrativa.",
  firstLayerBehindConfigureText:
    "El aviso ofrecía aceptar todas las cookies en la primera capa, pero la opción para rechazarlas solo estaba disponible después de pulsar «Configurar». Conforme al criterio aplicado en este informe, aceptar y rechazar deben presentarse de forma equivalente.",
  /** Sustituto elegido en dos cargas y el seguimiento persiste (dictamen 48; literal). */
  firstLayerSubstitutePersistsText: (button: string) =>
    `El aviso ofrecía aceptar todas las cookies y, en lugar de «Rechazar», la opción «${button}», sin explicar claramente qué finalidades excluía. Después de seleccionarla en dos cargas independientes, se siguieron observando tecnologías de seguimiento o publicidad. Este resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa.`,
  /** Sustituto de «Rechazar» sin probar, solo con «No evaluada» (dictamen 48; literal). */
  firstLayerSubstituteUntestedText: (button: string) =>
    `El aviso ofrecía «${button}» en lugar de «Rechazar». En este análisis no se ha comprobado si esa opción detiene el seguimiento y la publicidad.`,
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
  /** D3: literales de tope; se identifica por el valor máximo (39 o 50). */
  capSentence39: CAP_TEXT_39,
  /** Dictamen 44, 3: texto de criterio que acompaña al tope 39. */
  capCriterion39: "El tope de 39 solo se aplica cuando dos cargas limpias y concordantes acreditan tanto la instalación previa de tecnologías sujetas a consentimiento como la ausencia observable de un mecanismo de consentimiento en la primera capa y durante el periodo de observación.",
  capSentence50: "La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado: después de seleccionar «Rechazar», se observaron tecnologías de seguimiento que continuaron instalándose o transmitiéndose. El límite se refiere al resultado de esta evaluación y no constituye una resolución sancionadora.",
  /** Provisional (lista del abogado, INF6-1): dictamen 44, 2 sin afirmar actividad posterior cuando solo hay presencia. */
  capSentence50Presence: "La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado: después de seleccionar «Rechazar», se observaron tecnologías de seguimiento que seguían presentes en el navegador. El límite se refiere al resultado de esta evaluación y no constituye una resolución sancionadora.",
  /** Dictamen 16, D3: tope de 50 cuya causa no tiene literal propio. */
  capSentence50Generic: "La metodología de DesarrolloSeguro limita esta nota a un máximo de 50 sobre 100 por un hallazgo acreditado que se detalla en este informe.",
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

/** Cobertura de la nota global (dictamen 53, 18): esas comprobaciones son las que puntúan. */
export function scoringCoverageSentence(resolved: number, total: number): string {
  return `${resolved} de ${total} comprobaciones que puntúan resueltas.`;
}

export type ScoreCapValue = 39 | 50;

export function isScoreCapValue(value: number): value is ScoreCapValue {
  return value === 39 || value === 50;
}

export function scoreCapSentence(cap: ScoreCapValue): string {
  return cap === 39 ? SCORE_V3_COPY.capSentence39 : SCORE_V3_COPY.capSentence50;
}
