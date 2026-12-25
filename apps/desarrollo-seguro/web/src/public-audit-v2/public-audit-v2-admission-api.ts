import { normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";
import {
  PUBLIC_AUDIT_V2_PROGRESS_CODES,
  PUBLIC_AUDIT_V2_PROGRESS_STAGES,
  type PublicAuditV2Progress,
} from "@desarrolloseguro/core/public-audit-v2-progress";
import {
  PUBLIC_AUDIT_V2_FAILURE_CATEGORIES,
  type PublicAuditV2FailureCategory,
} from "@desarrolloseguro/core/public-audit-v2-failure-category";
import { readBoundedJson } from "./public-audit-v2-bounded-json.js";
import { hostnameInputErrorCode } from "./public-audit-v2-hostname-input.js";

const API_ROOT = "/api/desarrollo-seguro/v1/public-audit-v2";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const MAX_BYTES = 8 * 1024;
const RETRY_AFTER_SECONDS = /^[1-9]\d{0,3}$/u;
const MAX_RETRY_AFTER_SECONDS = 3_600;
const MAX_QUEUE_AHEAD = 1_000;

const ADMITTED_STATES = ["queued", "running", "complete", "incomplete"] as const;
export const PUBLIC_AUDIT_V2_JOB_STATES = ["queued", "running", "complete", "incomplete", "failed"] as const;
/** Fases en el orden real de ejecución del motor: una única fuente, la de core. */
export const PUBLIC_AUDIT_V2_STAGES = PUBLIC_AUDIT_V2_PROGRESS_STAGES;
const PROGRESS_CODES = PUBLIC_AUDIT_V2_PROGRESS_CODES;
export const PUBLIC_AUDIT_V2_ERROR_CODES = [
  "capture_failed", "consent_incomplete", "deterministic_check_failed", "luna_unavailable",
  "report_validation_failed", "persistence_failed", "lease_expired",
] as const;

export type PublicAuditV2JobState = (typeof PUBLIC_AUDIT_V2_JOB_STATES)[number];
export type PublicAuditV2Job = {
  jobId: string;
  hostname: string;
  state: PublicAuditV2JobState;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  progress: PublicAuditV2Progress | null;
  errorCode: (typeof PUBLIC_AUDIT_V2_ERROR_CODES)[number] | null;
  /** Categoría cerrada del fallo; ausente o nula fuera de `failed` y en fallos anteriores a la categoría. */
  failureCategory: PublicAuditV2FailureCategory | null;
  /** Fase en la que se detuvo el trabajo; solo en `failed`. Ausente (API antigua) se lee como `null`. */
  failureStage: (typeof PUBLIC_AUDIT_V2_STAGES)[number] | null;
  reportId: string | null;
  /** Análisis por delante, solo con estado en cola y si la API lo informa (aditivo); nunca qué dominios. */
  queueAhead?: number | null;
};
// complete/incomplete: informe de hace menos de 10 min; la API devuelve ese trabajo (FLW2-T6).
export type PublicAuditV2Admitted = { hostname: string; jobId: string; state: "queued" | "running" | "complete" | "incomplete" };

export type PublicAuditV2AdmissionErrorCode =
  | "invalid_input" | "hostname_percent_encoding" | "hostname_reserved_suffix" | "unavailable" | "capacity" | "domain_unavailable" | "rate_limited" | "too_many_pending" | "http_error" | "invalid_response";

export class PublicAuditV2AdmissionApiError extends Error {
  constructor(
    readonly code: PublicAuditV2AdmissionErrorCode,
    readonly status?: number,
    /** Segundos de `Retry-After` en un 429; ausente si la cabecera falta o no es un entero de 1 a 3600. */
    readonly retryAfterSeconds?: number,
    /** Análisis que el origen tiene en cola o en curso, en un 429 `too_many_pending_analyses`. */
    readonly pending?: number,
  ) {
    super(code);
    this.name = "PublicAuditV2AdmissionApiError";
  }
}

export type PublicAuditV2AdmissionApi = ReturnType<typeof createPublicAuditV2AdmissionApi>;

export function createPublicAuditV2AdmissionApi(fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args)) {
  async function send(path: string, init: RequestInit): Promise<Response> {
    try {
      return await fetchImpl(path, { ...init, credentials: "omit", cache: "no-store" });
    } catch {
      throw new PublicAuditV2AdmissionApiError("http_error");
    }
  }

  async function failFrom(response: Response): Promise<never> {
    let message = "";
    let pending: number | undefined;
    try {
      const body = await readBoundedJson(response, MAX_BYTES);
      if (isRecord(body) && typeof body.message === "string") message = body.message;
      if (isRecord(body) && typeof body.pending === "number" && Number.isInteger(body.pending) && body.pending > 0 && body.pending <= 100) pending = body.pending;
    } catch {
      // The status alone is enough to classify the failure.
    }
    const retryAfter = response.status === 429 ? readRetryAfter(response.headers) : undefined;
    throw new PublicAuditV2AdmissionApiError(classify(response.status, message), response.status, retryAfter, pending);
  }

  return {
    async requestAnalysis(hostnameInput: string): Promise<PublicAuditV2Admitted> {
      const hostname = normalizeHostname(hostnameInput);
      const response = await send(`${API_ROOT}/domains/${encodeURIComponent(hostname)}/analysis-requests`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ targetUrl: `https://${hostname}/` }),
      });
      if (!response.ok) return failFrom(response);
      try {
        return parseAdmitted(await readBoundedJson(response, MAX_BYTES), hostname);
      } catch {
        throw new PublicAuditV2AdmissionApiError("invalid_response");
      }
    },

    async loadJob(hostnameInput: string, jobId: string): Promise<PublicAuditV2Job> {
      const hostname = normalizeHostname(hostnameInput);
      if (!UUID.test(jobId)) throw new PublicAuditV2AdmissionApiError("invalid_input");
      const response = await send(`${API_ROOT}/domains/${encodeURIComponent(hostname)}/jobs/${encodeURIComponent(jobId)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return failFrom(response);
      try {
        return parseJob(await readBoundedJson(response, MAX_BYTES), hostname, jobId.toLowerCase());
      } catch {
        throw new PublicAuditV2AdmissionApiError("invalid_response");
      }
    },
  };
}

export const publicAuditV2AdmissionApi = createPublicAuditV2AdmissionApi();

function classify(status: number, message: string): PublicAuditV2AdmissionErrorCode {
  if (status === 404) return "unavailable";
  if (status === 429) return message === "too_many_pending_analyses" ? "too_many_pending" : "rate_limited";
  if (status === 409) return "domain_unavailable";
  if (status === 503 && message === "public_audit_v2_capacity_reached") return "capacity";
  if (status === 400) return "invalid_input";
  return "http_error";
}

function readRetryAfter(headers: Headers): number | undefined {
  const value = headers.get("Retry-After");
  if (value === null || !RETRY_AFTER_SECONDS.test(value)) return undefined;
  return Number(value) <= MAX_RETRY_AFTER_SECONDS ? Number(value) : undefined;
}

function parseAdmitted(input: unknown, hostname: string): PublicAuditV2Admitted {
  if (!isRecord(input) || !hasExactKeys(input, ["hostname", "targetUrl", "state", "jobId"]) ||
      input.hostname !== hostname || input.targetUrl !== `https://${hostname}/` ||
      !oneOf(ADMITTED_STATES, input.state) ||
      typeof input.jobId !== "string" || !UUID.test(input.jobId)) invalid();
  return { hostname, jobId: input.jobId.toLowerCase(), state: input.state };
}

function parseJob(input: unknown, hostname: string, jobId: string): PublicAuditV2Job {
  // Campos aditivos opcionales: una API antigua no los envía (se leen como null).
  const optionalKeys = isRecord(input) ? ["failureCategory", "failureStage", "queueAhead"].filter((key) => Object.hasOwn(input, key)) : [];
  const keys = ["jobId", "hostname", "state", "queuedAt", "startedAt", "finishedAt", "progress", "errorCode", "reportId", ...optionalKeys];
  if (!isRecord(input) || !hasExactKeys(input, keys) ||
      input.hostname !== hostname || typeof input.jobId !== "string" || input.jobId.toLowerCase() !== jobId ||
      !oneOf(PUBLIC_AUDIT_V2_JOB_STATES, input.state)) invalid();
  const state = input.state;
  const progress = input.progress === null ? null : parseProgress(input.progress);
  const errorCode = input.errorCode === null ? null : oneOf(PUBLIC_AUDIT_V2_ERROR_CODES, input.errorCode) ? input.errorCode : invalid();
  const failureCategory = input.failureCategory === undefined || input.failureCategory === null ? null
    : oneOf(PUBLIC_AUDIT_V2_FAILURE_CATEGORIES, input.failureCategory) ? input.failureCategory : invalid();
  const failureStage = input.failureStage === undefined || input.failureStage === null ? null
    : oneOf(PUBLIC_AUDIT_V2_STAGES, input.failureStage) ? input.failureStage : invalid();
  const reportId = input.reportId === null ? null : typeof input.reportId === "string" && UUID.test(input.reportId) ? input.reportId.toLowerCase() : invalid();
  const queueAhead = input.queueAhead === undefined || input.queueAhead === null ? null : parseQueueAhead(input.queueAhead);
  if (queueAhead !== null && state !== "queued") invalid();
  const finished = state === "complete" || state === "incomplete" || state === "failed";
  if ((state === "complete" || state === "incomplete") !== (reportId !== null) ||
      (state === "failed") !== (errorCode !== null) ||
      (state === "running") !== (progress !== null) ||
      finished !== (input.finishedAt !== null) ||
      (failureCategory !== null && state !== "failed") ||
      (failureStage !== null && state !== "failed")) invalid();
  return {
    jobId, hostname, state, progress, errorCode, failureCategory, failureStage, reportId, queueAhead,
    queuedAt: timestamp(input.queuedAt),
    startedAt: input.startedAt === null ? null : timestamp(input.startedAt),
    finishedAt: input.finishedAt === null ? null : timestamp(input.finishedAt),
  };
}

function parseQueueAhead(input: unknown): number {
  if (typeof input !== "number" || !Number.isInteger(input) || input < 0 || input > MAX_QUEUE_AHEAD) invalid();
  return input;
}

function parseProgress(input: unknown): NonNullable<PublicAuditV2Job["progress"]> {
  if (!isRecord(input) || !hasExactKeys(input, ["stage", "code"]) ||
      !oneOf(PUBLIC_AUDIT_V2_STAGES, input.stage) || !oneOf(PROGRESS_CODES, input.code)) invalid();
  return { stage: input.stage, code: input.code };
}

function timestamp(input: unknown): string {
  if (typeof input !== "string" || Number.isNaN(Date.parse(input)) || new Date(input).toISOString() !== input) invalid();
  return input;
}

function normalizeHostname(input: unknown): string {
  try {
    return normalizePublicAuditHostname(input);
  } catch (error) {
    throw new PublicAuditV2AdmissionApiError(hostnameInputErrorCode(error));
  }
}

function hasExactKeys(record: Record<string, unknown>, expected: string[]): boolean {
  return Object.keys(record).length === expected.length && expected.every((key) => Object.hasOwn(record, key));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function oneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input);
}

function invalid(): never {
  throw new Error("public_audit_v2_admission_invalid_response");
}
