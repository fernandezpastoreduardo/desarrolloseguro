import { describe, expect, it } from "vitest";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { lighthouseReportFixture } from "./lighthouse-report-fixture.js";
import { createPublicAuditV2AdmissionApi } from "./public-audit-v2-admission-api";
import reportSource from "../../../../../scripts/fixtures/public-audit-v2-report.json?raw";
import jobSource from "../../../../../scripts/fixtures/public-audit-v2-job-running.json?raw";

// Los JSON de scripts/fixtures los sirve el laboratorio Lighthouse (scripts/lighthouse-api-fixtures.mjs).
describe("fixtures de API del laboratorio Lighthouse", () => {
  it("el informe es el fixture browser-state con rendimiento y accesibilidad, y lo valida el parser público", () => {
    const report = JSON.parse(reportSource);
    expect(report).toEqual(JSON.parse(JSON.stringify(lighthouseReportFixture())));
    expect(parsePublicAuditPublicReportV2(report)).toMatchObject({
      reportId: "123e4567-e89b-42d3-a456-426614174200",
      hostname: "example.org",
    });
  });

  it("el informe trae los dos perfiles medidos de rendimiento y las incidencias de accesibilidad", () => {
    const report = JSON.parse(reportSource);
    expect(report.performanceMeasurements.map((row: { profile: string; status: string }) => [row.profile, row.status]))
      .toEqual([["mobile", "measured"], ["desktop", "measured"]]);
    expect(report.accessibilityMeasurements).toHaveLength(2);
    const states = report.accessibilityMeasurements.flatMap((row: { checks: Array<{ state: string }> }) => row.checks.map(({ state }) => state));
    expect(states).toContain("confirmed_issue");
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
