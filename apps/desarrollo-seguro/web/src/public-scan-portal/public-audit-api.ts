import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";
import { parsePublicAuditReportResponse } from "./public-audit-report-parser.js";

const API_ROOT = "/api/desarrollo-seguro/v1/public-audit";
const REPORT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const HISTORY_LIMIT = 12;
const MAX_REPORT_RESPONSE_BYTES = 16 * 1024 * 1024;
const MAX_HISTORY_RESPONSE_BYTES = 64 * 1024;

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
  async function readJson(response: Response, maxBytes: number): Promise<unknown> {
    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // Preserve the HTTP status even when a locked/failed body cannot cancel.
      }
      throw new PublicAuditApiError("public_audit_http_error", response.status);
    }
    try {
      const body = response.body;
      if (body === null) throw new Error("public_audit_empty_body");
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
            throw new Error("public_audit_response_too_large");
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
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      return JSON.parse(text) as unknown;
    } catch {
      throw new PublicAuditApiError("public_audit_invalid_response");
    }
  }

  return {
    async loadReport(
      reportIdInput: string,
      expectedHostnameInput?: string,
    ): Promise<PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2> {
      const reportId = normalizeReportId(reportIdInput);
      const expectedHostname = expectedHostnameInput === undefined
        ? undefined
        : normalizeHostnameSafe(expectedHostnameInput);
      const response = await fetchImpl(`${API_ROOT}/reports/${encodeURIComponent(reportId)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
      });
      try {
        return parsePublicAuditReportResponse(
          await readJson(response, MAX_REPORT_RESPONSE_BYTES),
          reportId,
          expectedHostname,
        );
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
      const payload = await readJson(response, MAX_HISTORY_RESPONSE_BYTES);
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
      return normalizePublicAuditHostname(input);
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
