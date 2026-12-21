import type { PictogramName } from "../ui/pictogram-shapes.js";

/** Textos de la vista «Solicitar análisis» (lámina UI-0, copy aprobado). */
export const REQUEST_VIEW_COPY = {
  eyebrow: "Análisis de una web",
  title: "Mira qué hace una web con tus datos",
  lead: "Dinos el dominio y lo visitamos como lo haría cualquier persona. Te contamos qué hemos podido comprobar y qué no.",
  domainHint: "Escribe solo el dominio, sin https://.",
  historyLink: "Consultar informes anteriores",
  stepsHeading: "Qué pasa al solicitarlo",
  stepsLabel: "Pasos del análisis",
} as const;

export interface RequestStepCopy {
  readonly pictogram: PictogramName;
  readonly title: string;
  readonly text: string;
}

export const REQUEST_STEPS: readonly RequestStepCopy[] = [
  { pictogram: "request", title: "1. Nos dices el dominio", text: "Confirmas que puedes pedirlo y empezamos." },
  {
    pictogram: "lens",
    title: "2. Lo observamos desde fuera",
    text: "Abrimos la web como cualquier visitante, probamos su aviso de cookies y anotamos lo que ocurre.",
  },
  {
    pictogram: "report",
    title: "3. Te damos el informe",
    text: "Se abre solo al terminar, con lo comprobado, lo no comprobado y una nota de 0 a 100.",
  },
];
