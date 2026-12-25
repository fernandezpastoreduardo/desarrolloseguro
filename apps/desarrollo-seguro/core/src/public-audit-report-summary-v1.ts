/**
 * Resumen público de un informe de más de 90 días (R1). Contrato estricto compartido por API y web.
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md.
 */
import { PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1 } from "./public-audit-published-copy-v1.js";

export const PUBLIC_AUDIT_REPORT_SUMMARY_VERSION_V1 = "public-audit-report-summary-v1" as const;

export type PublicAuditReportSummaryV1 = {
  contractVersion: typeof PUBLIC_AUDIT_REPORT_SUMMARY_VERSION_V1;
  reportId: string;
  hostname: string;
  status: "complete" | "incomplete";
  completedAt: string;
  summaryCode: (typeof PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1)[number];
  score: number | null;
  methodology: "current" | "previous";
  scoreNote: "provisional" | "provisional_http" | null;
  reportSha256: string;
};

const KEYS = [
  "contractVersion", "reportId", "hostname", "status", "completedAt", "summaryCode", "score", "methodology",
  "scoreNote", "reportSha256",
] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const SHA256 = /^[0-9a-f]{64}$/u;

export function parsePublicAuditReportSummaryV1(input: unknown): PublicAuditReportSummaryV1 {
  if (typeof input !== "object" || input === null || Array.isArray(input)) invalid();
  const record = input as Record<string, unknown>;
  if (Object.keys(record).length !== KEYS.length || !KEYS.every((key) => Object.hasOwn(record, key))) invalid();
  const { contractVersion, reportId, hostname, status, completedAt, summaryCode, score, methodology, scoreNote, reportSha256 } = record;
  if (contractVersion !== PUBLIC_AUDIT_REPORT_SUMMARY_VERSION_V1 ||
      typeof reportId !== "string" || !UUID.test(reportId) ||
      typeof hostname !== "string" || hostname.length === 0 || hostname.length > 253 ||
      !isOneOf(["complete", "incomplete"], status) ||
      typeof completedAt !== "string" || !isCanonicalUtc(completedAt) ||
      !isOneOf(PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1, summaryCode) ||
      score !== null && !(typeof score === "number" && Number.isInteger(score) && score >= 0 && score <= 100) ||
      !isOneOf(["current", "previous"], methodology) ||
      scoreNote !== null && !isOneOf(["provisional", "provisional_http"], scoreNote) ||
      scoreNote === "provisional_http" && score !== null ||
      typeof reportSha256 !== "string" || !SHA256.test(reportSha256)) invalid();
  return { ...record } as PublicAuditReportSummaryV1;
}

function isOneOf(values: readonly string[], input: unknown): boolean {
  return typeof input === "string" && values.includes(input);
}

function isCanonicalUtc(input: string): boolean {
  const timestamp = Date.parse(input);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === input;
}

function invalid(): never {
  throw new Error("public_audit_report_summary_invalid");
}
