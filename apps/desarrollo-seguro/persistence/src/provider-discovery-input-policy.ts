import {
  CATALOG_VERSION_PATTERN,
  isIdentifier,
  isPublicHttpsUrl,
  isRecord,
  onlyKeys,
} from "./provider-catalog-snapshot.js";

export type ProviderDiscoveryEvidence = {
  kind: "explicit_site_reference" | "observed_destination";
  sourceId: string;
  title: string;
  url: string;
  capturedAt: string;
  excerpt: string;
  destinationHostname?: string;
  destinationPath?: string;
};

export type ProviderDiscoveryDocument = {
  documentId: string;
  kind: "privacy" | "cookies" | "terms" | "legal" | "service" | "technical";
  title: string;
  url: string;
  discoveryMethod: "audited_site_link" | "known_official_catalog";
  status: "fetched" | "unavailable" | "failed";
  sha256: string | null;
  checkedAt: string;
  documentedFacts?: Array<{ factId: "provider_receives_personal_data"; value: boolean; excerpt: string }>;
};

export type ProviderDiscoveryInput = {
  providerId: string;
  displayName: string;
  aliases: string[];
  products: string[];
  evidence: ProviderDiscoveryEvidence;
  officialDocuments: ProviderDiscoveryDocument[];
};

export type ProviderDiscoveryResult = {
  catalogVersion: string;
  created: boolean;
  documentationStatus: "located" | "source_unavailable" | "source_not_localized";
};

export function normalizeDiscoveredFacts(value: unknown, status: unknown): ProviderDiscoveryDocument["documentedFacts"] | null {
  if (status !== "fetched" || !Array.isArray(value) || value.length > 5) return null;
  const output: NonNullable<ProviderDiscoveryDocument["documentedFacts"]> = [];
  for (const fact of value) {
    if (!isRecord(fact) || !onlyKeys(fact, ["factId", "value", "excerpt"]) ||
        fact.factId !== "provider_receives_personal_data" || typeof fact.value !== "boolean" ||
        !isSafeText(fact.excerpt, 1, 500)) return null;
    output.push({ factId: "provider_receives_personal_data", value: fact.value, excerpt: fact.excerpt.trim() });
  }
  return output;
}

export function normalizeProviderDiscovery(value: ProviderDiscoveryInput): ProviderDiscoveryInput | null {
  if (!isRecord(value) || !isIdentifier(value.providerId, 32) || !isSafeText(value.displayName, 1, 120) ||
      !isStringList(value.aliases, 20, 80) || !isStringList(value.products, 20, 120) ||
      !isRecord(value.evidence) || !Array.isArray(value.officialDocuments) || value.officialDocuments.length > 30) return null;
  const evidence = value.evidence;
  const evidenceKeys = ["kind", "sourceId", "title", "url", "capturedAt", "excerpt", "destinationHostname", "destinationPath"];
  if (Reflect.ownKeys(evidence).some((key) => !evidenceKeys.includes(String(key))) ||
      !["explicit_site_reference", "observed_destination"].includes(String(evidence.kind)) ||
      !isIdentifier(evidence.sourceId, 96) || !isSafeText(evidence.title, 1, 200) ||
      typeof evidence.url !== "string" || !isPublicEvidenceUrl(evidence.url) ||
      typeof evidence.capturedAt !== "string" || !Number.isFinite(Date.parse(evidence.capturedAt)) ||
      typeof evidence.excerpt !== "string" || evidence.excerpt.trim().length < 1 || evidence.excerpt.length > 500) return null;
  const sourceUrl = normalizeEvidenceUrl(evidence.url);
  if (!sourceUrl) return null;
  const normalizedEvidence: ProviderDiscoveryEvidence = {
    kind: evidence.kind as ProviderDiscoveryEvidence["kind"],
    sourceId: evidence.sourceId,
    title: evidence.title.trim(),
    url: sourceUrl,
    capturedAt: new Date(evidence.capturedAt).toISOString(),
    excerpt: redactSensitiveText(evidence.excerpt.trim()).slice(0, 500),
    ...(evidence.kind === "observed_destination" ? {
      destinationHostname: normalizePublicHostname(evidence.destinationHostname),
      ...(evidence.destinationPath !== undefined ? { destinationPath: normalizePublicPath(evidence.destinationPath) } : {}),
    } : {}),
  };
  if (normalizedEvidence.kind === "observed_destination" &&
      (!normalizedEvidence.destinationHostname || evidence.destinationPath !== undefined && !normalizedEvidence.destinationPath)) return null;
  if (normalizedEvidence.kind === "explicit_site_reference" &&
      (evidence.destinationHostname !== undefined || evidence.destinationPath !== undefined)) return null;

  const documents: ProviderDiscoveryDocument[] = [];
  const documentIds = new Set<string>();
  for (const document of value.officialDocuments) {
    if (!isRecord(document) || !(onlyKeys(document, [
      "documentId", "kind", "title", "url", "discoveryMethod", "status", "sha256", "checkedAt",
    ]) || onlyKeys(document, [
      "documentId", "kind", "title", "url", "discoveryMethod", "status", "sha256", "checkedAt", "documentedFacts",
    ])) || !isIdentifier(document.documentId, 96) || documentIds.has(document.documentId) ||
        !["privacy", "cookies", "terms", "legal", "service", "technical"].includes(String(document.kind)) ||
        !isSafeText(document.title, 1, 240) || typeof document.url !== "string" || !isPublicEvidenceUrl(document.url) ||
        !["audited_site_link", "known_official_catalog"].includes(String(document.discoveryMethod)) ||
        !["fetched", "unavailable", "failed"].includes(String(document.status)) ||
        document.sha256 !== null && (typeof document.sha256 !== "string" || !CATALOG_VERSION_PATTERN.test(document.sha256)) ||
        document.status === "fetched" && document.sha256 === null ||
        document.status !== "fetched" && document.sha256 !== null ||
        typeof document.checkedAt !== "string" || !Number.isFinite(Date.parse(document.checkedAt))) return null;
    documentIds.add(document.documentId);
    const documentedFacts = document.documentedFacts === undefined
      ? undefined
      : normalizeDiscoveredFacts(document.documentedFacts, document.status);
    if (document.documentedFacts !== undefined && !documentedFacts) return null;
    documents.push({
      documentId: document.documentId,
      kind: document.kind as ProviderDiscoveryDocument["kind"],
      title: document.title.trim(),
      url: document.url,
      discoveryMethod: document.discoveryMethod as ProviderDiscoveryDocument["discoveryMethod"],
      status: document.status as ProviderDiscoveryDocument["status"],
      sha256: document.sha256 as string | null,
      checkedAt: new Date(document.checkedAt).toISOString(),
      ...(documentedFacts ? { documentedFacts } : {}),
    });
  }
  return {
    providerId: value.providerId,
    displayName: value.displayName.trim(),
    aliases: [...new Set(value.aliases.map((alias) => alias.trim()))],
    products: [...new Set(value.products.map((product) => product.trim()))],
    evidence: normalizedEvidence,
    officialDocuments: documents,
  };
}

export function getDocumentationStatus(
  documents: readonly ProviderDiscoveryDocument[],
): ProviderDiscoveryResult["documentationStatus"] {
  if (documents.length === 0) return "source_not_localized";
  if (documents.some(({ status }) => status === "fetched")) return "located";
  return "source_unavailable";
}

export function isDocumentationStatus(value: unknown): value is ProviderDiscoveryResult["documentationStatus"] {
  return value === "located" || value === "source_unavailable" || value === "source_not_localized";
}

function normalizeEvidenceUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (!isPublicEvidenceUrl(value) || url.search || url.hash) {
      url.search = "";
      url.hash = "";
    }
    return url.toString();
  } catch { return null; }
}

function isPublicEvidenceUrl(value: string): boolean {
  if (!isPublicHttpsUrl(value)) return false;
  try {
    const { hostname } = new URL(value);
    const normalized = hostname.toLowerCase().replace(/\.$/u, "");
    return normalized.includes(".") && !/^[0-9.]+$/u.test(normalized) &&
      !["localhost", ".localhost", ".local", ".internal", ".test", ".invalid", ".example", ".onion", ".lan", ".home", ".corp", ".intranet", ".private", ".home.arpa"]
        .some((suffix) => normalized === suffix || normalized.endsWith(suffix));
  } catch { return false; }
}

function normalizePublicHostname(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const hostname = value.toLowerCase().replace(/\.$/u, "");
  const reservedSuffixes = [".localhost", ".local", ".internal", ".test", ".invalid", ".example", ".onion", ".lan", ".home", ".corp", ".intranet", ".private", ".home.arpa"];
  const isDomain = hostname.length <= 253 && hostname.includes(".") &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/u.test(hostname);
  return isDomain && !/^[0-9.]+$/u.test(hostname) && hostname !== "localhost" &&
    !reservedSuffixes.some((suffix) => hostname.endsWith(suffix)) ? hostname : undefined;
}

function normalizePublicPath(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const path = value.split(/[?#]/u, 1)[0] ?? "";
  if (path.length > 512 || !path.startsWith("/") || containsControlCharacter(path) || path.includes(" ")) return undefined;
  return path;
}

export function isSafeText(value: unknown, minimum: number, maximum: number): value is string {
  return typeof value === "string" && value.trim().length >= minimum && value.length <= maximum &&
    !containsControlCharacter(value);
}

export function containsControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 0x20 || code === 0x7f;
  });
}

function isStringList(value: unknown, maxItems: number, maxLength: number): value is string[] {
  return Array.isArray(value) && value.length <= maxItems &&
    value.every((item) => isSafeText(item, 1, maxLength)) && new Set(value).size === value.length;
}

function redactSensitiveText(value: string): string {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, "[redactado]")
    .replace(/\b(?:sk|key|token)[-_][A-Z0-9_-]{12,}\b/giu, "[redactado]");
}
