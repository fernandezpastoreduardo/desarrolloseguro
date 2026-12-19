import { describe, expect, it } from "vitest";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { publicAuditReportV2Fixture } from "../public-scan-portal/public-audit-report-test-fixture";
import { createPublicAuditV2AdmissionApi } from "./public-audit-v2-admission-api";
import reportSource from "../../../../../scripts/fixtures/public-audit-v2-report.json?raw";
import jobSource from "../../../../../scripts/fixtures/public-audit-v2-job-running.json?raw";

// Los JSON de scripts/fixtures los sirve el laboratorio Lighthouse (scripts/lighthouse-api-fixtures.mjs).
describe("fixtures de API del laboratorio Lighthouse", () => {
  it("el informe es el fixture browser-state y lo valida el parser público", () => {
    const report = JSON.parse(reportSource);
    expect(report).toEqual(JSON.parse(JSON.stringify(publicAuditReportV2Fixture("browser-state"))));
    expect(parsePublicAuditPublicReportV2(report)).toMatchObject({
      reportId: "123e4567-e89b-42d3-a456-426614174200",
      hostname: "example.org",
    });
  });

  it("el trabajo en curso lo valida el parser del cliente de admisión", async () => {
    const body = jobSource;
    const api = createPublicAuditV2AdmissionApi(async () => new Response(body, { status: 200 }));
    await expect(api.loadJob("example.org", "123e4567-e89b-42d3-a456-426614174299")).resolves.toMatchObject({
      state: "running",
      progress: { stage: "capture", code: "started" },
    });
  });
});
