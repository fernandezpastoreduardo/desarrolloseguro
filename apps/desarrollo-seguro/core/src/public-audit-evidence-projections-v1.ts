export const PUBLIC_AUDIT_EVIDENCE_PROJECTIONS_VERSION = "public-audit-evidence-projections-v1" as const;

const MAX_PROJECTIONS = 10_000;
const ORIGINAL_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export type PublicAuditEvidenceProjectionKindV1 = "original" | "sanitized" | "public_report";
export type PublicAuditEvidenceReaderV1 = "authorized_staff" | "luna" | "public";

export type PublicAuditEvidenceProjectionV1 =
  | {
    policyVersion: typeof PUBLIC_AUDIT_EVIDENCE_PROJECTIONS_VERSION;
    evidenceRef: string;
    projection: "original";
    capturedAt: string;
    expiresAt: string;
  }
  | {
    policyVersion: typeof PUBLIC_AUDIT_EVIDENCE_PROJECTIONS_VERSION;
    evidenceRef: string;
    projection: "sanitized" | "public_report";
  };

/** Derive readers from the projection kind so input data cannot widen access. */
export function canReadPublicAuditEvidenceV1(
  projection: PublicAuditEvidenceProjectionKindV1,
  reader: PublicAuditEvidenceReaderV1,
): boolean {
  switch (projection) {
    case "original":
      return reader === "authorized_staff";
    case "sanitized":
      return reader === "authorized_staff" || reader === "luna";
    case "public_report":
      return reader === "authorized_staff" || reader === "public";
    default:
      return false;
  }
}

/** Validate opaque refs and original-artifact retention without accepting bytes or paths. */
export function parsePublicAuditEvidenceProjectionsV1(input: unknown): PublicAuditEvidenceProjectionV1[] {
  try {
    if (!Array.isArray(input) || input.length > MAX_PROJECTIONS) invalid();
    const refs = new Set<string>();
    return input.map((item) => parseProjection(item, refs));
  } catch {
    throw new Error("public_audit_evidence_projections_invalid");
  }
}

function parseProjection(input: unknown, refs: Set<string>): PublicAuditEvidenceProjectionV1 {
  if (!isRecord(input) || input.policyVersion !== PUBLIC_AUDIT_EVIDENCE_PROJECTIONS_VERSION ||
      typeof input.evidenceRef !== "string" || !UUID.test(input.evidenceRef) || refs.has(input.evidenceRef)) invalid();

  if (input.projection === "original") {
    if (!hasExactKeys(input, ["policyVersion", "evidenceRef", "projection", "capturedAt", "expiresAt"]) ||
        typeof input.capturedAt !== "string" || !isCanonicalUtc(input.capturedAt) ||
        typeof input.expiresAt !== "string" || !isCanonicalUtc(input.expiresAt) ||
        Date.parse(input.expiresAt) !== Date.parse(input.capturedAt) + ORIGINAL_RETENTION_MS) invalid();
    refs.add(input.evidenceRef);
    return {
      policyVersion: PUBLIC_AUDIT_EVIDENCE_PROJECTIONS_VERSION,
      evidenceRef: input.evidenceRef,
      projection: "original",
      capturedAt: input.capturedAt,
      expiresAt: input.expiresAt,
    };
  }

  if ((input.projection !== "sanitized" && input.projection !== "public_report") ||
      !hasExactKeys(input, ["policyVersion", "evidenceRef", "projection"])) invalid();
  refs.add(input.evidenceRef);
  return {
    policyVersion: PUBLIC_AUDIT_EVIDENCE_PROJECTIONS_VERSION,
    evidenceRef: input.evidenceRef,
    projection: input.projection,
  };
}

function isCanonicalUtc(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(record: Record<string, unknown>, required: string[]): boolean {
  const keys = Object.keys(record);
  return keys.length === required.length && required.every((key) => Object.hasOwn(record, key));
}

function invalid(): never {
  throw new Error("invalid_public_audit_evidence_projection");
}
