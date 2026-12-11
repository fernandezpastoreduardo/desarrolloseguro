import { describe, expect, it, vi } from "vitest";
import { createPublicAuditApi, PublicAuditApiError } from "./public-audit-api.js";
import { publicAuditReportFixture } from "./public-audit-report-test-fixture.js";

const HOST = "example.org";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";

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
});
