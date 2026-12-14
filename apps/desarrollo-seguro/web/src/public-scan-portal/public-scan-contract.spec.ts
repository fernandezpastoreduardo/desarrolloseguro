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

  it("accepts internal-audit diagnostics only on Grumphya and rejects unrecognized fields or codes", () => {
    const internalAuditDiagnostic = {
      policyVersion: "internal-audit-diagnostic-v1",
      status: "failed",
      stage: "runtime",
      counts: { completedOperations: 3, totalOperations: 7 },
      reasonCode: "internal_audit_resource_unavailable",
      failedOperation: "privacy_observation",
    } as const;
    const grumphyaReport = { ...PUBLIC_REPORT, hostname: "grumphya.com", internalAuditDiagnostic };

    expect(isPublicReport(grumphyaReport)).toBe(true);
    expect(isPublicReport({ ...PUBLIC_REPORT, internalAuditDiagnostic })).toBe(false);
    expect(isPublicReport({
      ...grumphyaReport,
      internalAuditDiagnostic: { ...internalAuditDiagnostic, reasonCode: "raw failure detail" },
    })).toBe(false);
    expect(isPublicReport({
      ...grumphyaReport,
      internalAuditDiagnostic: { ...internalAuditDiagnostic, rawError: "secret content" },
    })).toBe(false);

    expect(isPublicReport({
      ...PUBLIC_REPORT,
      hostname: "grumphya.com",
      internalAuditDiagnostic: {
        policyVersion: "internal-audit-diagnostic-v1",
        status: "transport_failure",
        stage: "transport",
        completedOperations: null,
        totalOperations: null,
        transportFailureCode: "socket_unavailable",
      },
    })).toBe(true);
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
