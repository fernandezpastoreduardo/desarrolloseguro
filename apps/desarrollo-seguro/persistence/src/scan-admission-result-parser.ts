import type { EnsureScanResult } from "./scan-admission-contract.js";

export function parseScanAdmission(admission: {
  outcome: string;
  entity_id: string | null;
} | undefined): EnsureScanResult {
  if (!admission) throw new Error("scan_admission_result_missing");
  if (admission.outcome === "cached" && admission.entity_id) {
    return { kind: "cached", reportId: admission.entity_id };
  }
  if (
    (admission.outcome === "queued" || admission.outcome === "running") &&
    admission.entity_id
  ) {
    return { kind: admission.outcome, jobId: admission.entity_id };
  }
  if (
    admission.outcome === "rate_limited" ||
    admission.outcome === "capacity_reached" ||
    admission.outcome === "unavailable"
  ) {
    return { kind: admission.outcome };
  }
  throw new Error("invalid_scan_admission_result");
}
