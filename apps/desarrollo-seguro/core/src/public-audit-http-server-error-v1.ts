import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

export const PUBLIC_AUDIT_HTTP_SERVER_ERROR_RULE_V1 = "http_server_error_v1" as const;
export const PUBLIC_AUDIT_HTTP_SERVER_ERROR_FINDING_CODE_V1 = "http_server_error" as const;

type HttpEvidence = Extract<PublicAuditRunV2["deterministicMeasurements"]["evidence"][number], { kind: "http" }>;

/** True for the homepage document answered directly, before any consent choice, with a 5xx status. */
export function isHomepageServerErrorEvidenceV1(evidence: { kind: string }): evidence is HttpEvidence {
  const http = evidence as Partial<HttpEvidence>;
  return http.kind === "http" && http.phase === "before_consent" && http.checkpoint === "initial" &&
    http.resourceType === "document" && http.transition === "initial" &&
    typeof http.statusCode === "number" && http.statusCode >= 500 && http.statusCode <= 599 &&
    http.responseOutcome === "completed";
}

/**
 * Creates one confirmed technical finding from a direct 5xx answer of the homepage. The Worker only publishes a 5xx
 * status when an independent second request confirmed it, so the fact itself carries the confirmation.
 */
export function evaluatePublicAuditHttpServerErrorFindingV1(
  run: PublicAuditRunV2,
  findingId: string,
): PublicAuditFindingV1 | null {
  const evidenceRefs = run.deterministicMeasurements.evidence
    .filter(isHomepageServerErrorEvidenceV1)
    .map(({ evidenceRef }) => evidenceRef);
  if (evidenceRefs.length === 0) return null;
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_HTTP_SERVER_ERROR_FINDING_CODE_V1,
    classification: "technical",
    phase: "before_consent",
    status: "accredited",
    severity: "moderate",
    certainty: "confirmed",
    evidenceRefs: [...new Set(evidenceRefs)],
    sourceRefs: [],
    legalBasisRefs: [],
  };
}
