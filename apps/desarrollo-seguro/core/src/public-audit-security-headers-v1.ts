import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

export const PUBLIC_AUDIT_SECURITY_HEADER_RULE_V1 = "security_header_absent_v1" as const;

type HeadersEvidence = Extract<PublicAuditRunV2["deterministicMeasurements"]["evidence"][number], { kind: "headers" }>;
type HeaderFlag = "hsts" | "csp" | "nosniff" | "frameProtection" | "referrerPolicy";

const HEADER_FINDINGS = [
  { flag: "hsts", code: "security_header_hsts_absent", severity: "moderate" },
  { flag: "csp", code: "security_header_csp_absent", severity: "moderate" },
  { flag: "nosniff", code: "security_header_nosniff_absent", severity: "low" },
  { flag: "frameProtection", code: "security_header_frame_protection_absent", severity: "low" },
  { flag: "referrerPolicy", code: "security_header_referrer_policy_absent", severity: "low" },
] as const satisfies ReadonlyArray<{ flag: HeaderFlag; code: string; severity: "moderate" | "low" }>;

export const PUBLIC_AUDIT_SECURITY_HEADER_FINDING_CODES_V1 = HEADER_FINDINGS.map(({ code }) => code);
export type PublicAuditSecurityHeaderFindingCodeV1 = (typeof HEADER_FINDINGS)[number]["code"];

/**
 * Creates the confirmed technical finding for one absent security header, from the direct header facts measured
 * before any consent choice. Without such a measurement nothing is inferred and no finding exists.
 */
export function evaluatePublicAuditSecurityHeaderFindingV1(
  run: PublicAuditRunV2,
  code: string,
  findingId: string,
): PublicAuditFindingV1 | null {
  const definition = HEADER_FINDINGS.find((candidate) => candidate.code === code);
  if (!definition) return null;
  const evidenceRefs = run.deterministicMeasurements.evidence
    .filter((evidence): evidence is HeadersEvidence => evidence.kind === "headers" &&
      evidence.phase === "before_consent" && evidence.checkpoint === "initial" && evidence[definition.flag] === false)
    .map(({ evidenceRef }) => evidenceRef);
  if (evidenceRefs.length === 0) return null;
  return {
    findingId,
    findingCode: definition.code,
    classification: "technical",
    phase: "before_consent",
    status: "accredited",
    severity: definition.severity,
    certainty: "confirmed",
    evidenceRefs: [...new Set(evidenceRefs)],
    sourceRefs: [],
    legalBasisRefs: [],
  };
}

/** Every absent-header finding the run proves, in the fixed catalogue order. */
export function evaluatePublicAuditSecurityHeaderFindingsV1(
  run: PublicAuditRunV2,
  createId: () => string,
): PublicAuditFindingV1[] {
  return PUBLIC_AUDIT_SECURITY_HEADER_FINDING_CODES_V1
    .map((code) => evaluatePublicAuditSecurityHeaderFindingV1(run, code, createId()))
    .filter((finding): finding is PublicAuditFindingV1 => finding !== null);
}
