import { normalizePublicAuditHostname as normalizeHostname } from "./hostname-policy.js";

export const PUBLIC_AUDIT_SOURCE_REGISTRY_VERSION = "public-audit-source-registry-v1" as const;

const MAX_SOURCES = 500;
const SOURCE_REF = /^[a-z][a-z0-9]*(?:-[a-z0-9]+){1,12}$/u;
const SOURCE_VERSION = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-v[1-9][0-9]*$/u;
const SOURCE_KINDS = [
  "legal_primary", "regulator_guidance", "technical_standard",
  "official_vendor_documentation", "audited_entity_document",
  "independent_research", "auditor_measurement",
] as const;
const JURISDICTIONS = ["EU", "GLOBAL", "UNKNOWN"] as const;
const LANGUAGE = /^[a-z]{2,3}(?:-[A-Z]{2})?$/u;
const ISO_UTC_MILLISECONDS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;

export type PublicAuditSourceKindV1 = (typeof SOURCE_KINDS)[number];

export type PublicAuditSourceV1 = {
  sourceRef: string;
  version: string;
  kind: PublicAuditSourceKindV1;
  issuer: string;
  title: string;
  url: string;
  jurisdiction: string;
  language: string;
  revision: string;
  license: string;
  retrievedAt: string;
  reviewedAt: string;
};

export type PublicAuditSourceReferenceV1 = Pick<PublicAuditSourceV1, "sourceRef" | "version">;

export type PublicAuditSourceRegistryV1 = {
  policyVersion: typeof PUBLIC_AUDIT_SOURCE_REGISTRY_VERSION;
  sources: readonly PublicAuditSourceV1[];
};

/** Parse curated source metadata without accepting document contents or arbitrary properties. */
export function parsePublicAuditSourceRegistryV1(input: unknown): PublicAuditSourceRegistryV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["policyVersion", "sources"]) ||
        input.policyVersion !== PUBLIC_AUDIT_SOURCE_REGISTRY_VERSION ||
        !Array.isArray(input.sources) || input.sources.length === 0 || input.sources.length > MAX_SOURCES) invalid();
    const sources = input.sources.map(parseSource);
    if (new Set(sources.map(({ sourceRef, version }) => `${sourceRef}:${version}`)).size !== sources.length) invalid();
    return { policyVersion: PUBLIC_AUDIT_SOURCE_REGISTRY_VERSION, sources };
  } catch {
    throw new Error("public_audit_source_registry_invalid");
  }
}

/** Resolve a run's source refs against one exact registry snapshot, preserving input order. */
export function resolvePublicAuditSourcesV1(
  input: unknown,
  registry: PublicAuditSourceRegistryV1,
): PublicAuditSourceV1[] {
  try {
    if (!Array.isArray(input) || input.length > MAX_SOURCES) invalid();
    const parsedRegistry = parsePublicAuditSourceRegistryV1(registry);
    const seen = new Set<string>();
    return input.map((item) => {
      if (!isRecord(item) || !hasExactKeys(item, ["sourceRef", "version"]) ||
          typeof item.sourceRef !== "string" || !SOURCE_REF.test(item.sourceRef) ||
          typeof item.version !== "string" || !SOURCE_VERSION.test(item.version) ||
          seen.has(item.sourceRef)) invalid();
      seen.add(item.sourceRef);
      const source = parsedRegistry.sources.find((entry) => entry.sourceRef === item.sourceRef && entry.version === item.version);
      if (!source) invalid();
      return source;
    });
  } catch {
    throw new Error("public_audit_source_reference_invalid");
  }
}

function parseSource(input: unknown): PublicAuditSourceV1 {
  const keys = [
    "sourceRef", "version", "kind", "issuer", "title", "url", "jurisdiction",
    "language", "revision", "license", "retrievedAt", "reviewedAt",
  ];
  if (!isRecord(input) || !hasExactKeys(input, keys) ||
      typeof input.sourceRef !== "string" || !SOURCE_REF.test(input.sourceRef) ||
      typeof input.version !== "string" || !SOURCE_VERSION.test(input.version) ||
      !isOneOf(SOURCE_KINDS, input.kind) ||
      !isSafeText(input.issuer, 200) || !isSafeText(input.title, 300) ||
      !isPublicHttpsUrl(input.url) || !isJurisdiction(input.jurisdiction) ||
      typeof input.language !== "string" || !LANGUAGE.test(input.language) ||
      !isSafeText(input.revision, 160) || !isSafeText(input.license, 160) ||
      typeof input.retrievedAt !== "string" || !isCanonicalUtc(input.retrievedAt) ||
      typeof input.reviewedAt !== "string" || !isCanonicalUtc(input.reviewedAt) ||
      Date.parse(input.reviewedAt) < Date.parse(input.retrievedAt)) invalid();
  return {
    sourceRef: input.sourceRef,
    version: input.version,
    kind: input.kind,
    issuer: input.issuer,
    title: input.title,
    url: input.url,
    jurisdiction: input.jurisdiction,
    language: input.language,
    revision: input.revision,
    license: input.license,
    retrievedAt: input.retrievedAt,
    reviewedAt: input.reviewedAt,
  };
}

function isPublicHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2_048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.port === "" && url.username === "" && url.password === "" &&
      url.search === "" && url.hash === "" && url.href === value && normalizeHostname(url.hostname) === url.hostname &&
      url.pathname.startsWith("/");
  } catch {
    return false;
  }
}

function isJurisdiction(value: unknown): value is string {
  return typeof value === "string" &&
    (isOneOf(JURISDICTIONS, value) || /^[A-Z]{2}$/u.test(value));
}

function isSafeText(value: unknown, maximum: number): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > maximum || value.trim() !== value) return false;
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code <= 31 || code === 127) return false;
  }
  return true;
}

function isCanonicalUtc(value: string): boolean {
  if (!ISO_UTC_MILLISECONDS.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).length === keys.length && keys.every((key) => Object.hasOwn(record, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_source_registry");
}
