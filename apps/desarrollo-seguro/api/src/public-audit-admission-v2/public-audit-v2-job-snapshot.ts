import { isPublicAuditV2FailureCategory, type PublicAuditV2FailureCategory } from "@desarrolloseguro/core";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const STATES = ["queued", "running", "complete", "incomplete", "failed"] as const;
const STAGES = ["target_resolution", "navigation", "capture", "consent", "deterministic_checks", "luna_analysis", "assembly"] as const;
const PROGRESS_CODES = ["started", "completed", "partial", "unavailable", "failed"] as const;
const ERROR_CODES = [
  "capture_failed", "consent_incomplete", "deterministic_check_failed", "luna_unavailable",
  "report_validation_failed", "persistence_failed", "lease_expired",
] as const;
const KEYS = ["jobId", "hostname", "profileVersion", "state", "queuedAt", "startedAt", "finishedAt", "progress", "errorCode", "failureCategory", "failureStage", "reportId"];
const INVALID = "public_audit_v2_job_snapshot_invalid";

export type PublicAuditV2JobSnapshot = {
  jobId: string;
  hostname: string;
  state: (typeof STATES)[number];
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  progress: { stage: (typeof STAGES)[number]; code: (typeof PROGRESS_CODES)[number] } | null;
  errorCode: (typeof ERROR_CODES)[number] | null;
  /** Categoría cerrada del fallo: solo en trabajos `failed`; `null` también para fallos anteriores a la categoría. */
  failureCategory: PublicAuditV2FailureCategory | null;
  /** Fase cerrada en la que se detuvo el trabajo: solo en `failed`; `null` si no llegó a publicar una fase válida. */
  failureStage: (typeof STAGES)[number] | null;
  reportId: string | null;
  /** Análisis por delante: solo con estado `queued` (la clave no existe en los demás). */
  queueAhead?: number;
};

/**
 * Forma de respuesta pública. `failureStage` solo aparece en un trabajo `failed` con fase conocida: el resto de respuestas
 * son las de antes, sin clave nueva, para que una web antigua siga leyéndolas (FLW2-T4, progress-steps §5).
 */
export type PublicAuditV2JobResponse = Omit<PublicAuditV2JobSnapshot, "failureStage"> & {
  failureStage?: (typeof STAGES)[number];
};

export function toPublicAuditV2JobResponse(snapshot: PublicAuditV2JobSnapshot): PublicAuditV2JobResponse {
  const { failureStage, ...rest } = snapshot;
  return failureStage === null ? rest : { ...rest, failureStage };
}

/** Validates the closed job shape produced by the storage adapter before it reaches the public response. */
export function parsePublicAuditV2JobSnapshot(input: unknown, hostname: string, jobId: string): PublicAuditV2JobSnapshot {
  const hasQueueAhead = isRecord(input) && "queueAhead" in input;
  if (!isRecord(input) || Object.keys(input).length !== KEYS.length + (hasQueueAhead ? 1 : 0) || !KEYS.every((key) => key in input)) fail();
  if (input.hostname !== hostname || input.jobId !== jobId || input.profileVersion !== "public-audit-v1" || !oneOf(STATES, input.state)) fail();
  const state = input.state;
  const queuedAt = timestamp(input.queuedAt);
  const startedAt = input.startedAt === null ? null : timestamp(input.startedAt);
  const finishedAt = input.finishedAt === null ? null : timestamp(input.finishedAt);
  const progress = input.progress === null ? null : parseProgress(input.progress);
  const reportId = input.reportId === null ? null : id(input.reportId);
  const errorCode = input.errorCode === null ? null : oneOf(ERROR_CODES, input.errorCode) ? input.errorCode : fail();
  const terminal = state === "complete" || state === "incomplete" || state === "failed";
  // Un informe solo existe en estados terminales con informe. Un trabajo terminal sin informe es un informe
  // retirado por la retención de 90 días (migración 106: ON DELETE SET NULL); el estado y los datos del trabajo se conservan.
  if (reportId !== null && state !== "complete" && state !== "incomplete") fail();
  const failureCategory = input.failureCategory === null ? null : isPublicAuditV2FailureCategory(input.failureCategory) ? input.failureCategory : fail();
  if ((state === "failed") !== (errorCode !== null)) fail();
  if (failureCategory !== null && state !== "failed") fail();
  const failureStage = input.failureStage === null ? null : oneOf(STAGES, input.failureStage) ? input.failureStage : fail();
  if (failureStage !== null && state !== "failed") fail();
  if ((state === "running") !== (progress !== null)) fail();
  if (terminal !== (finishedAt !== null)) fail();
  if (state === "running" && startedAt === null) fail();
  const queued = Date.parse(queuedAt);
  if ((startedAt !== null && Date.parse(startedAt) < queued) || (finishedAt !== null && Date.parse(finishedAt) < queued)) fail();
  const snapshot: PublicAuditV2JobSnapshot = { jobId, hostname, state, queuedAt, startedAt, finishedAt, progress, errorCode, failureCategory, failureStage, reportId };
  if (hasQueueAhead) {
    const ahead = input.queueAhead;
    if (state !== "queued" || typeof ahead !== "number" || !Number.isSafeInteger(ahead) || ahead < 0) fail();
    snapshot.queueAhead = ahead;
  }
  return snapshot;
}

function parseProgress(input: unknown): NonNullable<PublicAuditV2JobSnapshot["progress"]> {
  if (!isRecord(input) || Object.keys(input).length !== 2 || !oneOf(STAGES, input.stage) || !oneOf(PROGRESS_CODES, input.code)) fail();
  return { stage: input.stage, code: input.code };
}

function timestamp(input: unknown): string {
  if (typeof input !== "string" || Number.isNaN(Date.parse(input)) || new Date(input).toISOString() !== input) fail();
  return input;
}

function id(input: unknown): string {
  if (typeof input !== "string" || !UUID.test(input)) fail();
  return input;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function oneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input);
}

function fail(): never {
  throw new Error(INVALID);
}
