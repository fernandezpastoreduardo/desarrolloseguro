import {
  parseScanFailureDiagnostic,
  type ScanFailureDiagnostic,
} from "@desarrolloseguro/core";

/** Parses the trigger's deliberately small, non-content detail payload. */
export function getScanEvidenceRejectionDiagnostic(
  error: unknown,
): ScanFailureDiagnostic | null {
  if (!isRecord(error) || typeof error.detail !== "string") return null;

  let detail: unknown;
  try {
    detail = JSON.parse(error.detail) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(detail) || detail.diagnosticKind !== "probe_error_rejected") return null;

  return parseScanFailureDiagnostic({
    stage: "result_assembly",
    code: "scan_evidence_invalid",
    checkFailure: {
      controlId: detail.controlId,
      status: detail.status,
      probeErrorCode: detail.probeErrorCode,
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
