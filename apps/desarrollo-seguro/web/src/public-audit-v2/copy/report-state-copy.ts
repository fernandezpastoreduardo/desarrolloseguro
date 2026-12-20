/**
 * Vocabulario cerrado de estados de una medición (spec §4.4, registro llano de D-UI-6).
 * Ningún texto dice que el sitio «cumple», «está bien» o «es seguro».
 */
export type ReportStateId = "measured" | "not-measured" | "incomplete" | "not-evaluable" | "stage-failed";

export type ReportStateCopy = {
  readonly label: string;
  readonly explanation: string;
};

export const REPORT_STATE_COPY: Readonly<Record<ReportStateId, ReportStateCopy>> = {
  measured: {
    label: "Medido",
    explanation: "Lo comprobamos y el resultado es el que ves.",
  },
  "not-measured": {
    label: "No medido",
    explanation: "No pudimos comprobarlo esta vez. No cuenta ni a favor ni en contra.",
  },
  incomplete: {
    label: "Incompleto",
    explanation: "Comprobamos una parte; lo que falta se indica.",
  },
  "not-evaluable": {
    label: "No evaluable",
    explanation: "La web no permitió comprobarlo (por ejemplo, un muro o un error). No cuenta a favor.",
  },
  "stage-failed": {
    label: "No se completó",
    explanation: "Este paso se interrumpió; el motivo se indica.",
  },
};
