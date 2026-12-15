import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

export const PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1 = "tls_certificate_failure_v1" as const;

export const PUBLIC_AUDIT_TLS_CERTIFICATE_FINDING_CODES_V1 = [
  "tls_certificate_expired",
  "tls_certificate_self_signed",
  "tls_certificate_hostname_mismatch",
  "tls_certificate_not_verifiable",
] as const;

export type PublicAuditTlsCertificateFindingCodeV1 = (typeof PUBLIC_AUDIT_TLS_CERTIFICATE_FINDING_CODES_V1)[number];

type TlsEvidence = Extract<PublicAuditRunV2["deterministicMeasurements"]["evidence"][number], { kind: "tls" }>;

/** Maps one measured TLS fact to the finding code it proves; a fully valid or unknown fact proves nothing. */
export function classifyTlsCertificateFactV1(
  fact: Pick<TlsEvidence, "certificate" | "hostnameMatch">,
): PublicAuditTlsCertificateFindingCodeV1 | null {
  if (fact.certificate === "expired") return "tls_certificate_expired";
  if (fact.certificate === "self_signed") return "tls_certificate_self_signed";
  if (fact.hostnameMatch === "mismatch") return "tls_certificate_hostname_mismatch";
  if (fact.certificate === "invalid") return "tls_certificate_not_verifiable";
  return null;
}

/**
 * Creates one confirmed technical finding from the direct TLS facts measured before any consent choice. It never
 * infers a cause: only a diagnosed fact produces a finding. A technical finding carries no legal basis.
 */
export function evaluatePublicAuditTlsCertificateFindingV1(
  run: PublicAuditRunV2,
  findingId: string,
): PublicAuditFindingV1 | null {
  const facts = run.deterministicMeasurements.evidence
    .filter((evidence): evidence is TlsEvidence => evidence.kind === "tls" && evidence.phase === "before_consent" &&
      evidence.checkpoint === "initial")
    .map((evidence) => ({ evidence, code: classifyTlsCertificateFactV1(evidence) }))
    .filter((row): row is { evidence: TlsEvidence; code: PublicAuditTlsCertificateFindingCodeV1 } => row.code !== null);
  const first = facts[0];
  if (!first) return null;
  const evidenceRefs = facts.filter(({ code }) => code === first.code).map(({ evidence }) => evidence.evidenceRef);
  return {
    findingId,
    findingCode: first.code,
    classification: "technical",
    phase: "before_consent",
    status: "accredited",
    severity: "grave",
    certainty: "confirmed",
    evidenceRefs: [...new Set(evidenceRefs)],
    sourceRefs: [],
    legalBasisRefs: [],
  };
}
