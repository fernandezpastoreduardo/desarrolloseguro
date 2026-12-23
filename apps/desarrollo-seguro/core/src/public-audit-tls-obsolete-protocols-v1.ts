import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

export const PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_RULE_V1 = "tls_obsolete_protocols_v1" as const;
export const PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1 = "tls_obsolete_protocols_accepted" as const;

/** Campos de versión obsoleta de la evidencia TLS. Solo existen cuando la sonda de versiones se ejecutó. */
export const PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOL_FIELDS_V1 = ["tls10Accepted", "tls11Accepted"] as const;

/** Versiones publicables del hallazgo, en orden fijo. Cierra el contrato: no admite texto libre. */
export const PUBLIC_AUDIT_OBSOLETE_TLS_VERSIONS_V1 = ["TLS 1.0", "TLS 1.1"] as const;
export type PublicAuditObsoleteTlsVersionV1 = (typeof PUBLIC_AUDIT_OBSOLETE_TLS_VERSIONS_V1)[number];

const VERSION_FIELD_V1: Record<PublicAuditObsoleteTlsVersionV1, (typeof PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOL_FIELDS_V1)[number]> = {
  "TLS 1.0": "tls10Accepted",
  "TLS 1.1": "tls11Accepted",
};

type TlsEvidence = Extract<PublicAuditRunV2["deterministicMeasurements"]["evidence"][number], { kind: "tls" }>;

/**
 * Lista de campos de versión obsoleta presentes en un objeto. Un valor que no sea booleano devuelve null: el
 * dato no es válido y el llamador debe rechazarlo.
 */
export function presentObsoleteProtocolFieldsV1(input: Record<string, unknown>): readonly string[] | null {
  const present: string[] = [];
  for (const field of PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOL_FIELDS_V1) {
    if (!Object.hasOwn(input, field)) continue;
    if (typeof input[field] !== "boolean") return null;
    present.push(field);
  }
  return present;
}

/** Devuelve las versiones obsoletas medidas que el dominio acepta (TLS 1.0 y/o 1.1). Sin medida, lista vacía. */
export function acceptedObsoleteTlsVersionsV1(
  evidence: Pick<TlsEvidence, "tls10Accepted" | "tls11Accepted">,
): readonly ("TLSv1" | "TLSv1.1")[] {
  const accepted: ("TLSv1" | "TLSv1.1")[] = [];
  if (evidence.tls10Accepted === true) accepted.push("TLSv1");
  if (evidence.tls11Accepted === true) accepted.push("TLSv1.1");
  return accepted;
}

/**
 * Creates one confirmed technical finding when a measured TLS handshake completed with TLS 1.0 or 1.1, before any
 * consent choice. A version that was not measured proves nothing: it never produces a finding.
 */
export function evaluatePublicAuditTlsObsoleteProtocolsFindingV1(
  run: PublicAuditRunV2,
  findingId: string,
): PublicAuditFindingV1 | null {
  const accepting = run.deterministicMeasurements.evidence
    .filter((evidence): evidence is TlsEvidence => evidence.kind === "tls" && evidence.phase === "before_consent" &&
      evidence.checkpoint === "initial" && acceptedObsoleteTlsVersionsV1(evidence).length > 0);
  if (accepting.length === 0) return null;
  const acceptedVersions = PUBLIC_AUDIT_OBSOLETE_TLS_VERSIONS_V1.filter((version) =>
    accepting.some((evidence) => evidence[VERSION_FIELD_V1[version]] === true));
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1,
    classification: "technical",
    phase: "before_consent",
    status: "accredited",
    severity: "moderate",
    certainty: "confirmed",
    evidenceRefs: [...new Set(accepting.map(({ evidenceRef }) => evidenceRef))],
    acceptedVersions,
    sourceRefs: [],
    legalBasisRefs: [],
  };
}
