import { describe, expect, it } from "vitest";
import {
  parsePublicAuditAdmissionRequestV1,
  parsePublicAuditAdmissionV1,
  parsePublicAuditHistoryV1,
  parsePublicAuditJobStatusV1,
} from "./public-audit-api-v1.js";

const JOB_ID = "d38bca2f-5379-4c8f-843d-8f39d755a2ce";
const REPORT_ID = "911e6c6d-b63f-45db-aac0-3c16d5799238";
const PROGRESS = {
  policyVersion: "public-audit-progress-v1",
  aspects: { ethics: "pending", privacy: "pending", security: "pending", performance: "pending" },
};

describe("public audit API v1 contracts", () => {
  it("accepts only explicit public scan requests with safe HTTP(S) targets", () => {
    expect(parsePublicAuditAdmissionRequestV1({ authorized: true, targetUrl: "https://example.com/privacy" }))
      .toEqual({ authorized: true, targetUrl: "https://example.com/privacy" });
    for (const targetUrl of [
      "http://user:secret@example.com/",
      "javascript:alert(1)",
      "https://example.com/#private",
      `https://example.com/${"a".repeat(2_050)}`,
    ]) {
      expect(() => parsePublicAuditAdmissionRequestV1({ authorized: true, targetUrl }))
        .toThrow("public_audit_api_request_invalid");
    }
    expect(() => parsePublicAuditAdmissionRequestV1({ authorized: false, targetUrl: "https://example.com/" }))
      .toThrow("public_audit_api_request_invalid");
    expect(() => parsePublicAuditAdmissionRequestV1({ authorized: true, targetUrl: "https://example.com/", profile: "domain-v5" }))
      .toThrow("public_audit_api_request_invalid");
  });

  it("binds every accepted job to a canonical requested hostname", () => {
    expect(parsePublicAuditAdmissionV1({ hostname: "example.com", jobId: JOB_ID, state: "queued" }))
      .toEqual({ hostname: "example.com", jobId: JOB_ID, state: "queued" });
    expect(() => parsePublicAuditAdmissionV1({ hostname: "example.com", jobId: "bad", state: "queued" }))
      .toThrow("public_audit_api_admission_invalid");
    expect(() => parsePublicAuditAdmissionV1({ hostname: "example.com", jobId: JOB_ID, state: "queued", token: "secret" }))
      .toThrow("public_audit_api_admission_invalid");
  });

  it("requires report references and valid progress only in the appropriate job states", () => {
    expect(parsePublicAuditJobStatusV1({ hostname: "example.com", jobId: JOB_ID, state: "running", progress: PROGRESS, reportId: null }))
      .toMatchObject({ state: "running", reportId: null });
    expect(parsePublicAuditJobStatusV1({ hostname: "example.com", jobId: JOB_ID, state: "complete", progress: PROGRESS, reportId: REPORT_ID }))
      .toMatchObject({ state: "complete", reportId: REPORT_ID });
    expect(() => parsePublicAuditJobStatusV1({ hostname: "example.com", jobId: JOB_ID, state: "complete", progress: PROGRESS, reportId: null }))
      .toThrow("public_audit_api_status_invalid");
    expect(() => parsePublicAuditJobStatusV1({ hostname: "example.com", jobId: JOB_ID, state: "running", progress: { ...PROGRESS, secret: "raw" }, reportId: null }))
      .toThrow("public_audit_api_status_invalid");
    expect(parsePublicAuditJobStatusV1({ hostname: "example.com", jobId: JOB_ID, state: "failed", progress: PROGRESS, reportId: null }))
      .toMatchObject({ state: "failed", reportId: null });
    expect(() => parsePublicAuditJobStatusV1({ hostname: "example.com", jobId: JOB_ID, state: "failed", progress: PROGRESS, reportId: REPORT_ID }))
      .toThrow("public_audit_api_status_invalid");
  });

  it("returns at most twelve reports from only the requested domain in descending order", () => {
    const report = {
      reportId: REPORT_ID,
      completedAt: "2026-12-10T12:00:00.000Z",
      status: "incomplete",
      scoreValue: null,
    };
    expect(parsePublicAuditHistoryV1({ hostname: "example.com", reports: [report] }))
      .toEqual({ hostname: "example.com", reports: [report] });
    expect(() => parsePublicAuditHistoryV1({ hostname: "example.com", reports: [
      report,
      { ...report, reportId: "d38bca2f-5379-4c8f-843d-8f39d755a2ce", completedAt: "2026-12-11T12:00:00.000Z" },
    ] })).toThrow("public_audit_api_history_invalid");
    expect(() => parsePublicAuditHistoryV1({ hostname: "example.com", reports: Array.from({ length: 13 }, (_, index) => ({
      ...report,
      reportId: `d38bca2f-5379-4c8f-843d-8f39d755a2${index.toString(16).padStart(2, "0")}`,
    })) })).toThrow("public_audit_api_history_invalid");
    expect(() => parsePublicAuditHistoryV1({ hostname: "example.com", reports: [{ ...report, hostname: "other.example" }] }))
      .toThrow("public_audit_api_history_invalid");
    expect(() => parsePublicAuditHistoryV1({ hostname: "example.com", reports: [{ ...report, scoreValue: 101 }] }))
      .toThrow("public_audit_api_history_invalid");
    expect(() => parsePublicAuditHistoryV1({ hostname: "example.com", reports: [{ ...report, status: "failed" }] }))
      .toThrow("public_audit_api_history_invalid");
  });
});
