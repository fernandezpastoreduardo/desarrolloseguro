import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";

// Textos de propuesta (D-UI-6, registro llano) hasta que se apruebe la lámina UI-0.
// Sin porcentajes ni estimaciones de tiempo: no hay base observable.

type Stage = NonNullable<PublicAuditV2Job["progress"]>["stage"];
type StageCode = NonNullable<PublicAuditV2Job["progress"]>["code"];
type ErrorCode = NonNullable<PublicAuditV2Job["errorCode"]>;

export const PROGRESS_STEP_COPY: Readonly<Record<Stage, { name: string; description: string }>> = {
  target_resolution: { name: "Localizar el sitio", description: "Comprobamos a qué sitio corresponde el dominio." },
  navigation: { name: "Abrir el sitio", description: "Entramos en el sitio como lo haría una persona visitante." },
  capture: { name: "Registrar la actividad", description: "Anotamos qué se carga y a qué servicios se conecta." },
  consent: { name: "Probar el consentimiento", description: "Miramos qué ocurre antes y después de elegir en el aviso de cookies." },
  deterministic_checks: { name: "Hacer las comprobaciones", description: "Aplicamos las mediciones sobre lo registrado." },
  luna_analysis: { name: "Interpretar la evidencia", description: "Ordenamos lo medido para presentarlo con claridad." },
  assembly: { name: "Montar el informe", description: "Reunimos los resultados en el informe." },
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
