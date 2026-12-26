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
  /**
   * Con notas por parte publicadas (T5c). TEXTOS PROVISIONALES en registro llano, pendientes del abogado (ver
   * textos-a-comprobar-por-el-abogado.md, DS-1 a DS-3). «No aplica» y «No evaluada» reutilizan etiquetas ya aprobadas en
   * otros bloques; su uso aquí también está pendiente.
   */
  published: {
    subtitle: "Resultado de las partes que ya medimos. Las demás se incorporarán en futuras versiones de la evaluación.",
    sentence: "Cada parte se calcula por separado. Una parte «No evaluada» no se ha podido medir en este informe; la evaluación global se calcula solo con las partes disponibles y se muestra como provisional cuando falta una parte que puntúa.",
    /** TEXTO PROVISIONAL (lista del abogado, DS-4): alcance de la nota de Privacidad; el almacenamiento sin consentimiento va en Legal. */
    privacyScope: "Esta dimensión valora el envío de identificadores a terceros y las peticiones de seguimiento observadas. La instalación o el almacenamiento de tecnologías sujetas a consentimiento se evalúan en Cumplimiento legal y no se penalizan de nuevo por el mismo hecho.",
    notApplicable: "No aplica",
    notEvaluated: "No evaluada",
  },
  /** Filas de peso cero con medición en el informe. TEXTOS PROVISIONALES (lista del abogado, NP-1 a NP-8). */
  unscored: {
    state: "No puntúa en esta versión",
    issues: (withIssues: number, evaluated: number) => evaluated === 1
      ? "Incidencia en la única comprobación hecha"
      : `Incidencias en ${withIssues} de ${evaluated} comprobaciones`,
    noIssues: (evaluated: number) => `Sin incidencias publicadas en ${evaluated} ${evaluated === 1 ? "comprobación" : "comprobaciones"}`,
    incomplete: "Alguna comprobación quedó sin hacer",
    nothingChecked: "No se pudo comprobar",
    transparency: {
      measured: "Detalle en su apartado",
      not_evaluated: "No se pudo comprobar lo suficiente",
      not_applicable: "No aplica",
    },
  },
  /** RS-8 (provisional): filas que no mueven la nota. */
  notScoringHeading: "Aún no puntúan: no cambian la nota",
  /** Separador solo para lectores de pantalla: el nombre accesible queda «Privacidad: próximamente» o «Seguridad: previsto». */
  screenReaderSeparator: ": ",
} as const;
