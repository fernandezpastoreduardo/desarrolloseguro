import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

export const PUBLIC_AUDIT_DNS_NON_PUBLIC_RULE_V1 = "dns_no_public_address_v1" as const;
export const PUBLIC_AUDIT_DNS_NON_PUBLIC_FINDING_CODE_V1 = "dns_no_public_address" as const;

type DnsEvidence = Extract<PublicAuditRunV2["deterministicMeasurements"]["evidence"][number], { kind: "dns" }>;

/** True for a resolved answer set the Worker measured as having no globally routable address. */
export function isNonPublicDnsEvidenceV1(evidence: { kind: string }): evidence is DnsEvidence {
  const dns = evidence as Partial<DnsEvidence>;
  return dns.kind === "dns" && dns.phase === "before_consent" && dns.checkpoint === "initial" &&
    dns.status === "resolved" && dns.addressClass === "contains_non_public" && dns.authorization === "blocked";
}

/**
 * Creates one confirmed technical finding when the domain resolved, but to non-public addresses only. The Worker
 * publishes that class only for a complete answer set without any routable address, never for a mixed set and never
 * for a lookup failure, so the fact itself proves the finding.
 */
export function evaluatePublicAuditDnsNonPublicFindingV1(
  run: PublicAuditRunV2,
  findingId: string,
): PublicAuditFindingV1 | null {
  const evidenceRefs = run.deterministicMeasurements.evidence
    .filter(isNonPublicDnsEvidenceV1)
    .map(({ evidenceRef }) => evidenceRef);
  if (evidenceRefs.length === 0) return null;
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_DNS_NON_PUBLIC_FINDING_CODE_V1,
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
