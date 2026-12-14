import {
  type ProviderEvidenceSource,
  type ProviderFact,
  type ProviderDocumentationSourceReceipt,
} from "@desarrolloseguro/core";
import type { ProviderCatalogSnapshot } from "@desarrolloseguro/persistence/provider-catalog";

const MAX_DOCUMENTED_FACTS_PER_PROVIDER = 30;

export function readDocumentedFacts(provider: unknown, snapshot: ProviderCatalogSnapshot): ProviderFact[] {
  if (!isRecord(provider) || !Array.isArray(provider.documentedFacts) || provider.documentedFacts.length > MAX_DOCUMENTED_FACTS_PER_PROVIDER) return [];
  const documents = readOfficialDocuments(provider.officialDocuments);
  const candidates: ProviderFact[] = [];
  for (const entry of provider.documentedFacts) {
    if (!isRecord(entry) || typeof entry.factId !== "string" || typeof entry.value !== "boolean" ||
        typeof entry.documentId !== "string" || typeof entry.excerpt !== "string") continue;
    const document = documents.get(entry.documentId);
    if (!document) continue;
    const receipt = snapshot.sources.find((source) => source.documentId === entry.documentId && source.providerId === provider.providerId);
    if (!receipt || receipt.status !== "fetched" || !receipt.sha256) continue;
    const source: ProviderEvidenceSource = {
      sourceId: entry.documentId,
      version: receipt.sha256,
      title: document.title,
      url: document.url,
      capturedAt: receipt.checkedAt,
      excerpt: entry.excerpt.slice(0, 500),
      documentKind: document.kind,
      sourceKind: "provider_official",
    };
    candidates.push({ factId: entry.factId, value: entry.value, source });
  }
  const output: ProviderFact[] = [];
  const factIds = [...new Set(candidates.map(({ factId }) => factId))];
  for (const factId of factIds) {
    const matches = candidates.filter((candidate) => candidate.factId === factId)
      .sort((left, right) => left.source.sourceId.localeCompare(right.source.sourceId));
    if (matches.length > 0 && matches.every(({ value }) => value === matches[0]?.value) && matches[0]) {
      output.push(matches[0]);
    }
  }
  return output;
}

export function readSourceEvidence(
  providerId: string,
  provider: unknown,
  snapshot: ProviderCatalogSnapshot,
): ProviderDocumentationSourceReceipt[] {
  if (!isRecord(provider) || !Array.isArray(provider.officialDocuments) || provider.officialDocuments.length > 50) return [];
  const documents = new Map<string, { title: string; url: string }>();
  for (const entry of provider.officialDocuments) {
    if (!isRecord(entry) || typeof entry.documentId !== "string" || typeof entry.title !== "string" || typeof entry.url !== "string") continue;
    documents.set(entry.documentId, { title: entry.title, url: entry.url });
  }
  return snapshot.sources.flatMap((receipt) => {
    const document = receipt.providerId === providerId ? documents.get(receipt.documentId) : undefined;
    if (!document || !["seeded", "fetched", "unavailable", "failed", "not_localized"].includes(receipt.status)) return [];
    return [{
      documentId: receipt.documentId,
      title: document.title,
      url: document.url,
      status: receipt.status,
      sha256: receipt.sha256,
      checkedAt: receipt.checkedAt,
    }];
  }).slice(0, 50);
}

export function readOfficialDocuments(value: unknown): Map<string, { title: string; url: string; kind: ProviderEvidenceSource["documentKind"] }> {
  const output = new Map<string, { title: string; url: string; kind: ProviderEvidenceSource["documentKind"] }>();
  if (!Array.isArray(value) || value.length > 50) return output;
  for (const document of value) {
    if (!isRecord(document) || typeof document.documentId !== "string" || typeof document.title !== "string" ||
        typeof document.url !== "string" || !["privacy", "terms", "dpa", "subprocessors", "service-documentation"].includes(String(document.kind))) continue;
    const kind = document.kind === "privacy" ? "privacy"
      : document.kind === "terms" ? "terms"
        : document.kind === "dpa" ? "legal"
          : document.kind === "subprocessors" ? "legal" : "service";
    output.set(document.documentId, { title: document.title, url: document.url, kind });
  }
  return output;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
