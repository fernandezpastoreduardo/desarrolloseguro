import { createHash } from "node:crypto";
import { classifyPublicAuditSensitiveContentV1 } from "./public-audit-evidence-sensitive-content-v1.js";

export const PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION = "public-audit-evidence-artifact-policy-v1" as const;
export const PUBLIC_AUDIT_EVIDENCE_MAX_ARTIFACT_BYTES = 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const VERSION = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/u;
const CONSENT_PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;
const ARTIFACT_FORMATS = {
  http_request_body: "http-request-body-v1",
  http_response_body: "http-response-body-v1",
  websocket_frame: "websocket-frame-v1",
  send_beacon_body: "send-beacon-body-v1",
} as const;
const BASE_MEDIA_TYPES = new Set([
  "text/html",
  "text/css",
  "text/plain",
  "application/json",
  "application/javascript",
  "text/javascript",
  "application/x-www-form-urlencoded",
]);

type ArtifactKind = keyof typeof ARTIFACT_FORMATS;
type ConsentPhase = (typeof CONSENT_PHASES)[number];
type Metadata = {
  policyVersion: typeof PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION;
  runId: string;
  evidenceRef: string;
  consentPhase: ConsentPhase;
  capturedAt: string;
  artifactKind: ArtifactKind;
  mediaType: string;
  formatVersion: string;
  collectorVersion: string;
  byteLength: number;
  sha256: string;
};

export type PublicAuditEvidenceArtifactCandidateDecisionV1 =
  | { decision: "retain_candidate"; reasonCode: "admission_rules_passed"; artifact: Metadata & { bytes: Uint8Array } }
  | { decision: "metadata_only"; reasonCode: "sensitive_pattern_detected" | "classifier_failed"; metadata: Metadata }
  | { decision: "rejected"; reasonCode: "candidate_invalid" | "run_mismatch" | "evidence_reference_unlinked" | "artifact_too_large" | "provenance_invalid" };

export type PublicAuditEvidenceArtifactRunContextV1 = {
  runId: string;
  evidenceRefs: readonly string[];
};

/** Makes a conservative, deterministic admission decision without writing or logging candidate bytes. */
export function evaluatePublicAuditEvidenceArtifactCandidateV1(
  input: unknown,
  context: PublicAuditEvidenceArtifactRunContextV1,
): PublicAuditEvidenceArtifactCandidateDecisionV1 {
  if (!isCandidate(input) || !isRunContext(context)) {
    return rejected("candidate_invalid");
  }

  const parsed = parseCandidate(input);
  if (!parsed) return rejected("candidate_invalid");
  if (parsed.runId !== context.runId) return rejected("run_mismatch");
  if (!context.evidenceRefs.includes(parsed.evidenceRef)) return rejected("evidence_reference_unlinked");
  if (parsed.bytes.byteLength > PUBLIC_AUDIT_EVIDENCE_MAX_ARTIFACT_BYTES) return rejected("artifact_too_large");
  if (!isValidProvenance(parsed)) return rejected("provenance_invalid");

  const bodyBytes = Uint8Array.from(parsed.bytes);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bodyBytes);
  } catch {
    return rejected("candidate_invalid");
  }
  if (text.includes("\0")) return rejected("candidate_invalid");

  let sha256: string;
  try {
    sha256 = createHash("sha256").update(bodyBytes).digest("hex");
  } catch {
    return rejected("candidate_invalid");
  }

  const metadata: Metadata = {
    policyVersion: PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION,
    runId: parsed.runId,
    evidenceRef: parsed.evidenceRef,
    consentPhase: parsed.consentPhase,
    capturedAt: parsed.capturedAt,
    artifactKind: parsed.artifactKind,
    mediaType: parsed.mediaType,
    formatVersion: parsed.formatVersion,
    collectorVersion: parsed.collectorVersion,
    byteLength: bodyBytes.byteLength,
    sha256,
  };

  let classification: ReturnType<typeof classifyPublicAuditSensitiveContentV1>;
  try {
    classification = classifyPublicAuditSensitiveContentV1(text);
  } catch {
    return { decision: "metadata_only", reasonCode: "classifier_failed", metadata };
  }
  if (classification === "sensitive_pattern_detected") {
    return { decision: "metadata_only", reasonCode: "sensitive_pattern_detected", metadata };
  }

  return {
    decision: "retain_candidate",
    reasonCode: "admission_rules_passed",
    artifact: { ...metadata, bytes: bodyBytes },
  };
}

type ParsedCandidate = {
  runId: string;
  evidenceRef: string;
  consentPhase: ConsentPhase;
  capturedAt: string;
  artifactKind: ArtifactKind;
  mediaType: string;
  formatVersion: string;
  collectorVersion: string;
  provenance: "auditor_synthetic" | "site_observed";
  directlyRelevant: boolean;
  bytes: Uint8Array;
};

function parseCandidate(input: Record<string, unknown>): ParsedCandidate | null {
  if (!hasExactKeys(input, [
    "policyVersion", "runId", "evidenceRef", "consentPhase", "capturedAt", "artifactKind", "mediaType",
    "formatVersion", "collectorVersion", "provenance", "directlyRelevant", "bytes",
  ]) || input.policyVersion !== PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION ||
      typeof input.runId !== "string" || !UUID.test(input.runId) ||
      typeof input.evidenceRef !== "string" || !UUID.test(input.evidenceRef) ||
      typeof input.consentPhase !== "string" || !CONSENT_PHASES.includes(input.consentPhase as ConsentPhase) ||
      typeof input.capturedAt !== "string" || !isCanonicalUtcInstant(input.capturedAt) ||
      typeof input.artifactKind !== "string" || !Object.hasOwn(ARTIFACT_FORMATS, input.artifactKind) ||
      typeof input.mediaType !== "string" || typeof input.formatVersion !== "string" ||
      typeof input.collectorVersion !== "string" || !VERSION.test(input.collectorVersion) ||
      (input.provenance !== "auditor_synthetic" && input.provenance !== "site_observed") ||
      typeof input.directlyRelevant !== "boolean" || !input.directlyRelevant ||
      !(input.bytes instanceof Uint8Array)) {
    return null;
  }

  const artifactKind = input.artifactKind as ArtifactKind;
  const mediaType = normalizeMediaType(input.mediaType);
  if (!mediaType || input.formatVersion !== ARTIFACT_FORMATS[artifactKind]) return null;
  if (!isMediaTypeAllowed(artifactKind, mediaType)) return null;

  return {
    runId: input.runId,
    evidenceRef: input.evidenceRef,
    consentPhase: input.consentPhase as ConsentPhase,
    capturedAt: input.capturedAt,
    artifactKind,
    mediaType,
    formatVersion: input.formatVersion,
    collectorVersion: input.collectorVersion,
    provenance: input.provenance,
    directlyRelevant: input.directlyRelevant,
    bytes: input.bytes,
  };
}

function isMediaTypeAllowed(kind: ArtifactKind, mediaType: string): boolean {
  if (!BASE_MEDIA_TYPES.has(mediaType)) return false;
  if (kind === "http_request_body" || kind === "send_beacon_body") {
    return ["text/plain", "application/json", "application/x-www-form-urlencoded"].includes(mediaType);
  }
  if (kind === "websocket_frame") return ["text/plain", "application/json"].includes(mediaType);
  return true;
}

function normalizeMediaType(input: string): string | null {
  const parts = input.toLowerCase().split(";").map((part) => part.trim());
  if (parts.length > 2 || parts.some((part) => part.length === 0)) return null;
  if (parts.length === 2 && parts[1] !== "charset=utf-8") return null;
  return parts[0] ?? null;
}

function isValidProvenance(candidate: ParsedCandidate): boolean {
  if (candidate.artifactKind === "http_request_body") return candidate.provenance === "auditor_synthetic";
  return candidate.provenance === "site_observed";
}

function isCanonicalUtcInstant(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function isCandidate(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function isRunContext(value: unknown): value is PublicAuditEvidenceArtifactRunContextV1 {
  return isCandidate(value) && hasExactKeys(value, ["runId", "evidenceRefs"]) &&
    typeof value.runId === "string" && UUID.test(value.runId) && Array.isArray(value.evidenceRefs) &&
    value.evidenceRefs.every((item) => typeof item === "string" && UUID.test(item));
}

function rejected(reasonCode: Extract<PublicAuditEvidenceArtifactCandidateDecisionV1, { decision: "rejected" }>["reasonCode"]): PublicAuditEvidenceArtifactCandidateDecisionV1 {
  return { decision: "rejected", reasonCode };
}
