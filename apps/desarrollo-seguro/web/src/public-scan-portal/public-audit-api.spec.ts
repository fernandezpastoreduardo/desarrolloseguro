import { describe, expect, it, vi } from "vitest";
import { createPublicAuditApi, PublicAuditApiError } from "./public-audit-api.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

const HOST = "example.org";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const MAX_REPORT_BYTES = 16 * 1024 * 1024;
const MAX_HISTORY_BYTES = 64 * 1024;

describe("public audit API client", () => {
  it("loads a report through its dedicated route with no-store, omitted credentials and exact host binding", async () => {
    const fetchImpl = vi.fn(async () => Response.json(publicAuditReportFixture()));
    const api = createPublicAuditApi(fetchImpl);
    await expect(api.loadReport(REPORT_ID, HOST)).resolves.toMatchObject({ reportId: REPORT_ID, hostname: HOST });
    expect(fetchImpl).toHaveBeenCalledWith(
      `/api/desarrollo-seguro/v1/public-audit/reports/${REPORT_ID}`,
      expect.objectContaining({ method: "GET", credentials: "omit", cache: "no-store" }),
    );
  });

  it("returns the V2 public DTO from the same dedicated read route", async () => {
    const report = publicAuditReportV2Fixture();
    const fetchImpl = vi.fn(async () => Response.json(report));
    const api = createPublicAuditApi(fetchImpl);
    await expect(api.loadReport(report.reportId)).resolves.toMatchObject({
      reportId: report.reportId,
      profileVersion: "public-audit-v1",
      policyVersion: "public-audit-published-report-v2",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      `/api/desarrollo-seguro/v1/public-audit/reports/${report.reportId}`,
      expect.objectContaining({ method: "GET", credentials: "omit", cache: "no-store" }),
    );
  });

  it("loads by report id without trusting a hostname from the URL", async () => {
    const fetchImpl = vi.fn(async () => Response.json(publicAuditReportFixture()));
    const api = createPublicAuditApi(fetchImpl);
    await expect(api.loadReport(REPORT_ID)).resolves.toMatchObject({
      reportId: REPORT_ID,
      hostname: HOST,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      `/api/desarrollo-seguro/v1/public-audit/reports/${REPORT_ID}`,
      expect.objectContaining({ credentials: "omit", cache: "no-store" }),
    );
  });

  it("loads only history rows for the exact canonical hostname and new profile", async () => {
    const entry = {
      reportId: REPORT_ID, hostname: HOST, profileVersion: "public-audit-v1",
      status: "complete", completedAt: "2026-12-10T12:00:00.000Z", score: 92,
    };
    const fetchImpl = vi.fn(async () => Response.json([entry]));
    const api = createPublicAuditApi(fetchImpl);
    await expect(api.loadHistory("EXAMPLE.ORG.")).resolves.toEqual([entry]);
    expect(fetchImpl).toHaveBeenCalledWith(
      `/api/desarrollo-seguro/v1/public-audit/domains/${HOST}/history`,
      expect.objectContaining({ credentials: "omit", cache: "no-store" }),
    );
  });

  it("rejects cross-host, legacy, malformed, and non-success responses", async () => {
    const crossHost = createPublicAuditApi(vi.fn(async () => Response.json([{
      reportId: REPORT_ID, hostname: "other.example.org", profileVersion: "public-audit-v1",
      status: "complete", completedAt: "2026-12-10T12:00:00.000Z", score: 92,
    }])));
    await expect(crossHost.loadHistory(HOST)).rejects.toMatchObject({ code: "public_audit_invalid_response" });

    const invalidReport = createPublicAuditApi(vi.fn(async () => Response.json({ policyVersion: "domain-v5" })));
    await expect(invalidReport.loadReport(REPORT_ID, HOST)).rejects.toBeInstanceOf(PublicAuditApiError);

    const httpError = createPublicAuditApi(vi.fn(async () => new Response(null, { status: 503 })));
    await expect(httpError.loadReport(REPORT_ID, HOST)).rejects.toMatchObject({ code: "public_audit_http_error", status: 503 });
  });

  it("does not request a URL for a malformed host or report identifier", async () => {
    const fetchImpl = vi.fn();
    const api = createPublicAuditApi(fetchImpl);
    await expect(api.loadHistory("localhost")).rejects.toBeInstanceOf(PublicAuditApiError);
    await expect(api.loadReport("bad", HOST)).rejects.toBeInstanceOf(PublicAuditApiError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("accepts a report body exactly at the byte limit when Content-Length is absent", async () => {
    const report = publicAuditReportFixture();
    const body = padJsonToBytes(report, MAX_REPORT_BYTES);
    const response = streamedResponse([new TextEncoder().encode(body)]);
    const api = createPublicAuditApi(vi.fn(async () => response));

    await expect(api.loadReport(REPORT_ID, HOST)).resolves.toMatchObject({ reportId: REPORT_ID });
  });

  it("accepts history exactly at its byte limit when Content-Length is present", async () => {
    const entry = {
      reportId: REPORT_ID, hostname: HOST, profileVersion: "public-audit-v1",
      status: "complete", completedAt: "2026-12-10T12:00:00.000Z", score: 92,
    };
    const body = padJsonToBytes([entry], MAX_HISTORY_BYTES);
    const response = streamedResponse([new TextEncoder().encode(body)], MAX_HISTORY_BYTES);
    const api = createPublicAuditApi(vi.fn(async () => response));

    await expect(api.loadHistory(HOST)).resolves.toEqual([entry]);
  });

  it("cancels a known-length report stream as soon as decoded bytes exceed the limit", async () => {
    const cancelled = vi.fn();
    const report = publicAuditReportFixture();
    const body = `${JSON.stringify(report)}${" ".repeat(MAX_REPORT_BYTES + 1)}`;
    const response = streamedResponse([new TextEncoder().encode(body)], MAX_REPORT_BYTES + 1, cancelled, true);
    const api = createPublicAuditApi(vi.fn(async () => response));

    await expect(api.loadReport(REPORT_ID)).rejects.toMatchObject({ code: "public_audit_invalid_response" });
    expect(cancelled).toHaveBeenCalledOnce();
  });

  it("cancels an unknown-length history stream at limit plus one byte", async () => {
    const cancelled = vi.fn();
    const response = streamedResponse([new Uint8Array(MAX_HISTORY_BYTES + 1)], undefined, cancelled, true);
    const api = createPublicAuditApi(vi.fn(async () => response));

    await expect(api.loadHistory(HOST)).rejects.toMatchObject({ code: "public_audit_invalid_response" });
    expect(cancelled).toHaveBeenCalledOnce();
  });

  it.each([
    ["invalid UTF-8", new Uint8Array([0xc3, 0x28])],
    ["invalid JSON", new TextEncoder().encode("{broken")],
  ])("rejects %s without exposing response content", async (_label, bytes) => {
    const api = createPublicAuditApi(vi.fn(async () => streamedResponse([bytes])));

    await expect(api.loadReport(REPORT_ID)).rejects.toMatchObject({ code: "public_audit_invalid_response" });
  });

  it("rejects a stream that errors while being read", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.error(new Error("private stream detail")); },
    });
    const api = createPublicAuditApi(vi.fn(async () => new Response(body)));

    await expect(api.loadReport(REPORT_ID)).rejects.toMatchObject({ code: "public_audit_invalid_response" });
  });

  it("preserves HTTP status without reading an error body", async () => {
    const cancelled = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel: cancelled });
    const response = new Response(body, { status: 503 });
    const read = vi.spyOn(body, "getReader");
    const parse = vi.spyOn(response, "json");
    const api = createPublicAuditApi(vi.fn(async () => response));

    await expect(api.loadReport(REPORT_ID)).rejects.toMatchObject({ code: "public_audit_http_error", status: 503 });
    expect(read).not.toHaveBeenCalled();
    expect(parse).not.toHaveBeenCalled();
    expect(cancelled).toHaveBeenCalledOnce();
  });
});

function padJsonToBytes(input: unknown, byteLimit: number): string {
  const json = JSON.stringify(input);
  const jsonBytes = new TextEncoder().encode(json).byteLength;
  if (jsonBytes > byteLimit) throw new Error("fixture_exceeds_test_limit");
  return `${json}${" ".repeat(byteLimit - jsonBytes)}`;
}

function streamedResponse(
  chunks: Uint8Array[],
  contentLength?: number,
  onCancel = vi.fn(),
  keepOpen = false,
): Response {
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index++];
      if (chunk !== undefined) controller.enqueue(chunk);
      else if (!keepOpen) controller.close();
    },
    cancel(reason) { onCancel(reason); },
  });
  return new Response(body, {
    status: 200,
    headers: contentLength === undefined ? undefined : { "Content-Length": String(contentLength) },
  });
}
