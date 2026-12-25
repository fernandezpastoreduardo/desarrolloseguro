import type { PictogramName } from "../ui/pictogram-shapes.js";

/** Textos de la vista «Solicitar análisis» (lámina UI-0, copy aprobado). */
export const REQUEST_VIEW_COPY = {
  eyebrow: "Análisis de una web",
  title: "Mira qué hace una web con tus datos",
  lead: "Dinos el dominio y lo visitamos como lo haría cualquier persona. Te contamos qué hemos podido comprobar y qué no.",
  submit: "Auditar",
  submitNotice: "Al pulsar «Auditar», visitaremos la web como lo haría cualquier persona y prepararemos un informe.",
  stepsHeading: "Qué pasa al solicitarlo",
  stepsLabel: "Pasos del análisis",
} as const;

/**
 * Confirmación obligatoria para pedir un análisis (entrada y «Reintentar»). `label` es literal aprobado por el
 * abogado (dictamen 37, punto 5) y `missing` también (dictamen 38, punto 8): no se modifican.
 */
export const AUTHORIZATION_COPY = {
  label: "Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis y acepto que DesarrolloSeguro realice una observación automatizada del dominio indicado.",
  missing: "Debes confirmar que eres titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización.",
} as const;

/** Errores de la entrada, por causa (textos a comprobar, ENT-2 a ENT-7). «%» y reservados usan los aprobados de core. */
export const TARGET_ERROR_COPY = {
  empty: "Escribe un dominio.",
  credentials: "No escribas correos ni usuarios: solo la dirección de la web.",
  spaces: "La dirección no puede llevar espacios.",
  ipAddress: "Una dirección IP no vale. Escribe el nombre de la web.",
  missingEnding: "Al dominio le falta la terminación, lo que va después del punto.",
  other: "Eso no parece la dirección de una web. Revisa que esté bien escrita.",
} as const;

export interface RequestStepCopy {
  readonly pictogram: PictogramName;
  readonly title: string;
  readonly text: string;
}

export const REQUEST_STEPS: readonly RequestStepCopy[] = [
  { pictogram: "request", title: "1. Nos dices el dominio", text: "Indicas el dominio y empezamos" },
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
