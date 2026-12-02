import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScanFailureDiagnostics } from "./scan-failure-diagnostics.js";

afterEach(cleanup);

describe("ScanFailureDiagnostics", () => {
  it("shows allowlisted persistence and probe details in the failed analysis", () => {
    render(<ScanFailureDiagnostics diagnostic={{
      stage: "result_assembly",
      code: "scan_evidence_invalid",
      checkFailure: {
        controlId: "DS-QUAL-02",
        status: "fail",
        probeErrorCode: "response_size_limit_exceeded",
      },
    }} />);

    expect(screen.getByRole("region", { name: "Diagnóstico técnico del análisis" })).toBeVisible();
    expect(screen.getByText("result_assembly")).toBeVisible();
    expect(screen.getByText("scan_evidence_invalid")).toBeVisible();
    expect(screen.getByText("DS-QUAL-02")).toBeVisible();
    expect(screen.getByText("response_size_limit_exceeded — Respuesta mayor al límite permitido")).toBeVisible();
  });

  it("does not render a diagnostic when the analysis succeeded or no safe detail exists", () => {
    const { rerender } = render(<ScanFailureDiagnostics diagnostic={null} />);
    expect(screen.queryByRole("region", { name: "Diagnóstico técnico del análisis" })).toBeNull();

    rerender(<ScanFailureDiagnostics diagnostic={{ stage: "result_assembly", code: "executor_application_failed" }} />);
    expect(screen.getByText("executor_application_failed")).toBeVisible();
    expect(screen.queryByText("DS-QUAL-02")).toBeNull();
  });
});
