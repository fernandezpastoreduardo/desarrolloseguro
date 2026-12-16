import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES,
  diagnoseBrowserFailure,
  diagnoseBrowserObservationError,
  diagnoseNetworkBaselineMissing,
  diagnoseUnexpectedObservation,
  readPublicAuditV2BrowserDiagnostic,
} from "./public-audit-v2-browser-diagnostic.js";
import { PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES } from "./public-audit-v2-browser-observation-types.js";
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
