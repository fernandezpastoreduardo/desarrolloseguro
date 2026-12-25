import { describe, expect, it } from "vitest";
import { parsePublicAuditDiagnosticsV1 } from "./public-audit-diagnostics-v1.js";

describe("public audit diagnostics v1", () => {
  it("parses multiple concrete stage, coverage, essential, and limitation records", () => {
    expect(parsePublicAuditDiagnosticsV1({
      policyVersion: "public-audit-diagnostics-v1",
      diagnostics: [
        { stage: "target_resolution", code: "dns_resolution_failed", effect: "stage_failed" },
        { stage: "capture", code: "response_size_limit_exceeded", effect: "coverage_gap", controlId: "NET-REQUESTS" },
        { stage: "consent", code: "consent_control_unavailable", effect: "essential_observation_failed", controlId: "CONSENT-WITHDRAW" },
      ],
      limitations: [
        { code: "cross_origin_frame_unavailable", scope: "phase", phase: "accepted" },
        { code: "no_real_submission", scope: "run" },
      ],
    })).toEqual({
      policyVersion: "public-audit-diagnostics-v1",
      diagnostics: [
        { stage: "target_resolution", code: "dns_resolution_failed", effect: "stage_failed" },
        { stage: "capture", code: "response_size_limit_exceeded", effect: "coverage_gap", controlId: "NET-REQUESTS" },
        { stage: "consent", code: "consent_control_unavailable", effect: "essential_observation_failed", controlId: "CONSENT-WITHDRAW" },
      ],
      limitations: [
        { code: "cross_origin_frame_unavailable", scope: "phase", phase: "accepted" },
        { code: "no_real_submission", scope: "run" },
      ],
    });
  });

  it("parses an omitted assisted analysis as a skipped stage without a control id", () => {
    expect(parsePublicAuditDiagnosticsV1({
      policyVersion: "public-audit-diagnostics-v1",
      diagnostics: [{ stage: "luna_analysis", code: "assisted_analysis_not_available", effect: "stage_skipped" }],
      limitations: [],
    })).toEqual({
      policyVersion: "public-audit-diagnostics-v1",
      diagnostics: [{ stage: "luna_analysis", code: "assisted_analysis_not_available", effect: "stage_skipped" }],
      limitations: [],
    });
  });

  it("rejects the skipped cause on other stages, with a control id, or with a failure effect", () => {
    const skipped = { stage: "luna_analysis", code: "assisted_analysis_not_available", effect: "stage_skipped" };
    const wrap = (diagnostic: Record<string, unknown>) => ({ policyVersion: "public-audit-diagnostics-v1", diagnostics: [diagnostic], limitations: [] });
    expect(() => parsePublicAuditDiagnosticsV1(wrap({ ...skipped, stage: "capture" })))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1(wrap({ ...skipped, controlId: "DS-X-01" })))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1(wrap({ ...skipped, effect: "stage_failed" })))
      .toThrow("public_audit_diagnostics_invalid");
  });

  it("rejects malformed, unallowlisted, duplicated, oversized, and sensitive data", () => {
    const base = {
      policyVersion: "public-audit-diagnostics-v1",
      diagnostics: [{ stage: "capture", code: "response_size_limit_exceeded", effect: "coverage_gap", controlId: "NET-REQUESTS" }],
      limitations: [{ code: "no_real_submission", scope: "run" }],
    };
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, diagnostics: [{ ...base.diagnostics[0], message: "secret" }] }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, diagnostics: [{ ...base.diagnostics[0], code: "arbitrary_error" }] }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, diagnostics: [{ ...base.diagnostics[0], stage: "consent", code: "dns_resolution_failed" }] }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, diagnostics: [{ stage: "capture", code: "response_size_limit_exceeded", effect: "coverage_gap" }] }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, diagnostics: [base.diagnostics[0], base.diagnostics[0]] }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, limitations: [{ code: "cross_origin_frame_unavailable", scope: "phase" }] }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, limitations: [{ code: "no_real_submission", scope: "run", phase: "accepted" }] }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, limitations: [{ code: "no_real_submission", scope: "phase", phase: "accepted" }] }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, diagnostics: Array(101).fill(base.diagnostics[0]) }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, extra: true }))
      .toThrow("public_audit_diagnostics_invalid");
  });
});
