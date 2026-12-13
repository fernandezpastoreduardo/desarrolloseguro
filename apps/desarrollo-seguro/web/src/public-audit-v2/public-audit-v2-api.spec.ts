import { describe, expect, it, vi } from "vitest";
import { publicAuditReportV2Fixture } from "../public-scan-portal/public-audit-report-test-fixture.js";
import { createPublicAuditV2ReadApi, PublicAuditV2ReadApiError } from "./public-audit-v2-api.js";

const HOST = "example.org";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const HISTORY = [{
  reportId: REPORT_ID,
  hostname: HOST,
  status: "incomplete",
  completedAt: "2026-12-10T12:00:00.000Z",
  score: null,
}];

describe("public audit V2 read API", () => {
  it("loads history from the dedicated GET route without credentials or caching", async () => {
    const fetchImpl = vi.fn(async () => Response.json(HISTORY));
    const api = createPublicAuditV2ReadApi(fetchImpl);

    await expect(api.loadHistory("EXAMPLE.ORG.")).resolves.toEqual(HISTORY);
    expect(fetchImpl).toHaveBeenCalledWith(
      `/api/desarrollo-seguro/v1/public-audit-v2/domains/${HOST}/history`,
      expect.objectContaining({ method: "GET", credentials: "omit", cache: "no-store" }),
    );
  });

  it("rejects invalid domains before making a request", async () => {
    const fetchImpl = vi.fn();
    const api = createPublicAuditV2ReadApi(fetchImpl);

    await expect(api.loadHistory("localhost")).rejects.toMatchObject({ code: "invalid_input" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ["another hostname", [{ ...HISTORY[0]!, hostname: "other.example.org" }]],
    ["extra fields", [{ ...HISTORY[0]!, rawPayload: "cookie=secret" }]],
    ["invalid score", [{ ...HISTORY[0]!, score: 101 }]],
  ])("rejects history containing %s", async (_label, payload) => {
    const api = createPublicAuditV2ReadApi(vi.fn(async () => Response.json(payload)));
    await expect(api.loadHistory(HOST)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("loads and validates a V2 report against its route ID and expected hostname", async () => {
    const report = publicAuditReportV2Fixture();
    const fetchImpl = vi.fn(async () => Response.json(report));
    const api = createPublicAuditV2ReadApi(fetchImpl);

    await expect(api.loadReport(report.reportId, HOST)).resolves.toMatchObject({
      reportId: report.reportId,
      hostname: HOST,
      policyVersion: "public-audit-published-report-v2",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      `/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT_ID}`,
      expect.objectContaining({ method: "GET", credentials: "omit", cache: "no-store" }),
    );
  });

  it("rejects mismatched report identity, legacy reports, and non-success responses", async () => {
    const report = publicAuditReportV2Fixture();
    const mismatch = createPublicAuditV2ReadApi(vi.fn(async () => Response.json({ ...report, hostname: "other.example.org" })));
    await expect(mismatch.loadReport(report.reportId, HOST)).rejects.toBeInstanceOf(PublicAuditV2ReadApiError);

    const malformed = createPublicAuditV2ReadApi(vi.fn(async () => Response.json({ policyVersion: "public-audit-published-report-v1" })));
    await expect(malformed.loadReport(REPORT_ID)).rejects.toMatchObject({ code: "invalid_response" });

    const httpError = createPublicAuditV2ReadApi(vi.fn(async () => new Response(null, { status: 404 })));
    await expect(httpError.loadReport(REPORT_ID)).rejects.toMatchObject({ code: "http_error", status: 404 });
  });
});
