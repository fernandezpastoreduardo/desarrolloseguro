import { normalizeHostname } from "./scan-policy.js";
import { parsePublicAuditProgress, type PublicAuditProgress } from "./public-audit-progress.js";

export const PUBLIC_AUDIT_API_VERSION_V1 = "public-audit-api-v1" as const;
export const PUBLIC_AUDIT_API_HISTORY_LIMIT_V1 = 12;

const MAX_TARGET_URL_LENGTH = 2_048;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const JOB_STATES = ["queued", "running", "complete", "incomplete", "failed"] as const;
const TERMINAL_STATES = ["complete", "incomplete", "failed"] as const;
const REPORT_STATES = ["complete", "incomplete", "failed"] as const;

export type PublicAuditAdmissionRequestV1 = {
  authorized: true;
  targetUrl: string;
};

export type PublicAuditAdmissionV1 = {
  hostname: string;
  jobId: string;
  state: "queued" | "running";
};

export type PublicAuditJobStatusV1 = {
  hostname: string;
  jobId: string;
  state: (typeof JOB_STATES)[number];
  progress: PublicAuditProgress;
  reportId: string | null;
};

export type PublicAuditHistoryEntryV1 = {
  reportId: string;
  completedAt: string;
  status: (typeof REPORT_STATES)[number];
  scoreValue: number | null;
};

export type PublicAuditHistoryV1 = {
  hostname: string;
  reports: PublicAuditHistoryEntryV1[];
};

export function parsePublicAuditAdmissionRequestV1(input: unknown): PublicAuditAdmissionRequestV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["authorized", "targetUrl"]) || input.authorized !== true ||
        typeof input.targetUrl !== "string" || input.targetUrl.length === 0 || input.targetUrl.length > MAX_TARGET_URL_LENGTH) invalid();
    const target = new URL(input.targetUrl);
    if ((target.protocol !== "http:" && target.protocol !== "https:") || target.username !== "" ||
        target.password !== "" || target.hash !== "") invalid();
    return { authorized: true, targetUrl: target.toString() };
  } catch {
    throw new Error("public_audit_api_request_invalid");
  }
}

export function parsePublicAuditAdmissionV1(input: unknown): PublicAuditAdmissionV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["hostname", "jobId", "state"]) ||
        typeof input.hostname !== "string" || normalizeHostname(input.hostname) !== input.hostname ||
        typeof input.jobId !== "string" || !UUID.test(input.jobId) ||
        input.state !== "queued" && input.state !== "running") invalid();
    return { hostname: input.hostname, jobId: input.jobId, state: input.state };
  } catch {
    throw new Error("public_audit_api_admission_invalid");
  }
}

export function parsePublicAuditJobStatusV1(input: unknown): PublicAuditJobStatusV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["hostname", "jobId", "state", "progress", "reportId"]) ||
        typeof input.hostname !== "string" || normalizeHostname(input.hostname) !== input.hostname ||
        typeof input.jobId !== "string" || !UUID.test(input.jobId) ||
        !isOneOf(JOB_STATES, input.state) ||
        input.reportId !== null && (typeof input.reportId !== "string" || !UUID.test(input.reportId))) invalid();
    const progress = parsePublicAuditProgress(input.progress);
    if (!progress || (isOneOf(TERMINAL_STATES, input.state) !== (input.reportId !== null))) invalid();
    return {
      hostname: input.hostname,
      jobId: input.jobId,
      state: input.state,
      progress,
      reportId: input.reportId,
    };
  } catch {
    throw new Error("public_audit_api_status_invalid");
  }
}

export function parsePublicAuditHistoryV1(input: unknown): PublicAuditHistoryV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["hostname", "reports"]) ||
        typeof input.hostname !== "string" || normalizeHostname(input.hostname) !== input.hostname ||
        !Array.isArray(input.reports) || input.reports.length > PUBLIC_AUDIT_API_HISTORY_LIMIT_V1) invalid();
    const reports = input.reports.map(parseHistoryEntry);
    if (new Set(reports.map(({ reportId }) => reportId)).size !== reports.length ||
        reports.some((report, index) => index > 0 && Date.parse(reports[index - 1]!.completedAt) < Date.parse(report.completedAt))) invalid();
    return { hostname: input.hostname, reports };
  } catch {
    throw new Error("public_audit_api_history_invalid");
  }
}

function parseHistoryEntry(input: unknown): PublicAuditHistoryEntryV1 {
  if (!isRecord(input) || !hasExactKeys(input, ["reportId", "completedAt", "status", "scoreValue"]) ||
      typeof input.reportId !== "string" || !UUID.test(input.reportId) ||
      typeof input.completedAt !== "string" || !isCanonicalUtc(input.completedAt) ||
      !isOneOf(REPORT_STATES, input.status) ||
      input.scoreValue !== null && (!Number.isInteger(input.scoreValue) || (input.scoreValue as number) < 0 || (input.scoreValue as number) > 100)) invalid();
  return {
    reportId: input.reportId,
    completedAt: input.completedAt,
    status: input.status,
    scoreValue: input.scoreValue as number | null,
  };
}

function isCanonicalUtc(value: string): boolean {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).length === keys.length && keys.every((key) => Object.hasOwn(record, key));
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error("invalid");
}
