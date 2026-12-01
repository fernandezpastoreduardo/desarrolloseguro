import {
  canonicalize,
  isIdentifier,
  isRecord,
  onlyKeys,
  type ProviderCatalogSourceReceipt,
} from "./provider-catalog-snapshot.js";
import {
  getDocumentationStatus,
  isDocumentationStatus,
  isSafeText,
  type ProviderDiscoveryDocument,
  type ProviderDiscoveryEvidence,
  type ProviderDiscoveryInput,
  type ProviderDiscoveryResult,
} from "./provider-discovery-input-policy.js";

const MAX_STORED_DOCUMENTED_FACTS = 200;

export type DiscoveredProviderMerge = {
  providerFact: Record<string, unknown>;
  newDocuments: ProviderDiscoveryDocument[];
  documentationStatus: ProviderDiscoveryResult["documentationStatus"];
  changed: boolean;
};

export function createDiscoveredProvider(input: ProviderDiscoveryInput): DiscoveredProviderMerge {
  const documentationStatus = getDocumentationStatus(input.officialDocuments);
  return {
    providerFact: {
      providerId: input.providerId,
      displayName: input.displayName,
      aliases: input.aliases,
      products: input.products,
      serviceSummary: "Proveedor identificado durante una auditoría; hechos oficiales pendientes de extracción.",
      documentationStatus,
      discoveryEvidence: [input.evidence],
      officialDocuments: input.officialDocuments.map(({ documentId, kind, title, url, checkedAt }) => ({
        documentId,
        kind,
        title,
        url,
        reviewedAt: checkedAt.slice(0, 10),
      })),
      documentedFacts: input.officialDocuments.flatMap((document) => document.status === "fetched"
        ? (document.documentedFacts ?? []).map((fact) => ({ documentId: document.documentId, ...fact }))
        : []),
    },
    newDocuments: [...input.officialDocuments],
    documentationStatus,
    changed: true,
  };
}

export function mergeDiscoveredProvider(
  existing: unknown,
  sourceReceipts: readonly ProviderCatalogSourceReceipt[],
  input: ProviderDiscoveryInput,
): DiscoveredProviderMerge {
  if (!isRecord(existing) || existing.displayName !== input.displayName) {
    throw new Error("provider_catalog_discovery_identity_conflict");
  }
  const aliases = mergeStringValues(existing.aliases, input.aliases, 20);
  const products = mergeStringValues(existing.products, input.products, 20);
  const evidence = readDiscoveryEvidence(existing.discoveryEvidence);
  const previousEvidence = evidence.find((item) => item.sourceId === input.evidence.sourceId);
  if (previousEvidence && !sameJson(
    { ...previousEvidence, capturedAt: undefined },
    { ...input.evidence, capturedAt: undefined },
  )) {
    throw new Error("provider_catalog_discovery_evidence_conflict");
  }
  const newEvidence = previousEvidence ? [] : [input.evidence];

  const documents = readDiscoveredDocumentMetadata(existing.officialDocuments);
  const receiptsByDocumentId = new Map(sourceReceipts
    .filter(({ providerId }) => providerId === input.providerId)
    .map((receipt) => [receipt.documentId, receipt]));
  const newDocuments: ProviderDiscoveryDocument[] = [];
  const documentedFacts = readStoredDocumentedFacts(existing.documentedFacts);
  for (const document of input.officialDocuments) {
    const prior = documents.find(({ documentId }) => documentId === document.documentId);
    const priorReceipt = receiptsByDocumentId.get(document.documentId);
    for (const fact of document.status === "fetched" ? document.documentedFacts ?? [] : []) {
      const candidate = { documentId: document.documentId, ...fact };
      const previous = documentedFacts.find((item) => item.documentId === candidate.documentId && item.factId === candidate.factId);
      if (previous && !sameJson(previous, candidate)) throw new Error("provider_catalog_discovery_fact_conflict");
      if (!previous) documentedFacts.push(candidate);
    }
    if (!prior && !priorReceipt) {
      newDocuments.push(document);
      documents.push({
        documentId: document.documentId,
        kind: document.kind,
        title: document.title,
        url: document.url,
        reviewedAt: document.checkedAt.slice(0, 10),
      });
      continue;
    }
    if (!prior || !priorReceipt || prior.kind !== document.kind || prior.title !== document.title || prior.url !== document.url ||
        priorReceipt.title !== document.title || priorReceipt.url !== document.url || priorReceipt.status !== document.status ||
        priorReceipt.sha256 !== document.sha256) {
      throw new Error("provider_catalog_discovery_document_conflict");
    }
  }
  const previousStatus = isDocumentationStatus(existing.documentationStatus)
    ? existing.documentationStatus
    : "source_not_localized";
  const documentationStatus = mergeDocumentationStatus(previousStatus, input.officialDocuments);
  const changed = newEvidence.length > 0 || newDocuments.length > 0 ||
    !sameJson(aliases, existing.aliases ?? []) || !sameJson(products, existing.products ?? []) ||
    documentationStatus !== previousStatus;
  return {
    providerFact: {
      ...existing,
      aliases,
      products,
      documentationStatus,
      discoveryEvidence: [...evidence, ...newEvidence],
      officialDocuments: documents,
      documentedFacts,
    },
    newDocuments,
    documentationStatus,
    changed,
  };
}

function mergeStringValues(existing: unknown, incoming: readonly string[], maximum: number): string[] {
  const prior = Array.isArray(existing) && existing.every((item) => typeof item === "string")
    ? existing as string[]
    : [];
  const merged = [...new Set([...prior, ...incoming])];
  if (merged.length > maximum) throw new Error("provider_catalog_discovery_payload_invalid");
  return merged;
}

function readDiscoveryEvidence(value: unknown): ProviderDiscoveryEvidence[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100 || !value.every((item) => isRecord(item) &&
      typeof item.sourceId === "string" && typeof item.kind === "string" && typeof item.url === "string")) {
    throw new Error("provider_catalog_discovery_payload_invalid");
  }
  return value as unknown as ProviderDiscoveryEvidence[];
}

function readStoredDocumentedFacts(value: unknown): Array<{
  documentId: string; factId: "provider_receives_personal_data" | "provider_receives_content"; value: boolean; excerpt: string;
}> {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_STORED_DOCUMENTED_FACTS) throw new Error("provider_catalog_discovery_payload_invalid");
  const output: Array<{
    documentId: string;
    factId: "provider_receives_personal_data" | "provider_receives_content";
    value: boolean;
    excerpt: string;
  }> = [];
  for (const entry of value) {
    if (!isRecord(entry) || !onlyKeys(entry, ["documentId", "factId", "value", "excerpt"]) ||
        !isIdentifier(entry.documentId, 96) ||
        entry.factId !== "provider_receives_personal_data" && entry.factId !== "provider_receives_content" ||
        typeof entry.value !== "boolean" || !isSafeText(entry.excerpt, 1, 500)) {
      throw new Error("provider_catalog_discovery_payload_invalid");
    }
    output.push({
      documentId: entry.documentId,
      factId: entry.factId,
      value: entry.value,
      excerpt: entry.excerpt,
    });
  }
  return output;
}

function readDiscoveredDocumentMetadata(value: unknown): Array<{
  documentId: string; kind: string; title: string; url: string; reviewedAt: string;
}> {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 50 || !value.every(isRecord)) {
    throw new Error("provider_catalog_discovery_payload_invalid");
  }
  const documents = value.flatMap((item) => typeof item.documentId === "string" &&
      typeof item.kind === "string" && item.kind.length > 0 && item.kind.length <= 64 &&
      typeof item.title === "string" && typeof item.url === "string" && typeof item.reviewedAt === "string"
    ? [{
        documentId: item.documentId,
        kind: item.kind,
        title: item.title,
        url: item.url,
        reviewedAt: item.reviewedAt,
      }]
    : []);
  if (documents.length !== value.length) throw new Error("provider_catalog_discovery_payload_invalid");
  return documents;
}

function mergeDocumentationStatus(
  previous: ProviderDiscoveryResult["documentationStatus"],
  incoming: readonly ProviderDiscoveryDocument[],
): ProviderDiscoveryResult["documentationStatus"] {
  if (previous === "located" || incoming.some(({ status }) => status === "fetched")) return "located";
  if (previous === "source_unavailable" || incoming.length > 0) return "source_unavailable";
  return previous;
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}
