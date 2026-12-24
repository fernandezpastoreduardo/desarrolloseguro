/**
 * Textos del resumen «Notas por partes» del veredicto (UI-22 y UI-23). Copy literal del dictamen #15, B.4 (decidido
 * por el abogado y por el desarrollador el 2026-12-22): sustituye a la frase y a la etiqueta únicas de UI-22. No se
 * reutilizan los estados de `REPORT_STATE_COPY`, reservados para dimensiones que existan y no se puedan calcular.
 */
export const DIMENSION_SUMMARY_COPY = {
  title: "Notas por partes",
  subtitle: "Dimensiones previstas para futuras versiones de la evaluación.",
  sentence: "Todavía no calculamos puntuaciones independientes por dimensión. La nota actual se basa únicamente en las comprobaciones disponibles.",
  /** «Previsto»: dimensión sin metodología definida; «Próximamente»: dimensión con metodología en curso. Mismo estilo neutro. */
  stateLabels: { planned: "Previsto", soon: "Próximamente" },
  /** Estado corto de una parte con notas publicadas (spec de UI 6.3). Rótulos de interfaz, sin contenido jurídico. */
  statusLabels: { scored: "Medida", not_evaluated: "No evaluada", not_applicable: "No aplica" },
  /**
   * Con notas por parte publicadas (T5c). Literales exactos aprobados por el abogado (dictamen n.º 29, apartado 29.C;
   * el explicativo, dictamen n.º 30): no se parafrasean. «No aplica» solo se usa cuando se ha determinado que la dimensión no corresponde.
   */
  published: {
    subtitle: "Resultado de las partes que se han medido en este informe. Las demás partes no se calculan por separado en esta versión de la evaluación.",
    sentence: "Cada parte se calcula por separado. Una parte sin cifra no se ha medido en este informe. La evaluación global se calcula únicamente con las partes medidas y se indica como provisional cuando falta una parte que corresponde al sitio.",
    /** Informes con nota definitiva y una parte sin medir (regla anterior): conservan el literal del dictamen n.º 29. */
    previousSentence: "Cada parte se calcula por separado. Una parte sin cifra no se ha medido en este informe y no modifica la evaluación global.",
    notApplicable: "No aplica a este sitio o servicio.",
    notEvaluated: "No se pudo completar la medición de esta parte en este informe.",
  },
  /** Separador solo para lectores de pantalla: el nombre accesible queda «Privacidad: próximamente» o «Seguridad: previsto». */
  screenReaderSeparator: ": ",
} as const;
