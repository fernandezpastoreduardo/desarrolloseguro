/**
 * Textos de la vista de error interno (T7). PROVISIONALES: pendientes del abogado
 * (agentic-guidelines/desarrollo-seguro/noche/T7-textos.md).
 */
const COULD_NOT_OPEN = "No conseguimos abrir la web. Puede que no respondiera en ese momento o que el problema fuera nuestro.";

export const ANALYSIS_FAILURE_COPY = {
  eyebrow: "Análisis interrumpido",
  title: (hostname: string): string => `No hemos podido terminar el análisis de ${hostname}`,
  lead: "No has hecho nada mal. El análisis se paró por un problema técnico antes de llegar al final.",
  routeTitle: "Hasta dónde llegó",
  status: {
    passed: "Superado",
    broken: "Aquí se paró",
    unreached: "No llegó a hacerse",
    unknown: "Sin información",
  },
  stoppedAt: (stageName: string): string => `Se paró en «${stageName}»`,
  unknownStageTitle: "No sabemos en qué paso se paró",
  explanation: {
    target_resolution: COULD_NOT_OPEN,
    navigation: COULD_NOT_OPEN,
    deterministic_checks: "Las mediciones técnicas de la conexión no llegaron a terminar.",
    capture: "Abrimos la web, pero no pudimos terminar de registrar qué carga y con quién se conecta.",
    consent: "No pudimos terminar de comprobar qué pasa con las cookies antes de elegir y después de rechazar.",
    luna_analysis: "Recogimos los datos, pero no pudimos terminar de revisarlos.",
    assembly: "Hicimos las comprobaciones, pero no pudimos preparar o guardar el informe.",
    unknown: "El análisis se interrumpió y no quedó registrado el paso.",
  },
  result: "De este intento no hay informe ni nota. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.",
  retry: "Reintentar",
  retrying: "Reintentando…",
  retryHint: (hostname: string): string => `Empezará un análisis nuevo de ${hostname} desde el principio.`,
  back: "Volver",
  history: "Consultar historial",
} as const;
