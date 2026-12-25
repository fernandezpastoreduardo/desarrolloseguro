import { describe, expect, it } from "vitest";
import { diagnoseControlActionNotApplied } from "./public-audit-v2-browser-diagnostic.js";
import {
  PUBLIC_AUDIT_V2_AFTER_REJECT_DIAGNOSTIC_CODES,
  PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES,
  diagnoseAfterRejectNotApplied,
  diagnoseBrowserFailure,
  diagnoseBrowserObservationError,
  diagnoseNetworkBaselineMissing,
  diagnoseUnexpectedObservation,
  readPublicAuditV2BrowserDiagnostic,
} from "./public-audit-v2-browser-diagnostic.js";
import {
  PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES,
  PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES,
  type PublicAuditV2AfterReject,
} from "./public-audit-v2-browser-observation-types.js";
import {
  PublicAuditV2BrowserContractError,
  PublicAuditV2BrowserRunFailedError,
  PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES,
} from "./public-audit-v2-browser-run-contract.js";

describe("public audit V2 browser diagnostic (W6)", () => {
  it("keeps every family of codes in one closed list, with no duplicates that would break the union", () => {
    expect(new Set(PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES).size).toBeGreaterThan(0);
    for (const code of [...PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES, ...PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES]) {
      expect(PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES).toContain(code);
    }
  });

  it.each([
    ["coordinator_unavailable", "coordinator_unreachable"],
    ["coordinator_socket_untrusted", "coordinator_socket_untrusted"],
    ["request_aborted", "coordinator_request_aborted"],
    ["coordinator_response_too_large", "coordinator_response_too_large"],
  ] as const)("maps the transport message %s to %s", (message, code) => {
    expect(diagnoseBrowserObservationError(new Error(message))).toEqual({ codes: [code] });
  });

  it("maps an unknown error explicitly to observation_unexpected_error instead of a generic coordinator failure", () => {
    expect(diagnoseBrowserObservationError(new Error("socket exploded: /run/secret/path"))).toEqual({
      codes: ["observation_unexpected_error"],
    });
    expect(diagnoseBrowserObservationError("not an error")).toEqual({ codes: ["observation_unexpected_error"] });
  });

  it("keeps the codes of a coordinator failure line in order, without duplicates", () => {
    const error = new PublicAuditV2BrowserRunFailedError(["proxy_missing", "proxy_missing", "budget_unsupported"]);
    expect(diagnoseBrowserObservationError(error)).toEqual({ codes: ["proxy_missing", "budget_unsupported"] });
  });

  it("copies the safe response shape of a non-JSON output into the diagnostic", () => {
    const responseShape = { bytes: 3, lines: 1, nonJsonLines: 1, firstInvalidPosition: 0, firstInvalidCharCode: 91, empty: false };
    expect(diagnoseBrowserObservationError(new PublicAuditV2BrowserContractError("output", ["json_invalid"], responseShape)))
      .toEqual({ codes: ["coordinator_response_invalid", "json_invalid"], responseShape });
  });

  it("maps a progress-only answer to its closed transport code without a shape", () => {
    expect(diagnoseBrowserObservationError(new Error("coordinator_response_progress_only")))
      .toEqual({ codes: ["coordinator_response_progress_only"] });
  });

  it("leads an output contract error with coordinator_response_invalid and a input one with contract_violation", () => {
    expect(diagnoseBrowserObservationError(new PublicAuditV2BrowserContractError("output", ["json_invalid"])))
      .toEqual({ codes: ["coordinator_response_invalid", "json_invalid"] });
    expect(diagnoseBrowserObservationError(new PublicAuditV2BrowserContractError("input", ["input_too_large"])))
      .toEqual({ codes: ["contract_violation", "input_too_large"] });
  });

  it("maps each browser failure code to a diagnosis of that single code, and the fixed helpers to their codes", () => {
    for (const failureCode of PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES) {
      expect(diagnoseBrowserFailure(failureCode)).toEqual({ codes: [failureCode] });
    }
    expect(diagnoseNetworkBaselineMissing()).toEqual({ codes: ["network_baseline_missing"] });
    expect(diagnoseUnexpectedObservation()).toEqual({ codes: ["observation_unexpected_error"] });
  });

  it.each([
    ["the coordinator unreachable code", { codes: ["coordinator_unreachable"] }],
    ["several known codes", { codes: ["navigation_timeout", "cookies_limit_exceeded"] }],
  ])("accepts %s when it is a closed, unique, non-empty list", (_label, value) => {
    expect(readPublicAuditV2BrowserDiagnostic(value)).toEqual(value);
  });

  it.each([
    ["free text", { codes: ["Chromium crashed at /home/user"] }],
    ["an empty list", { codes: [] }],
    ["duplicate codes", { codes: ["navigation_timeout", "navigation_timeout"] }],
    ["an unknown extra key", { codes: ["navigation_timeout"], message: "x" }],
    ["a non-array codes value", { codes: "navigation_timeout" }],
    ["a string instead of an object", "navigation_timeout"],
    ["an array", ["navigation_timeout"]],
    ["null", null],
    ["a non-string code", { codes: [1] }],
    ["a code of another list in disguise", { codes: ["__proto__"] }],
  ])("rejects %s", (_label, value) => {
    expect(readPublicAuditV2BrowserDiagnostic(value)).toBeNull();
  });
});

describe("public audit V2 browser diagnostic of the afterReject step", () => {
  const applied: PublicAuditV2AfterReject = {
    status: "applied", observedAt: "2026-12-20T10:00:00.000Z", cookies: [], webStorage: [], thirdPartyRequests: [],
    pageLoad: "complete", pendingRequestCount: 0,
  };

  it.each([
    ["control_not_found", "after_reject_control_not_found"],
    ["control_ambiguous", "after_reject_control_ambiguous"],
    ["click_not_applied", "after_reject_click_not_applied"],
    ["click_uncertain", "after_reject_click_uncertain"],
    ["capture_failed", "after_reject_capture_failed"],
    ["reading_failed", "after_reject_reading_failed"],
  ] as const)("maps the non-applied status %s to its own closed code %s", (status, code) => {
    expect(diagnoseAfterRejectNotApplied({ status })).toEqual({ codes: [code] });
  });

  it("covers every non-applied status with exactly one code, and no code is left without a status", () => {
    const codes = PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES.map((status) => diagnoseAfterRejectNotApplied({ status })?.codes[0]);
    expect(codes).toEqual(
      PUBLIC_AUDIT_V2_AFTER_REJECT_DIAGNOSTIC_CODES.filter((code) => code !== "after_reject_not_attempted"),
    );
  });

  it("diagnoses a missing afterReject reading as not attempted instead of omitting it", () => {
    expect(diagnoseAfterRejectNotApplied(undefined)).toEqual({ codes: ["after_reject_not_attempted"] });
  });

  it("registra el motivo cerrado del clic no aplicado junto al estado (INCREJ)", () => {
    expect(diagnoseAfterRejectNotApplied({ status: "click_not_applied", causeCode: "consent_control_not_actionable" })).toEqual({
      codes: ["after_reject_click_not_applied", "control_action_control_not_actionable"],
    });
  });

  it("registra el motivo cerrado del clic incierto junto al estado (INCREJ)", () => {
    expect(diagnoseAfterRejectNotApplied({ status: "click_uncertain", causeCode: "consent_action_outcome_uncertain" })).toEqual({
      codes: ["after_reject_click_uncertain", "control_action_outcome_uncertain"],
    });
  });

  it("los motivos de acción son códigos del lector cerrado y se aceptan al releerlos (INCREJ)", () => {
    const diagnostic = diagnoseControlActionNotApplied("consent_control_stale");
    expect(diagnostic).toEqual({ codes: ["control_action_control_stale"] });
    expect(readPublicAuditV2BrowserDiagnostic(diagnostic)).toEqual(diagnostic);
  });

  it("un motivo fuera del vocabulario cerrado no se registra y el estado queda sin motivo (INCREJ)", () => {
    expect(diagnoseAfterRejectNotApplied({ status: "click_not_applied", causeCode: "https://example.net/x" as never })).toEqual({
      codes: ["after_reject_click_not_applied"],
    });
  });

  it("publishes no diagnosis when the reading was applied", () => {
    expect(diagnoseAfterRejectNotApplied(applied)).toBeUndefined();
  });

  it("falls back to the unexpected-observation code for a status outside the closed table", () => {
    const unknown = { status: "consent_text_leaked" } as unknown as PublicAuditV2AfterReject;
    expect(diagnoseAfterRejectNotApplied(unknown)).toEqual({ codes: ["observation_unexpected_error"] });
  });

  it("registers every after-reject code in the closed list accepted by the readers", () => {
    for (const code of PUBLIC_AUDIT_V2_AFTER_REJECT_DIAGNOSTIC_CODES) {
      expect(PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES).toContain(code);
      expect(readPublicAuditV2BrowserDiagnostic({ codes: [code] })).toEqual({ codes: [code] });
    }
  });
});
