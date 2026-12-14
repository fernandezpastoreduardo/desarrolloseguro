import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";

const API_ROOT = "/api/desarrollo-seguro/v1/public-audit-v2";
const REPORT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const MAX_REPORT_BYTES = 16 * 1024 * 1024;
const MAX_HISTORY_BYTES = 64 * 1024;
const HISTORY_LIMIT = 12;

export type PublicAuditV2HistoryEntry = {
  reportId: string;
  hostname: string;
  status: "complete" | "incomplete" | "failed";
  completedAt: string;
  score: number | null;
};

export type PublicAuditV2ReadApi = ReturnType<typeof createPublicAuditV2ReadApi>;

export class PublicAuditV2ReadApiError extends Error {
  constructor(
    readonly code: "invalid_input" | "http_error" | "invalid_response",
    readonly status?: number,
  ) {
    super(code);
    this.name = "PublicAuditV2ReadApiError";
  }
}

export function createPublicAuditV2ReadApi(fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args)) {
  async function getJson(path: string, maxBytes: number): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchImpl(path, {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
      });
    } catch {
      throw new PublicAuditV2ReadApiError("http_error");
    }
    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // Keep the HTTP status when the failed response cannot be cancelled.
      }
      throw new PublicAuditV2ReadApiError("http_error", response.status);
    }

    try {
      const body = response.body;
      if (!body) throw new Error("public_audit_v2_empty_response");
      const reader = body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel();
            throw new Error("public_audit_v2_response_too_large");
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }

      const bytes = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
    } catch {
      throw new PublicAuditV2ReadApiError("invalid_response");
    }
  }

  return {
    async loadHistory(hostnameInput: string): Promise<PublicAuditV2HistoryEntry[]> {
      const hostname = normalizeHostname(hostnameInput);
      const input = await getJson(
        `${API_ROOT}/domains/${encodeURIComponent(hostname)}/history`,
        MAX_HISTORY_BYTES,
      );
      try {
        return parseHistory(input, hostname);
      } catch {
        throw new PublicAuditV2ReadApiError("invalid_response");
      }
    },

    async loadReport(reportIdInput: string, expectedHostnameInput?: string): Promise<PublicAuditPublishedReportV2> {
      const reportId = normalizeReportId(reportIdInput);
      const expectedHostname = expectedHostnameInput === undefined
        ? undefined
        : normalizeHostname(expectedHostnameInput);
      const input = await getJson(`${API_ROOT}/reports/${encodeURIComponent(reportId)}`, MAX_REPORT_BYTES);
      try {
        const report = parsePublicAuditPublicReportV2(input);
        if (report.reportId !== reportId ||
            report.profileVersion !== "public-audit-v1" ||
            expectedHostname !== undefined && report.hostname !== expectedHostname) invalidResponse();
        return report;
      } catch {
        throw new PublicAuditV2ReadApiError("invalid_response");
      }
    },
  };
}

export const publicAuditV2ReadApi = createPublicAuditV2ReadApi();

function parseHistory(input: unknown, hostname: string): PublicAuditV2HistoryEntry[] {
  if (!Array.isArray(input) || input.length > HISTORY_LIMIT) invalidResponse();
  const entries = input.map((item): PublicAuditV2HistoryEntry => {
    if (!isRecord(item) || !hasExactKeys(item, ["reportId", "hostname", "status", "completedAt", "score"]) ||
        typeof item.reportId !== "string" || !REPORT_ID.test(item.reportId) || item.hostname !== hostname ||
        !isOneOf(["complete", "incomplete", "failed"] as const, item.status) ||
        typeof item.completedAt !== "string" || !isCanonicalUtc(item.completedAt) ||
        item.score !== null && (!Number.isInteger(item.score) || (item.score as number) < 0 || (item.score as number) > 100)) {
      invalidResponse();
    }
    return {
      reportId: item.reportId.toLowerCase(),
      hostname,
      status: item.status,
      completedAt: item.completedAt,
      score: item.score as number | null,
    };
  });

  if (new Set(entries.map(({ reportId }) => reportId)).size !== entries.length ||
      entries.some((entry, index) => index > 0 && Date.parse(entries[index - 1]!.completedAt) < Date.parse(entry.completedAt))) {
    invalidResponse();
  }
  return entries;
}

function normalizeHostname(input: unknown): string {
  try {
    return normalizePublicAuditHostname(input);
  } catch {
    throw new PublicAuditV2ReadApiError("invalid_input");
  }
}

function normalizeReportId(input: unknown): string {
  if (typeof input !== "string" || !REPORT_ID.test(input)) {
    throw new PublicAuditV2ReadApiError("invalid_input");
  }
  return input.toLowerCase();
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
  throw new Error("public_audit_v2_invalid_response");
}
