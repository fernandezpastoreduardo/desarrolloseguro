import {
  buildPublicAuditLunaInputV1,
  type PublicAuditLunaInputV1,
  type PublicAuditSourceRegistryV1,
} from "@desarrolloseguro/core";

export const PUBLIC_AUDIT_LUNA_SOURCE_CONTEXT_VERSION = "public-audit-luna-source-context-v1" as const;
const MAX_SOURCE_TEXT_BYTES = 64 * 1_024;
const UNAVAILABLE_REASONS = [
  "source_not_registered_for_run", "request_cancelled", "http_unavailable", "auditor_error",
  "budget_exhausted", "cross_host_redirect", "dns_failure", "egress_denied",
  "redirect_limit_exceeded", "request_timeout", "response_too_large", "tls_failure",
  "unsupported_content_type",
] as const;

export type PublicAuditLunaSourceContextV1 = {
  policyVersion: typeof PUBLIC_AUDIT_LUNA_SOURCE_CONTEXT_VERSION;
  input: PublicAuditLunaInputV1;
  sources: {
    sourceRef: string;
    version: string;
    sha256: string;
    untrustedText: string;
  }[];
};

/** Adds at most one exact, catalog-bound source excerpt to the sanitized run projection. */
export function buildPublicAuditLunaSourceContextV1(
  runInput: unknown,
  registry: PublicAuditSourceRegistryV1,
  retrievedSource?: unknown,
): PublicAuditLunaSourceContextV1 {
  try {
    const input = buildPublicAuditLunaInputV1(runInput, registry);
    return {
      policyVersion: PUBLIC_AUDIT_LUNA_SOURCE_CONTEXT_VERSION,
      input,
      sources: retrievedSource === undefined ? [] : projectRetrievedSource(retrievedSource, input),
    };
  } catch {
    throw new Error("public_audit_luna_source_context_invalid");
  }
}

function projectRetrievedSource(
  retrievedSource: unknown,
  input: PublicAuditLunaInputV1,
): PublicAuditLunaSourceContextV1["sources"] {
  if (!isRecord(retrievedSource)) invalid();
  if (retrievedSource.status === "unavailable") {
    if (!hasExactKeys(retrievedSource, ["status", "reason"]) || !isOneOf(UNAVAILABLE_REASONS, retrievedSource.reason)) invalid();
    return [];
  }
  if (!hasExactKeys(retrievedSource, [
    "status", "sourceRef", "version", "title", "issuer", "jurisdiction", "language",
    "contentType", "sha256", "untrustedText",
  ]) || retrievedSource.status !== "retrieved" ||
      typeof retrievedSource.sourceRef !== "string" || typeof retrievedSource.version !== "string" ||
      typeof retrievedSource.title !== "string" || typeof retrievedSource.issuer !== "string" ||
      typeof retrievedSource.jurisdiction !== "string" || typeof retrievedSource.language !== "string" ||
      retrievedSource.contentType !== "text/html" || typeof retrievedSource.sha256 !== "string" ||
      !/^[0-9a-f]{64}$/u.test(retrievedSource.sha256) || typeof retrievedSource.untrustedText !== "string" ||
      Buffer.byteLength(retrievedSource.untrustedText, "utf8") > MAX_SOURCE_TEXT_BYTES) invalid();

  const registeredSource = input.sources.find(({ sourceRef, version }) =>
    sourceRef === retrievedSource.sourceRef && version === retrievedSource.version);
  if (!registeredSource || registeredSource.title !== retrievedSource.title ||
      registeredSource.issuer !== retrievedSource.issuer || registeredSource.jurisdiction !== retrievedSource.jurisdiction ||
      registeredSource.language !== retrievedSource.language) invalid();

  return [{
    sourceRef: retrievedSource.sourceRef,
    version: retrievedSource.version,
    sha256: retrievedSource.sha256,
    untrustedText: retrievedSource.untrustedText,
  }];
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).length === keys.length && keys.every((key) => Object.hasOwn(record, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_luna_source_context");
}
