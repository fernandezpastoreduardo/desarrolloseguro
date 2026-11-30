export type PublicBetaCertification = {
  policyVersion: "beta-0.1";
  state: "pending" | "active" | "suspended";
  latestAssessmentStatus: "eligible" | "pending" | "blocked";
  score: number | null;
  lastCheckedAt: Date;
  certifiedReportId: string | null;
};

const INVALID_PUBLIC_REPORT_ROW = "invalid_public_report_row";

export function publicBetaCertificationColumns(reportAlias: "reports" | "ds_scan_runs"): string {
  return `
  (SELECT c.state FROM public.ds_beta_certifications AS c
   WHERE c.hostname = ${reportAlias}.hostname AND c.policy_version = 'beta-0.1') AS certification_state,
  (SELECT c.latest_assessment_status FROM public.ds_beta_certifications AS c
   WHERE c.hostname = ${reportAlias}.hostname AND c.policy_version = 'beta-0.1') AS certification_assessment_status,
  (SELECT c.latest_assessment FROM public.ds_beta_certifications AS c
   WHERE c.hostname = ${reportAlias}.hostname AND c.policy_version = 'beta-0.1') AS certification_assessment,
  (SELECT c.last_checked_at FROM public.ds_beta_certifications AS c
   WHERE c.hostname = ${reportAlias}.hostname AND c.policy_version = 'beta-0.1') AS certification_last_checked_at,
  (SELECT c.certified_report_id FROM public.ds_beta_certifications AS c
   WHERE c.hostname = ${reportAlias}.hostname AND c.policy_version = 'beta-0.1') AS certification_report_id`;
}

export function parsePublicBetaCertification(
  row: Record<string, unknown>,
): PublicBetaCertification | null {
  if (row.certification_state === null || row.certification_state === undefined) {
    return null;
  }
  if (
    !["pending", "active", "suspended"].includes(String(row.certification_state)) ||
    !["eligible", "pending", "blocked"].includes(String(row.certification_assessment_status)) ||
    !(row.certification_last_checked_at instanceof Date)
  ) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const assessment = row.certification_assessment;
  if (!isPlainRecord(assessment)) throw new Error(INVALID_PUBLIC_REPORT_ROW);
  const rawScore = assessment.score;
  if (rawScore !== null && typeof rawScore !== "number") {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  return {
    policyVersion: "beta-0.1",
    state: row.certification_state as PublicBetaCertification["state"],
    latestAssessmentStatus:
      row.certification_assessment_status as PublicBetaCertification["latestAssessmentStatus"],
    score: rawScore,
    lastCheckedAt: row.certification_last_checked_at,
    certifiedReportId:
      typeof row.certification_report_id === "string" ? row.certification_report_id : null,
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}
