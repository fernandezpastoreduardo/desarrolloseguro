// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PUBLIC_REPORT } from "./public-scan-portal.fixtures.js";
import {
  isAnalysisRequest,
  isDomainStatus,
  isPublicHostname,
  isPublicReport,
  isPublicReportHistory,
  isSafePublicTargetPath,
  isUuid,
  readPublicJson,
} from "./public-scan-contract.js";

describe("public scan response contract", () => {
  it("accepts and rejects report payloads at the complete report boundary", () => {
    expect(isPublicReport(PUBLIC_REPORT)).toBe(true);
    expect(isPublicReport({ ...PUBLIC_REPORT, scope: ["//outside.example"] })).toBe(false);
    expect(isPublicReport({ ...PUBLIC_REPORT, id: "not-a-uuid" })).toBe(false);
  });

  it("acepta el resultado global de la revisión interna solo en Grumphya y sin datos de más", () => {
    const internalAuditResult = { policyVersion: "private-review-public-v2", reviewedOn: "2026-09-01", outcome: "sin_incidencias" };
    const grumphyaReport = { ...PUBLIC_REPORT, hostname: "grumphya.com", internalAuditResult };

    expect(isPublicReport(grumphyaReport)).toBe(true);
    expect(isPublicReport({ ...grumphyaReport, internalAuditResult: null })).toBe(true);
    expect(isPublicReport({ ...PUBLIC_REPORT, internalAuditResult })).toBe(false);
    expect(isPublicReport({ ...grumphyaReport, internalAuditResult: { ...internalAuditResult, criteria: [] } })).toBe(false);
  });
  it("validates domain status and keeps invalid nested reports out", () => {
    const status = {
      hostname: "example.com",
      enrollment: "on_demand",
      state: "fresh",
      failureCode: null,
      activeJobId: null,
      lastReport: PUBLIC_REPORT,
      checkedAt: "2026-11-03T08:01:00.000Z",
    };

    expect(isDomainStatus(status)).toBe(true);
    expect(isDomainStatus({ ...status, lastReport: { ...PUBLIC_REPORT, id: "bad" } })).toBe(false);
    expect(isDomainStatus({ ...status, state: "failed" })).toBe(false);
  });

  it("validates analysis admission states and job identifiers", () => {
    expect(isAnalysisRequest({
      hostname: "example.com",
      targetUrl: "https://example.com/path?campaign=1",
      state: "queued",
      jobId: "123e4567-e89b-42d3-a456-426614174123",
    })).toBe(true);
    expect(isAnalysisRequest({ hostname: "example.com", targetUrl: "https://example.com/", state: "queued" })).toBe(false);
    expect(isAnalysisRequest({ hostname: "example.com", targetUrl: "https://example.com/", state: "cached", jobId: "123e4567-e89b-42d3-a456-426614174123" })).toBe(false);
    expect(isAnalysisRequest({ hostname: "example.com", targetUrl: "https://example.com/", state: "unexpected" })).toBe(false);
  });

  it("validates report history bounds and entries", () => {
    expect(isPublicReportHistory([])).toBe(true);
    const entry = {
      id: PUBLIC_REPORT.id,
      hostname: PUBLIC_REPORT.hostname,
      profileVersion: PUBLIC_REPORT.profileVersion,
      completedAt: PUBLIC_REPORT.completedAt,
      expiresAt: PUBLIC_REPORT.expiresAt,
      verdict: PUBLIC_REPORT.verdict,
      globalAssessment: PUBLIC_REPORT.globalAssessment,
      score: null,
      assessedCriteria: 1,
      totalCriteria: 8,
      certificationState: null,
    };
    expect(isPublicReportHistory([entry])).toBe(true);
    expect(isPublicReportHistory([{ id: "invalid" }])).toBe(false);
    expect(isPublicReportHistory(Array.from({ length: 13 }, () => entry))).toBe(false);
  });

  it("keeps hostname, path, and identifier helpers exact", () => {
    expect(isPublicHostname("example.com")).toBe(true);
    expect(isPublicHostname("127.0.0.1")).toBe(false);
    expect(isSafePublicTargetPath("/careers?campaign=summer")).toBe(true);
    expect(isSafePublicTargetPath("//outside.example/" )).toBe(false);
    expect(isSafePublicTargetPath("/careers#section")).toBe(false);
    expect(isUuid("123e4567-e89b-42d3-a456-426614174000")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
  });

  it("accepts JSON response media types and rejects other response types", async () => {
    await expect(readPublicJson(Response.json({ ok: true }))).resolves.toEqual({ ok: true });
    await expect(readPublicJson(new Response("{}", { headers: { "Content-Type": "application/problem+json" } }))).resolves.toEqual({});
    await expect(readPublicJson(new Response("{}", { headers: { "Content-Type": "text/plain" } }))).rejects.toThrow("invalid_public_response_content_type");
  });
});
