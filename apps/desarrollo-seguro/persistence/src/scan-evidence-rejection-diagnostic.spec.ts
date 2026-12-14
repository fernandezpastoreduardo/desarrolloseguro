import { describe, expect, it } from "vitest";
import { getScanEvidenceRejectionDiagnostic } from "./scan-evidence-rejection-diagnostic.js";

describe("getScanEvidenceRejectionDiagnostic", () => {
  it("maps only the database allowlist detail into a safe public failure shape", () => {
    expect(getScanEvidenceRejectionDiagnostic({
      detail: JSON.stringify({
        diagnosticKind: "probe_error_rejected",
        controlId: "DS-QUAL-02",
        status: "fail",
        probeErrorCode: "response_size_limit_exceeded",
        responseBody: "must not survive",
      }),
    })).toEqual({
      stage: "result_assembly",
      code: "scan_evidence_invalid",
      checkFailure: {
        controlId: "DS-QUAL-02",
        status: "fail",
        probeErrorCode: "response_size_limit_exceeded",
      },
    });
  });

  it.each([
    null,
    {},
    { detail: "not-json" },
    { detail: JSON.stringify({ diagnosticKind: "other" }) },
    { detail: JSON.stringify({ diagnosticKind: "probe_error_rejected", controlId: "secret/path", status: "fail", probeErrorCode: "response_size_limit_exceeded" }) },
  ])("rejects malformed or out-of-allowlist detail %#", (error) => {
    expect(getScanEvidenceRejectionDiagnostic(error)).toBeNull();
  });
});
