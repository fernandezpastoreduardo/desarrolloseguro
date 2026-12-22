/**
 * Textos del resumen «Notas por partes» del veredicto (UI-22, copy aprobado por el desarrollador el 2026-12-21).
 * Literales: no se reescriben ni se reutilizan los estados de `REPORT_STATE_COPY`, reservados para dimensiones que
 * existan y no se puedan calcular en un análisis.
 */
export const DIMENSION_SUMMARY_COPY = {
  title: "Notas por partes",
  sentence: "Aún no calculamos estas partes por separado. La nota de este informe no depende de ellas.",
  stateLabel: "Próximamente",
  /** Separador solo para lectores de pantalla: el nombre accesible queda «Privacidad: próximamente». */
  screenReaderSeparator: ": ",
} as const;
