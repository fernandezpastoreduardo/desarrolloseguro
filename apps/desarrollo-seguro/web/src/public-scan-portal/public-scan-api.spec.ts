import { describe, expect, it, vi } from "vitest";
import { PUBLIC_REPORT, REPORT_ID } from "./public-scan-portal.fixtures.js";
import {
  createPublicScanApi,
  getPublicScanReadErrorMessage,
  PublicScanApiError,
} from "./public-scan-api.js";

const STATUS = {
  hostname: "example.com",
  enrollment: "on_demand",
  state: "not_scanned",
  failureCode: null,
  activeJobId: null,
  lastReport: null,
  checkedAt: "2026-11-03T08:00:00.000Z",
};
const TARGET_URL = "https://example.com/careers?campaign=summer";
const JOB_ID = "123e4567-e89b-42d3-a456-426614174123";

describe("public scan API client", () => {
  it("loads a report with the public read request contract", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(PUBLIC_REPORT));
    const api = createPublicScanApi(fetchImpl);

    await expect(api.loadReport(REPORT_ID)).resolves.toEqual(PUBLIC_REPORT);
    expect(fetchImpl).toHaveBeenCalledWith(`/api/desarrollo-seguro/v1/reports/${REPORT_ID}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      cache: "no-store",
    });
  });

  it("loads status for the exact target URL, including its query", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(STATUS));
    const api = createPublicScanApi(fetchImpl);

    await expect(api.loadStatusForTarget("example.com", TARGET_URL)).resolves.toEqual(STATUS);
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/desarrollo-seguro/v1/domains/example.com/status?targetUrl=https%3A%2F%2Fexample.com%2Fcareers%3Fcampaign%3Dsummer",
      {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
      },
    );
  });

  it("loads a job status with the supplied AbortSignal", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(STATUS));
    const api = createPublicScanApi(fetchImpl);
    const controller = new AbortController();

    await expect(api.loadStatusForJob("example.com", JOB_ID, controller.signal)).resolves.toEqual(STATUS);
    expect(fetchImpl).toHaveBeenCalledWith(
      `/api/desarrollo-seguro/v1/domains/example.com/status?jobId=${JOB_ID}`,
      expect.objectContaining({ signal: controller.signal }),
    );
  });

  it("loads public history with the same read privacy options", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json([]));
    const api = createPublicScanApi(fetchImpl);

    await expect(api.loadHistory("example.com")).resolves.toEqual([]);
    expect(fetchImpl).toHaveBeenCalledWith("/api/desarrollo-seguro/v1/domains/example.com/history", {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      cache: "no-store",
    });
  });

  it("submits an explicitly authorized request for the exact target URL", async () => {
    const response = { hostname: "example.com", targetUrl: TARGET_URL, state: "queued", jobId: JOB_ID };
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(response, { status: 202 }));
    const api = createPublicScanApi(fetchImpl);

    await expect(api.requestAnalysis("example.com", TARGET_URL)).resolves.toEqual(response);
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/desarrollo-seguro/v1/domains/example.com/analysis-requests",
      {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        credentials: "omit",
        cache: "no-store",
        body: JSON.stringify({ authorized: true, targetUrl: TARGET_URL }),
      },
    );
  });

  it("rejects an analysis response for a different hostname or target URL", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        hostname: "other.example",
        targetUrl: TARGET_URL,
        state: "queued",
        jobId: JOB_ID,
      }),
    );
    const api = createPublicScanApi(fetchImpl);
    const error = await api.requestAnalysis("example.com", TARGET_URL).catch((value: unknown) => value);

    expect(error).toMatchObject({ code: "public_scan_invalid_response" });
  });

  it("rejects malformed JSON and mismatched identities without exposing response content", async () => {
    const secretBody = "server details and private target data";
    const malformedJson = new Response(secretBody, { status: 200 });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(malformedJson);
    const api = createPublicScanApi(fetchImpl);

    await expect(api.loadStatusForTarget("example.com", TARGET_URL)).rejects.toBeInstanceOf(PublicScanApiError);
    await expect(api.loadReport(REPORT_ID)).rejects.not.toThrow(secretBody);

    fetchImpl.mockResolvedValueOnce(Response.json({ ...PUBLIC_REPORT, id: "other-report-id" }));
    const mismatch = await api.loadReport(REPORT_ID).catch((value: unknown) => value);
    expect(mismatch).toMatchObject({ code: "public_scan_invalid_response" });
  });

  it("maps HTTP failures without reading their response bodies", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ message: "private server error" }, { status: 500 }),
    );
    const api = createPublicScanApi(fetchImpl);
    const error = await api.loadStatusForTarget("example.com", TARGET_URL).catch((value: unknown) => value);

    expect(error).toBeInstanceOf(PublicScanApiError);
    expect(String(error)).not.toContain("private server error");
    expect(getPublicScanReadErrorMessage(error, "generic read failure")).toBe("generic read failure");
  });

  it.each([
    ["5", "Has hecho varias consultas seguidas. Espera 5 segundos y vuelve a intentarlo."],
    ["0", "Has hecho varias consultas seguidas. Espera un minuto y vuelve a intentarlo."],
    ["3601", "Has hecho varias consultas seguidas. Espera un minuto y vuelve a intentarlo."],
    ["2", "Has hecho varias consultas seguidas. Espera 2 segundos y vuelve a intentarlo."],
  ])("keeps the bounded Retry-After message for %s seconds", async (retryAfter, expectedMessage) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("private server error", { status: 429, headers: { "Retry-After": retryAfter } }),
    );
    const api = createPublicScanApi(fetchImpl);
    const error = await api.loadStatusForTarget("example.com", TARGET_URL).catch((value: unknown) => value);

    expect(getPublicScanReadErrorMessage(error, "generic read failure")).toBe(expectedMessage);
  });
});
