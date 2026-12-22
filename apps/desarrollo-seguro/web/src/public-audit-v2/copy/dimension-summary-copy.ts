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
  /** Separador solo para lectores de pantalla: el nombre accesible queda «Privacidad: próximamente» o «Seguridad: previsto». */
  screenReaderSeparator: ": ",
} as const;
