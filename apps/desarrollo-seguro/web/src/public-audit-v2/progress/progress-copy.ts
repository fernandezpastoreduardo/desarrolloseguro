import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import type { ProgressStepId } from "./progress-steps.js";

// Textos de la lámina aprobada vista-informe-v2-v1 (D-UI-6, registro llano).
// Sin porcentajes ni estimaciones de tiempo: no hay base observable.

type StageCode = NonNullable<PublicAuditV2Job["progress"]>["code"];

export const PROGRESS_STEP_COPY: Readonly<Record<ProgressStepId, { name: string; description: string; working: string }>> = {
  connection: {
    name: "Conexión",
    description: "Localizamos la web, la abrimos y medimos la conexión.",
    working: "Estamos conectando con la web: comprobamos que el dominio existe, la abrimos y medimos la conexión y las cabeceras.",
  },
  capture: {
    name: "Captura",
    description: "Registramos qué archivos carga y con qué servidores se conecta.",
    working: "Estamos anotando qué archivos carga la página y con qué servidores se conecta.",
  },
  consent: {
    name: "Consentimiento",
    description: "Miramos qué pasa antes de elegir y después de rechazar.",
    working: "Estamos probando el aviso de cookies: qué ocurre antes de elegir y después de rechazar.",
  },
  report: {
    name: "Informe",
    description: "Ordenamos lo comprobado y lo no comprobado en un solo informe.",
    working: "Estamos ordenando lo comprobado y lo no comprobado en un solo informe.",
  },
};

export const PROGRESS_STEP_FAILED_TEXT = "Este paso no se ha podido completar.";

export const PROGRESS_STATE_LABELS = {
  queued: "En cola",
  running: "Analizando",
  complete: "Terminado",
  incomplete: "Terminado con partes sin comprobar",
  failed: "No se pudo terminar",
} as const;

export const PROGRESS_STEP_STATUS_LABELS = {
  passed: "Superado",
  pending: "Pendiente",
  started: "En curso",
  completed: "Superado",
  partial: "Incompleto",
  unavailable: "No disponible",
  failed: "No se completó",
  unknown: "Sin información",
} as const satisfies Record<string, string>;

export const PROGRESS_CODE_TO_STATUS: Readonly<Record<StageCode, keyof typeof PROGRESS_STEP_STATUS_LABELS>> = {
  started: "started",
  completed: "completed",
  partial: "partial",
  unavailable: "unavailable",
  failed: "failed",
};

// Panel «En marcha»: copy de P-1 (spec §13), aprobado por el usuario, modal 2026-12-22.
export const PROGRESS_RUNNING_PANEL_COPY = {
  eyebrow: "En marcha",
  phaseDone: "Terminada la última fase. Estamos dejando el informe listo; esta página se actualiza sola.",
  starting: { title: "Empezando el análisis", text: "El análisis ya está en marcha; esta página se actualiza sola." },
} as const;

// Qué ha pasado y qué puede hacer la persona ante un análisis fallido. Literales del dictamen n.º 33 (ERR-1).
// `withCause` solo cuando debajo se muestra de verdad una causa.
export const PROGRESS_FAILED_PLAIN_COPY = {
  withCause: "El análisis se ha parado antes de terminar. La causa indicada aparece a continuación. Puedes pulsar «Reintentar» para empezar uno nuevo.",
  withoutCause: "El análisis se ha parado antes de terminar. Puedes pulsar «Reintentar» para empezar uno nuevo.",
} as const;

/** Cola: solo un recuento, nunca qué dominios ni una promesa de minutos. */
export function describeQueueAhead(ahead: number | null): string | null {
  if (ahead === null) return null;
  if (ahead === 0) return "Eres el siguiente.";
  return ahead === 1 ? "Hay 1 análisis por delante." : `Hay ${ahead} análisis por delante.`;
}

export const PROGRESS_QUEUE_COPY = {
  waiting: "Empezará solo y esta página se actualiza sola. Puedes dejarla abierta o cerrarla y volver más tarde con este mismo enlace.",
} as const;

export const PROGRESS_CONNECTION_COPY = {
  title: "No conseguimos consultar el estado ahora.",
  detail: "Puede ser un corte de tu conexión o del servicio. El análisis no se pierde: lo seguimos intentando solos y se retoma en cuanto haya conexión. Puedes dejar la página abierta o volver más tarde con este mismo enlace.",
} as const;
