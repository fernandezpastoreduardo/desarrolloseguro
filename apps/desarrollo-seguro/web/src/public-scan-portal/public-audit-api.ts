import { normalizeHostname, type PublicAuditPublishedReportV1 } from "@desarrolloseguro/core";
import { parsePublicAuditReportResponse } from "./public-audit-report-parser.js";

const API_ROOT = "/api/desarrollo-seguro/v1/public-audit";
const REPORT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const HISTORY_LIMIT = 12;

export type PublicAuditHistoryEntry = {
  reportId: string;
  hostname: string;
  profileVersion: "public-audit-v1";
  status: "complete" | "incomplete" | "failed";
  completedAt: string;
  score: number | null;
};

export class PublicAuditApiError extends Error {
  constructor(
    readonly code: "public_audit_http_error" | "public_audit_invalid_response",
    readonly status?: number,
  ) {
    super(code);
    this.name = "PublicAuditApiError";
  }
}

export function createPublicAuditApi(fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args)) {
  async function readJson(response: Response): Promise<unknown> {
    if (!response.ok) throw new PublicAuditApiError("public_audit_http_error", response.status);
    try {
      return await response.json() as unknown;
    } catch {
      throw new PublicAuditApiError("public_audit_invalid_response");
    }
  }

  return {
    async loadReport(reportIdInput: string, hostnameInput: string): Promise<PublicAuditPublishedReportV1> {
      const reportId = normalizeReportId(reportIdInput);
      const hostname = normalizeHostnameSafe(hostnameInput);
      const response = await fetchImpl(`${API_ROOT}/reports/${encodeURIComponent(reportId)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
      });
      try {
        return parsePublicAuditReportResponse(await readJson(response), reportId, hostname);
      } catch (error) {
        if (error instanceof PublicAuditApiError) throw error;
        throw new PublicAuditApiError("public_audit_invalid_response");
      }
    },

    async loadHistory(hostnameInput: string): Promise<PublicAuditHistoryEntry[]> {
      const hostname = normalizeHostnameSafe(hostnameInput);
      const response = await fetchImpl(`${API_ROOT}/domains/${encodeURIComponent(hostname)}/history`, {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
      });
      const payload = await readJson(response);
      try {
        return parseHistory(payload, hostname);
      } catch {
        throw new PublicAuditApiError("public_audit_invalid_response");
      }
    },
  };
}

export const publicAuditApi = createPublicAuditApi();

function parseHistory(input: unknown, hostname: string): PublicAuditHistoryEntry[] {
  if (!Array.isArray(input) || input.length > HISTORY_LIMIT) invalidResponse();
  const entries = input.map((item) => {
    if (!isRecord(item) || !hasExactKeys(item, ["reportId", "hostname", "profileVersion", "status", "completedAt", "score"]) ||
        typeof item.reportId !== "string" || !REPORT_ID.test(item.reportId) || item.hostname !== hostname ||
        item.profileVersion !== "public-audit-v1" || !isOneOf(["complete", "incomplete", "failed"] as const, item.status) ||
        typeof item.completedAt !== "string" || !isCanonicalUtc(item.completedAt) ||
        item.score !== null && (!Number.isInteger(item.score) || (item.score as number) < 0 || (item.score as number) > 100)) invalidResponse();
    return {
      reportId: item.reportId,
      hostname,
      profileVersion: "public-audit-v1" as const,
      status: item.status,
      completedAt: item.completedAt,
      score: item.score as number | null,
    };
  });
  if (new Set(entries.map(({ reportId }) => reportId)).size !== entries.length ||
      entries.some((entry, index) => index > 0 && Date.parse(entries[index - 1]!.completedAt) < Date.parse(entry.completedAt))) invalidResponse();
  return entries;
}

function normalizeReportId(input: unknown): string {
  if (typeof input !== "string" || !REPORT_ID.test(input)) throw new PublicAuditApiError("public_audit_invalid_response");
  return input;
}

function normalizeHostnameSafe(input: unknown): string {
  try {
    return normalizeHostname(input);
  } catch {
    throw new PublicAuditApiError("public_audit_invalid_response");
  }
}

function isCanonicalUtc(input: string): boolean {
  const timestamp = Date.parse(input);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === input;
}

function hasExactKeys(record: Record<string, unknown>, expected: string[]): boolean {
  return Object.keys(record).length === expected.length && expected.every((key) => Object.hasOwn(record, key));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function isOneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input);
}

function invalidResponse(): never {
  throw new Error("public_audit_invalid_response");
}
