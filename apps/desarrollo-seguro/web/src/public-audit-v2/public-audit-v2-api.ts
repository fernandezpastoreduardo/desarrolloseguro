import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { parsePublicAuditReportSummaryV1, type PublicAuditReportSummaryV1 } from "@desarrolloseguro/core/public-audit-report-summary-v1";
import { normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";
import { REPORT_API_PATH, takeEarlyReportResponse } from "../spa-boot/early-report-request.js";
import { loadPublicAuditReportChunk } from "./report/load-report-chunk.js";
import { readBoundedJson } from "./public-audit-v2-bounded-json.js";
import { hostnameInputErrorCode } from "./public-audit-v2-hostname-input.js";
import { parsePublicAuditV2Rectifications, type PublicAuditV2Rectification } from "./public-audit-v2-rectification.js";

const API_ROOT = "/api/desarrollo-seguro/v1/public-audit-v2";
const REPORT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const MAX_REPORT_BYTES = 16 * 1024 * 1024;
const MAX_HISTORY_BYTES = 64 * 1024;
const HISTORY_LIMIT = 12;
const MAX_SUMMARY_BYTES = 8 * 1024;
const HISTORY_REQUIRED_KEYS = ["reportId", "hostname", "status", "completedAt", "score", "methodology"] as const;
const HISTORY_OPTIONAL_KEYS = ["provisionalHttpNote"] as const;

export type PublicAuditV2HistoryEntry = {
  reportId: string;
  hostname: string;
  status: "complete" | "incomplete" | "failed";
  completedAt: string;
  score: number | null;
  methodology: "current" | "previous";
  /** T1: nota provisional por HTTP sin cifrar; la nota del informe se muestra marcada como «Provisional». */
  provisionalHttpNote: boolean;
};

// Informe sustituido por una versión posterior (dictamen 53, punto 1).
export const HISTORIC_REPORT_LABEL = "Informe histórico";

type LoadedMarks = { rectifications?: PublicAuditV2Rectification[]; historic?: true };

export type PublicAuditV2LoadedReport = PublicAuditPublishedReportV2 & LoadedMarks;

export type PublicAuditV2LoadedSummary = PublicAuditReportSummaryV1 & LoadedMarks;

export type PublicAuditV2ReadApi = ReturnType<typeof createPublicAuditV2ReadApi>;

export class PublicAuditV2ReadApiError extends Error {
  constructor(
    readonly code: "invalid_input" | "hostname_percent_encoding" | "hostname_reserved_suffix" | "http_error" | "invalid_response",
    readonly status?: number,
  ) {
    super(code);
    this.name = "PublicAuditV2ReadApiError";
  }
}

export function createPublicAuditV2ReadApi(fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args)) {
  async function getJson(path: string, maxBytes: number, early: Promise<Response> | null = null): Promise<unknown> {
    let response: Response;
    try {
      // Si la petición adelantada no llegó a tener respuesta (fallo de red), se pide de nuevo.
      const earlyResponse = early === null ? null : await early.catch(() => null);
      response = earlyResponse ?? await fetchImpl(path, {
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
      return await readBoundedJson(response, maxBytes);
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

    /** Informe de más de 90 días: solo queda el resumen. */
    async loadReportSummary(reportIdInput: string, expectedHostnameInput?: string): Promise<PublicAuditV2LoadedSummary> {
      const reportId = normalizeReportId(reportIdInput);
      const expectedHostname = expectedHostnameInput === undefined
        ? undefined
        : normalizeHostname(expectedHostnameInput);
      const input = await getJson(`${API_ROOT}/reports/${encodeURIComponent(reportId)}/summary`, MAX_SUMMARY_BYTES);
      try {
        const { published, marks, historic } = splitMarks(input);
        const summary = parsePublicAuditReportSummaryV1(published);
        if (summary.reportId !== reportId ||
            expectedHostname !== undefined && summary.hostname !== expectedHostname) invalidResponse();
        if (marks === undefined) return { ...summary, ...historic };
        return { ...summary, ...historic, rectifications: parsePublicAuditV2Rectifications(marks, null) };
      } catch {
        throw new PublicAuditV2ReadApiError("invalid_response");
      }
    },

    async loadReport(reportIdInput: string, expectedHostnameInput?: string): Promise<PublicAuditV2LoadedReport> {
      const reportId = normalizeReportId(reportIdInput);
      const expectedHostname = expectedHostnameInput === undefined
        ? undefined
        : normalizeHostname(expectedHostnameInput);
      const reportPath = `${REPORT_API_PATH}${encodeURIComponent(reportId)}`;
      // El validador vive en el paquete del informe: se pide a la vez que los datos.
      const [input, { parsePublicAuditPublicReportV2 }] = await Promise.all([
        getJson(reportPath, MAX_REPORT_BYTES, takeEarlyReportResponse(reportPath)),
        loadPublicAuditReportChunk(),
      ]);
      try {
        const { published, marks, historic } = splitMarks(input);
        const report = parsePublicAuditPublicReportV2(published);
        if (report.reportId !== reportId ||
            report.profileVersion !== "public-audit-v1" ||
            expectedHostname !== undefined && report.hostname !== expectedHostname) invalidResponse();
        if (marks === undefined) return { ...report, ...historic };
        const findingCodes = new Set(report.findings.map(({ findingCode }) => findingCode));
        return { ...report, ...historic, rectifications: parsePublicAuditV2Rectifications(marks, findingCodes) };
      } catch {
        throw new PublicAuditV2ReadApiError("invalid_response");
      }
    },
  };
}

export const publicAuditV2ReadApi = createPublicAuditV2ReadApi();

/** Las marcas viajan junto al informe; el contrato público estricto valida el informe sin ellas. */
function splitMarks(input: unknown): { published: unknown; marks?: unknown; historic: { historic?: true } } {
  if (!isRecord(input)) return { published: input, historic: {} };
  const { rectifications, historic, ...published } = input;
  if (Object.hasOwn(input, "historic") && historic !== true) invalidResponse();
  return {
    published,
    ...(Object.hasOwn(input, "rectifications") ? { marks: rectifications } : {}),
    historic: historic === true ? { historic: true } : {},
  };
}

function parseHistory(input: unknown, hostname: string): PublicAuditV2HistoryEntry[] {
  if (!Array.isArray(input) || input.length > HISTORY_LIMIT) invalidResponse();
  const entries = input.map((item): PublicAuditV2HistoryEntry => {
    // provisionalHttpNote es opcional para despliegues desfasados: ausente equivale a false.
    if (!isRecord(item) || !hasRequiredAndOptionalKeys(item, HISTORY_REQUIRED_KEYS, HISTORY_OPTIONAL_KEYS) ||
        (item.provisionalHttpNote !== undefined && typeof item.provisionalHttpNote !== "boolean") ||
        !isOneOf(["current", "previous"] as const, item.methodology) ||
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
      methodology: item.methodology,
      provisionalHttpNote: item.provisionalHttpNote === true,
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
  } catch (error) {
    throw new PublicAuditV2ReadApiError(hostnameInputErrorCode(error));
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

function hasRequiredAndOptionalKeys(record: Record<string, unknown>, required: readonly string[], optional: readonly string[]): boolean {
  const allowed = new Set([...required, ...optional]);
  return required.every((key) => Object.hasOwn(record, key)) && Object.keys(record).every((key) => allowed.has(key));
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
