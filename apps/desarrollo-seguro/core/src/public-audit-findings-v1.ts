import {
  PUBLIC_AUDIT_CERTAINTIES_V1,
  PUBLIC_AUDIT_PHASES_V1,
  PUBLIC_AUDIT_SEVERITIES_V1,
  type PublicAuditPhaseV1,
} from "./public-audit-contract-v1.js";
import {
  PUBLIC_AUDIT_OBSOLETE_TLS_VERSIONS_V1,
  PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1,
  type PublicAuditObsoleteTlsVersionV1,
} from "./public-audit-tls-obsolete-protocols-v1.js";

export const PUBLIC_AUDIT_FINDINGS_VERSION = "public-audit-findings-v1" as const;

const MAX_FINDINGS = 2_000;
const MAX_REFERENCES = 64;
const FINDING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const FINDING_CODE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+){0,15}$/u;
const REFERENCE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

export type PublicAuditFindingV1 = {
  findingId: string;
  findingCode: string;
  classification: "technical" | "privacy" | "legal";
  phase: PublicAuditPhaseV1;
  status: "candidate" | "accredited";
  severity: Exclude<(typeof PUBLIC_AUDIT_SEVERITIES_V1)[number], "none">;
  certainty: (typeof PUBLIC_AUDIT_CERTAINTIES_V1)[number];
  evidenceRefs: string[];
  sourceRefs: string[];
  legalBasisRefs: string[];
  /** Solo en el hallazgo de TLS obsoleto: versiones acreditadas, en orden fijo. */
  acceptedVersions?: PublicAuditObsoleteTlsVersionV1[];
};

export type PublicAuditFindingContextV1 = {
  evidenceRefs: readonly string[];
  sourceRefs: readonly string[];
};

/** Parse findings independently while requiring their refs to exist in this run. */
export function parsePublicAuditFindingsV1(
  input: unknown,
  context: PublicAuditFindingContextV1,
): PublicAuditFindingV1[] {
  try {
    if (!Array.isArray(input) || input.length > MAX_FINDINGS ||
        !isRecord(context) || !Array.isArray(context.evidenceRefs) || !Array.isArray(context.sourceRefs)) invalid();
    const evidenceRefs = new Set(context.evidenceRefs);
    const sourceRefs = new Set(context.sourceRefs);
    const findingIds = new Set<string>();
    const findings = input.map((item) => parseFinding(item, evidenceRefs, sourceRefs, findingIds));
    return findings;
  } catch {
    throw new Error("public_audit_findings_invalid");
  }
}

function parseFinding(
  input: unknown,
  availableEvidence: ReadonlySet<unknown>,
  availableSources: ReadonlySet<unknown>,
  findingIds: Set<string>,
): PublicAuditFindingV1 {
  if (!isRecord(input) || !hasExactKeys(input, [
    "findingId", "findingCode", "classification", "phase", "status", "severity",
    "certainty", "evidenceRefs", "sourceRefs", "legalBasisRefs",
  ], input.findingCode === PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1 ? ["acceptedVersions"] : [])) invalid();
  if (typeof input.findingId !== "string" || !FINDING_ID.test(input.findingId) || findingIds.has(input.findingId) ||
      typeof input.findingCode !== "string" || !FINDING_CODE.test(input.findingCode) ||
      !isOneOf(["technical", "privacy", "legal"] as const, input.classification) ||
      !isOneOf(PUBLIC_AUDIT_PHASES_V1, input.phase) ||
      !isOneOf(["candidate", "accredited"] as const, input.status) ||
      !isOneOf(PUBLIC_AUDIT_SEVERITIES_V1.filter((severity) => severity !== "none"), input.severity) ||
      !isOneOf(PUBLIC_AUDIT_CERTAINTIES_V1, input.certainty)) invalid();

  const evidenceRefs = parseReferences(input.evidenceRefs, availableEvidence, true);
  const sourceRefs = parseReferences(input.sourceRefs, availableSources, false);
  const legalBasisRefs = parseReferences(input.legalBasisRefs, availableSources, false);
  const findingId = input.findingId;
  if (input.status === "accredited" && (input.certainty !== "confirmed" || evidenceRefs.length === 0) ||
      input.status === "candidate" && input.certainty === "confirmed" ||
      input.classification === "legal" && input.status === "accredited" &&
        (input.severity !== "grave" && input.severity !== "critical" || legalBasisRefs.length === 0) ||
      input.classification !== "legal" && legalBasisRefs.length !== 0 ||
      legalBasisRefs.some((reference) => !sourceRefs.includes(reference))) invalid();

  const acceptedVersions = parseAcceptedVersions(input, input.status);
  findingIds.add(findingId);
  return {
    findingId,
    findingCode: input.findingCode,
    classification: input.classification,
    phase: input.phase,
    status: input.status,
    severity: input.severity,
    certainty: input.certainty,
    evidenceRefs,
    sourceRefs,
    legalBasisRefs,
    ...(acceptedVersions ? { acceptedVersions } : {}),
  };
}

/**
 * The obsolete TLS finding must list its accredited versions in the closed, fixed order; any other finding must not
 * carry the list. A candidate TLS finding may omit it because it is not yet accredited.
 */
function parseAcceptedVersions(input: Record<string, unknown>, status: unknown): PublicAuditObsoleteTlsVersionV1[] | null {
  const isTls = input.findingCode === PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1;
  if (!Object.hasOwn(input, "acceptedVersions")) {
    if (isTls && status === "accredited") invalid();
    return null;
  }
  const value = input.acceptedVersions;
  if (!Array.isArray(value) || value.length === 0 || value.length > PUBLIC_AUDIT_OBSOLETE_TLS_VERSIONS_V1.length) invalid();
  let previous = -1;
  for (const version of value) {
    const index = PUBLIC_AUDIT_OBSOLETE_TLS_VERSIONS_V1.indexOf(version as PublicAuditObsoleteTlsVersionV1);
    if (index <= previous) invalid();
    previous = index;
  }
  return value as PublicAuditObsoleteTlsVersionV1[];
}

function parseReferences(input: unknown, available: ReadonlySet<unknown>, required: boolean): string[] {
  if (!Array.isArray(input) || input.length > MAX_REFERENCES || required && input.length === 0) invalid();
  const references = input.map((reference) => {
    if (typeof reference !== "string" || !REFERENCE_ID.test(reference) || !available.has(reference)) invalid();
    return reference;
  });
  if (new Set(references).size !== references.length) invalid();
  return references;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(record: Record<string, unknown>, required: string[], optional: string[] = []): boolean {
  const keys = Object.keys(record);
  return keys.every((key) => required.includes(key) || optional.includes(key)) &&
    required.every((key) => Object.hasOwn(record, key));
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_finding");
}
