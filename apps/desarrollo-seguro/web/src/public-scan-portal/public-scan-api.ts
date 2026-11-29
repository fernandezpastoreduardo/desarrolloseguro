import {
  ACCEPT_JSON_HEADER,
  isAnalysisRequest,
  isDomainStatus,
  isPublicReport,
  isPublicReportHistory,
  readPublicJson,
  type AnalysisRequestResult,
  type DomainStatus,
  type PublicReport,
  type PublicReportHistoryEntry,
} from "./public-scan-contract.js";

const API_ROOT = "/api/desarrollo-seguro/v1";
const RETRY_AFTER_HEADER = "Retry-After";
const MAX_RETRY_AFTER_SECONDS = 3_600;
const RATE_LIMIT_MESSAGE = "Has hecho varias consultas seguidas. Espera un minuto y vuelve a intentarlo.";

type PublicScanFetch = typeof fetch;

export class PublicScanApiError extends Error {
  constructor(
    readonly code: "public_scan_http_error" | "public_scan_invalid_response",
    readonly status?: number,
    readonly retryAfter?: string | null,
  ) {
    super(code);
    this.name = "PublicScanApiError";
  }
}

export function getPublicScanReadErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof PublicScanApiError) || error.status !== 429) return fallback;
  const retryAfter = Number(error.retryAfter);
  if (
    !Number.isSafeInteger(retryAfter) ||
    retryAfter < 1 ||
    retryAfter > MAX_RETRY_AFTER_SECONDS
  ) {
    return RATE_LIMIT_MESSAGE;
  }
  const unit = retryAfter === 1 ? "segundo" : "segundos";
  return `Has hecho varias consultas seguidas. Espera ${retryAfter} ${unit} y vuelve a intentarlo.`;
}

export function createPublicScanApi(
  fetchImpl: PublicScanFetch = (...args) => globalThis.fetch(...args),
) {
  async function readResponse(response: Response): Promise<unknown> {
    if (!response.ok) {
      throw new PublicScanApiError(
        "public_scan_http_error",
        response.status,
        response.headers.get(RETRY_AFTER_HEADER),
      );
    }
    try {
      return await readPublicJson(response);
    } catch {
      throw new PublicScanApiError("public_scan_invalid_response");
    }
  }

  return {
    async loadReport(id: string): Promise<PublicReport> {
      const response = await fetchImpl(`${API_ROOT}/reports/${encodeURIComponent(id)}`, {
        method: "GET",
        headers: { Accept: ACCEPT_JSON_HEADER },
        credentials: "omit",
        cache: "no-store",
      });
      const payload = await readResponse(response);
      if (!isPublicReport(payload) || payload.id.toLowerCase() !== id.toLowerCase()) {
        throw new PublicScanApiError("public_scan_invalid_response");
      }
      return payload;
    },

    async loadStatusForTarget(hostname: string, targetUrl: string): Promise<DomainStatus> {
      const query = new URLSearchParams({ targetUrl });
      const response = await fetchImpl(
        `${API_ROOT}/domains/${encodeURIComponent(hostname)}/status?${query}`,
        {
          method: "GET",
          headers: { Accept: ACCEPT_JSON_HEADER },
          credentials: "omit",
          cache: "no-store",
        },
      );
      const payload = await readResponse(response);
      if (!isDomainStatus(payload)) throw new PublicScanApiError("public_scan_invalid_response");
      return payload;
    },

    async loadStatusForJob(
      hostname: string,
      jobId: string,
      signal: AbortSignal,
    ): Promise<DomainStatus> {
      const query = new URLSearchParams({ jobId });
      const response = await fetchImpl(
        `${API_ROOT}/domains/${encodeURIComponent(hostname)}/status?${query}`,
        {
          method: "GET",
          headers: { Accept: ACCEPT_JSON_HEADER },
          credentials: "omit",
          cache: "no-store",
          signal,
        },
      );
      const payload = await readResponse(response);
      if (!isDomainStatus(payload)) throw new PublicScanApiError("public_scan_invalid_response");
      return payload;
    },

    async loadHistory(hostname: string): Promise<PublicReportHistoryEntry[]> {
      const response = await fetchImpl(
        `${API_ROOT}/domains/${encodeURIComponent(hostname)}/history`,
        {
          method: "GET",
          headers: { Accept: ACCEPT_JSON_HEADER },
          credentials: "omit",
          cache: "no-store",
        },
      );
      const payload = await readResponse(response);
      if (!isPublicReportHistory(payload)) throw new PublicScanApiError("public_scan_invalid_response");
      return payload;
    },

    async requestAnalysis(hostname: string, targetUrl: string): Promise<AnalysisRequestResult> {
      const response = await fetchImpl(
        `${API_ROOT}/domains/${encodeURIComponent(hostname)}/analysis-requests`,
        {
          method: "POST",
          headers: {
            Accept: ACCEPT_JSON_HEADER,
            "Content-Type": "application/json",
          },
          credentials: "omit",
          cache: "no-store",
          body: JSON.stringify({ authorized: true, targetUrl }),
        },
      );
      const payload = await readResponse(response);
      if (
        !isAnalysisRequest(payload) ||
        payload.hostname !== hostname ||
        payload.targetUrl !== undefined && payload.targetUrl !== targetUrl
      ) {
        throw new PublicScanApiError("public_scan_invalid_response");
      }
      return payload;
    },
  };
}

export const publicScanApi = createPublicScanApi();
