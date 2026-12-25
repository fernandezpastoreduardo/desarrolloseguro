/** Copy del bloque «Recorrido del consentimiento» (lámina UI-0 aprobada, bloque 50). */
export const CONSENT_JOURNEY_COPY = {
  /** Texto provisional: las fases que esta versión no ejecuta, en una sola línea. */
  notExecutedLine: (labels: readonly string[]) =>
    `${labels.length === 1 ? "La fase" : "Las fases"} «${labels.join("» y «")}» no ${labels.length === 1 ? "forma parte" : "forman parte"} de esta versión del informe y no ${labels.length === 1 ? "afecta" : "afectan"} a la nota.`,
  id: "consent-journey",
  eyebrow: "El aviso de cookies",
  title: "Qué pasó antes y después de elegir",
  meaning: "Probamos la web en cuatro momentos. En cada uno anotamos si hay algo guardado en tu navegador sin que lo hayas aceptado.",
  listLabel: "Cuatro fases del consentimiento",
  phaseCaptions: {
    before_consent: "Entramos sin tocar nada.",
    rejected: "Pulsamos «Rechazar» y miramos qué sigue activo.",
    accepted: "Pulsamos «Aceptar».",
    withdrawn: "Retiramos el consentimiento ya dado.",
  },
  /** Textos aprobados por el desarrollador para la fase observada sin resultados y para la no observada. */
  observedWithoutResults: "Probamos esta fase, pero no hay resultados que podamos publicar.",
  notObserved: "No pudimos probar esta fase esta vez. No cuenta ni a favor ni en contra.",
  /** INC56, provisional: leyenda de la fase cuando se buscó el control de rechazo y no se localizó. */
  rejectSearchedCaption: "Buscamos un control para rechazar.",
  technicalSummary: "Detalle técnico: observaciones por fase",
  noObservations: "No hay observaciones publicadas para esta fase.",
} as const;
