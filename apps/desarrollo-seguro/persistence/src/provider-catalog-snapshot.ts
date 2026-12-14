import { createHash } from "node:crypto";

export const CATALOG_VERSION_PATTERN = /^[a-f0-9]{64}$/u;
const MAX_SOURCE_RECEIPTS = 500;
const MAX_SOURCE_BYTES = 512 * 1024;

export type ProviderCatalogSourceReceipt = {
  providerId: string;
  documentId: string;
  title: string;
  url: string;
  status: "seeded" | "fetched" | "unavailable" | "failed" | "not_localized";
  sha256: string | null;
  checkedAt: string;
};

export type ProviderCatalogSnapshot = {
  catalogVersion: string;
  providerFacts: unknown[];
  legalRules: unknown[];
  sources: ProviderCatalogSourceReceipt[];
  createdAt: Date;
};

export function computeProviderCatalogVersion(
  providerFacts: readonly unknown[],
  legalRules: readonly unknown[],
  sources: readonly ProviderCatalogSourceReceipt[],
): string {
  const normalized = {
    legalRules: canonicalize(legalRules),
    providerFacts: canonicalize(providerFacts),
    sources: canonicalize(sources),
  };
  return createHash("sha256").update(JSON.stringify(normalized), "utf8").digest("hex");
}

export function validateJsonArray(value: readonly unknown[], maxItems: number, maxBytes: number): unknown[] | null {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, "utf8") > maxBytes) return null;
  try {
    return JSON.parse(serialized) as unknown[];
  } catch {
    return null;
  }
}

export function validateSourceReceipts(value: readonly ProviderCatalogSourceReceipt[]): ProviderCatalogSourceReceipt[] | null {
  if (!Array.isArray(value) || value.length > MAX_SOURCE_RECEIPTS) return null;
  const receipts: ProviderCatalogSourceReceipt[] = [];
  for (const source of value) {
    if (!isRecord(source) || !onlyKeys(source, ["providerId", "documentId", "title", "url", "status", "sha256", "checkedAt"]) ||
        !isIdentifier(source.providerId, 64) || !isIdentifier(source.documentId, 96) ||
        typeof source.title !== "string" || source.title.length < 1 || source.title.length > 240 ||
        typeof source.url !== "string" || source.url.length > 2048 || !isPublicHttpsUrl(source.url) ||
        !["seeded", "fetched", "unavailable", "failed", "not_localized"].includes(String(source.status)) ||
        source.sha256 !== null && (typeof source.sha256 !== "string" || !CATALOG_VERSION_PATTERN.test(source.sha256)) ||
        source.status === "fetched" && source.sha256 === null ||
        source.status === "seeded" && source.sha256 !== null ||
        typeof source.checkedAt !== "string" || !Number.isFinite(Date.parse(source.checkedAt))) return null;
    receipts.push({
      providerId: source.providerId,
      documentId: source.documentId,
      title: source.title,
      url: source.url,
      status: source.status as ProviderCatalogSourceReceipt["status"],
      sha256: source.sha256 as string | null,
      checkedAt: new Date(source.checkedAt).toISOString(),
    });
  }
  if (Buffer.byteLength(JSON.stringify(receipts), "utf8") > MAX_SOURCE_BYTES) return null;
  return receipts;
}

export function parseSnapshot(row: Record<string, unknown>): ProviderCatalogSnapshot | null {
  const providerFacts = asArray(row.provider_facts_json);
  const legalRules = asArray(row.legal_rules_json);
  const sources = asArray(row.source_receipts_json);
  const catalogVersion = row.catalog_version;
  const createdAt = row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at));
  if (typeof catalogVersion !== "string" || !CATALOG_VERSION_PATTERN.test(catalogVersion) ||
      !providerFacts || !legalRules || !sources || !Number.isFinite(createdAt.getTime())) return null;
  const validatedSources = validateSourceReceipts(sources as ProviderCatalogSourceReceipt[]);
  if (!validatedSources || computeProviderCatalogVersion(providerFacts, legalRules, validatedSources) !== catalogVersion) return null;
  return { catalogVersion, providerFacts, legalRules, sources: validatedSources, createdAt };
}

export function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(Object.keys(value).sort((left, right) => left.localeCompare(right, "en")).map((key) => [key, canonicalize(value[key])]));
  }
  return value;
}

function asArray(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : null;
    } catch { return null; }
  }
  return null;
}

export function isPublicHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      !url.hostname.endsWith(".local") && !url.hostname.endsWith(".internal");
  } catch { return false; }
}

export function isIdentifier(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength && /^[a-z0-9][a-z0-9_-]*$/u.test(value);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

export function onlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Reflect.ownKeys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
