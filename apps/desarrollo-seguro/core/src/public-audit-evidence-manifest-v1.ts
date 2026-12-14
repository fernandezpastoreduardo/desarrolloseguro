export const PUBLIC_AUDIT_EVIDENCE_MANIFEST_VERSION = "public-audit-evidence-manifest-v1" as const;
export const PUBLIC_AUDIT_RAW_EVIDENCE_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000;

const MAX_ARTIFACTS = 10_000;
const PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const VERSION = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/u;
const SHA256 = /^[0-9a-f]{64}$/u;

export type PublicAuditEvidenceManifestV1 = {
  policyVersion: typeof PUBLIC_AUDIT_EVIDENCE_MANIFEST_VERSION;
  runId: string;
  artifacts: Array<{
    evidenceRef: string;
    capturedAt: string;
    sha256: string;
    byteLength: number;
    formatVersion: string;
    collectorVersion: string;
    consentPhase: (typeof PHASES)[number];
    expiresAt: string;
  }>;
};

/** Validates metadata for privately retained originals without exposing artifact bytes or locations. */
export function parsePublicAuditEvidenceManifestV1(input: unknown): PublicAuditEvidenceManifestV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["policyVersion", "runId", "artifacts"]) ||
        input.policyVersion !== PUBLIC_AUDIT_EVIDENCE_MANIFEST_VERSION ||
        typeof input.runId !== "string" || !UUID.test(input.runId) ||
        !Array.isArray(input.artifacts) || input.artifacts.length > MAX_ARTIFACTS) invalid();
    const artifacts = input.artifacts.map(parseArtifact);
    if (new Set(artifacts.map(({ evidenceRef }) => evidenceRef)).size !== artifacts.length) invalid();
    return {
      policyVersion: PUBLIC_AUDIT_EVIDENCE_MANIFEST_VERSION,
      runId: input.runId,
      artifacts,
    };
  } catch {
    throw new Error("public_audit_evidence_manifest_invalid");
  }
}

function parseArtifact(input: unknown): PublicAuditEvidenceManifestV1["artifacts"][number] {
  if (!isRecord(input) || !hasExactKeys(input, [
    "evidenceRef", "capturedAt", "sha256", "byteLength", "formatVersion", "collectorVersion", "consentPhase", "expiresAt",
  ]) || typeof input.evidenceRef !== "string" || !UUID.test(input.evidenceRef) ||
      typeof input.capturedAt !== "string" || !isCanonicalUtcInstant(input.capturedAt) ||
      typeof input.sha256 !== "string" || !SHA256.test(input.sha256) ||
      typeof input.byteLength !== "number" || !Number.isSafeInteger(input.byteLength) || input.byteLength < 0 ||
      typeof input.formatVersion !== "string" || !VERSION.test(input.formatVersion) ||
      typeof input.collectorVersion !== "string" || !VERSION.test(input.collectorVersion) ||
      !PHASES.includes(input.consentPhase as (typeof PHASES)[number]) ||
      typeof input.expiresAt !== "string" || !isCanonicalUtcInstant(input.expiresAt) ||
      Date.parse(input.expiresAt) - Date.parse(input.capturedAt) !== PUBLIC_AUDIT_RAW_EVIDENCE_RETENTION_MS) invalid();
  return {
    evidenceRef: input.evidenceRef,
    capturedAt: input.capturedAt,
    sha256: input.sha256,
    byteLength: input.byteLength,
    formatVersion: input.formatVersion,
    collectorVersion: input.collectorVersion,
    consentPhase: input.consentPhase as (typeof PHASES)[number],
    expiresAt: input.expiresAt,
  };
}

function isCanonicalUtcInstant(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function hasExactKeys(value: Record<string, unknown>, required: readonly string[]): boolean {
  return Object.keys(value).length === required.length && required.every((key) => Object.hasOwn(value, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error("invalid_manifest");
}
