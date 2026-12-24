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

/** Códigos con tope técnico aprobado en la matriz (dictamen 24 §1.3). Los demás códigos de certificado no tienen tope. */
export const PUBLIC_AUDIT_TLS_CAP_APPROVED_CODES_V1 = ["tls_certificate_expired"] as const;

/**
 * Condiciones del tope técnico de dictamen 24 §1.3. `not_auxiliary_validation_only` se cumple por construcción: los cuatro
 * códigos son validaciones primarias que usan los navegadores. Las otras tres no pueden comprobarse con los hechos que
 * la sonda produce hoy (ver `PUBLIC_AUDIT_TLS_CAP_NOT_OBSERVABLE_TODAY_V1`).
 */
export const PUBLIC_AUDIT_TLS_CAP_CONDITIONS_V1 = [
  "approved_in_matrix",
  "reproduced_on_examined_host",
  "https_not_authenticable",
  "other_host_not_correct",
  "not_secondary_path_only",
  "navigation_certificate_not_valid",
  "not_auxiliary_validation_only",
] as const;

export type PublicAuditTlsCapConditionV1 = (typeof PUBLIC_AUDIT_TLS_CAP_CONDITIONS_V1)[number];

export type PublicAuditTlsCapDecisionV1 = {
  readonly applies: boolean;
  /** Condiciones que no constan. Vacío solo si el tope aplica. */
  readonly unmetConditions: readonly PublicAuditTlsCapConditionV1[];
};

/** Condiciones que los hechos actuales no permiten acreditar: mientras existan, el tope no se aplica. */
export const PUBLIC_AUDIT_TLS_CAP_NOT_OBSERVABLE_TODAY_V1: readonly PublicAuditTlsCapConditionV1[] = [
  "other_host_not_correct",
  "not_secondary_path_only",
  "navigation_certificate_not_valid",
];

/**
 * Decide si un hallazgo de certificado TLS activa el tope de 50 (dictamen 24 §1.3). Aplica solo si constan todas las
 * condiciones. Con los hechos actuales no constan tres de ellas, así que el tope no se aplica: el hallazgo se publica
 * igualmente y las condiciones pendientes quedan listadas para la tarea que produzca esos hechos.
 */
export function evaluatePublicAuditTlsTechnicalCapV1(
  run: PublicAuditRunV2,
  finding: Pick<PublicAuditFindingV1, "findingCode" | "evidenceRefs">,
): PublicAuditTlsCapDecisionV1 {
  const unmet = new Set<PublicAuditTlsCapConditionV1>(PUBLIC_AUDIT_TLS_CAP_NOT_OBSERVABLE_TODAY_V1);
  if (!(PUBLIC_AUDIT_TLS_CAP_APPROVED_CODES_V1 as readonly string[]).includes(finding.findingCode)) {
    unmet.add("approved_in_matrix");
  }
  const facts = run.deterministicMeasurements.evidence.filter((evidence): evidence is TlsEvidence =>
    evidence.kind === "tls" && finding.evidenceRefs.includes(evidence.evidenceRef) &&
    evidence.phase === "before_consent" && evidence.checkpoint === "initial");
  if (new Set(facts.map((evidence) => evidence.branch)).size < 2) unmet.add("reproduced_on_examined_host");
  if (facts.length === 0 || !facts.every((evidence) => classifyTlsCertificateFactV1(evidence) === finding.findingCode)) {
    unmet.add("https_not_authenticable");
  }
  const unmetConditions = [...unmet];
  return { applies: unmetConditions.length === 0, unmetConditions };
}
