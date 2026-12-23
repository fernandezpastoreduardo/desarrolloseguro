import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

export const PUBLIC_AUDIT_COOKIE_FLAG_RULE_V1 = "cookie_flag_absent_v1" as const;

type CookieEvidence = Extract<PublicAuditRunV2["deterministicMeasurements"]["evidence"][number], { kind: "cookie" }>;

/**
 * Hallazgos técnicos de flags ausentes en cookies propias (corte 3c-A, spec
 * `public-audit-v2-cookie-flags-findings.md`). Solo `Secure` en este corte; `HttpOnly` y `SameSite` quedan pendientes
 * de la política de cookies.
 */
const COOKIE_FLAG_FINDINGS = [
  { code: "cookie_secure_flag_absent", severity: "low", isAbsent: (evidence: CookieEvidence) => !evidence.secure },
] as const;

export const PUBLIC_AUDIT_COOKIE_FLAG_FINDING_CODES_V1 = COOKIE_FLAG_FINDINGS.map(({ code }) => code);
export type PublicAuditCookieFlagFindingCodeV1 = (typeof COOKIE_FLAG_FINDINGS)[number]["code"];

/**
 * Creates the confirmed technical finding for one flag absent from first-party cookies measured before any choice.
 * Without such a measurement nothing is inferred and no finding exists.
 */
export function evaluatePublicAuditCookieFlagFindingV1(
  run: PublicAuditRunV2,
  code: string,
  findingId: string,
): PublicAuditFindingV1 | null {
  const definition = COOKIE_FLAG_FINDINGS.find((candidate) => candidate.code === code);
  if (!definition) return null;
  const evidenceRefs = run.deterministicMeasurements.evidence
    .filter((evidence): evidence is CookieEvidence => evidence.kind === "cookie" &&
      evidence.phase === "before_consent" && evidence.checkpoint === "initial" && evidence.firstParty &&
      definition.isAbsent(evidence))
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

/** Every cookie-flag finding the run proves, in the fixed catalogue order. */
export function evaluatePublicAuditCookieFlagFindingsV1(
  run: PublicAuditRunV2,
  createId: () => string,
): PublicAuditFindingV1[] {
  return PUBLIC_AUDIT_COOKIE_FLAG_FINDING_CODES_V1
    .map((code) => evaluatePublicAuditCookieFlagFindingV1(run, code, createId()))
    .filter((finding): finding is PublicAuditFindingV1 => finding !== null);
}

/**
 * Nombres de las cookies afectadas, cada uno una sola vez y ordenados. Una misma cookie aparece en una fila por rama
 * medida (rechazar y retirar), así que el recuento y la lista se hacen por nombre. Las referencias internas del
 * hallazgo no cambian: sigue conservando una por fila medida.
 */
export function listPublicAuditCookieFlagCookieNamesV1(
  rows: readonly { evidenceRef: string; name: string }[],
  evidenceRefs: readonly string[],
): string[] {
  const wanted = new Set(evidenceRefs);
  return [...new Set(rows.filter(({ evidenceRef }) => wanted.has(evidenceRef)).map(({ name }) => name))].sort();
}
