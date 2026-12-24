import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";

// Textos de la lámina aprobada vista-informe-v2-v1 (D-UI-6, registro llano).
// Sin porcentajes ni estimaciones de tiempo: no hay base observable.

type Stage = NonNullable<PublicAuditV2Job["progress"]>["stage"];
type StageCode = NonNullable<PublicAuditV2Job["progress"]>["code"];
type ErrorCode = NonNullable<PublicAuditV2Job["errorCode"]>;

export const PROGRESS_STEP_COPY: Readonly<Record<Stage, { name: string; description: string; working: string }>> = {
  target_resolution: {
    name: "Localizar la web",
    description: "Comprobamos que el dominio existe y a qué dirección lleva.",
    working: "Estamos comprobando que el dominio existe y a dónde apunta.",
  },
  navigation: {
    name: "Visitar la web",
    description: "La abrimos como lo haría cualquier visitante.",
    working: "Estamos abriendo la web como lo haría cualquier visitante.",
  },
  capture: {
    name: "Anotar qué ocurre",
    description: "Registramos qué archivos carga y con qué servidores se conecta.",
    working: "Estamos anotando qué archivos carga la página y con qué servidores se conecta.",
  },
  consent: {
    name: "Probar el aviso de cookies",
    description: "Miramos qué pasa antes de elegir y después de rechazar.",
    working: "Estamos probando el aviso de cookies: qué ocurre antes de elegir y después de rechazar.",
  },
  deterministic_checks: {
    name: "Hacer mediciones",
    description: "Medimos aspectos técnicos de la conexión y de las cabeceras.",
    working: "Estamos midiendo aspectos técnicos de la conexión y de las cabeceras.",
  },
  luna_analysis: {
    name: "Revisar lo observado",
    description: "Repasamos la evidencia. Las pistas que surjan se marcan como pistas de revisión.",
    working: "Estamos repasando la evidencia recogida. Las pistas que surjan se marcan como pistas de revisión.",
  },
  assembly: {
    name: "Montar el informe",
    description: "Ordenamos lo comprobado y lo no comprobado en un solo informe.",
    working: "Estamos ordenando lo comprobado y lo no comprobado en un solo informe.",
  },
};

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

export const PROGRESS_FAILURE_REASONS: Readonly<Record<ErrorCode, string>> = {
  capture_failed: "No se pudo capturar el sitio.",
  consent_incomplete: "No se pudo completar la comprobación del consentimiento.",
  deterministic_check_failed: "Una medición esencial no terminó.",
  luna_unavailable: "La interpretación de la evidencia no estuvo disponible.",
  report_validation_failed: "El informe no superó su validación y no se publicó.",
  persistence_failed: "No se pudo guardar el informe.",
  lease_expired: "El análisis se interrumpió antes de terminar.",
};

// Panel «En marcha»: copy de P-1 (spec §13), aprobado por el usuario, modal 2026-12-22.
export const PROGRESS_RUNNING_PANEL_COPY = {
  eyebrow: "En marcha",
  phaseDone: "Terminada la última fase. Estamos dejando el informe listo; esta página se actualiza sola.",
  starting: { title: "Empezando el análisis", text: "El análisis ya está en marcha; esta página se actualiza sola." },
} as const;
