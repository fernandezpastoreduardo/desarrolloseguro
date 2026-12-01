import { describe, expect, it } from "vitest";
import type { ProviderCatalogSnapshot } from "@desarrolloseguro/persistence/provider-catalog";
import {
  readDocumentedFacts,
  readOfficialDocuments,
  readSourceEvidence,
} from "./provider-documentation-evidence-reader.js";

const providerId = "sample-provider";
const docs = [
  { documentId: "doc-a", kind: "privacy", title: "Privacy", url: "https://provider.example/privacy" },
  { documentId: "doc-b", kind: "terms", title: "Terms", url: "https://provider.example/terms" },
];

describe("provider documentation evidence reader", () => {
  it("maps only allowlisted official document kinds and preserves last duplicate document", () => {
    expect([...readOfficialDocuments([
      ...docs,
      { documentId: "doc-c", kind: "dpa", title: "DPA", url: "https://provider.example/dpa" },
      { documentId: "doc-d", kind: "subprocessors", title: "Subprocessors", url: "https://provider.example/subprocessors" },
      { documentId: "doc-e", kind: "service-documentation", title: "Service", url: "https://provider.example/service" },
      { documentId: "doc-a", kind: "terms", title: "Updated", url: "https://provider.example/updated" },
      { documentId: "bad-kind", kind: "other", title: "Other", url: "https://provider.example/other" },
      { documentId: "bad-url", kind: "privacy", title: "Bad URL", url: 3 },
    ])]).toEqual([
      ["doc-a", { title: "Updated", url: "https://provider.example/updated", kind: "terms" }],
      ["doc-b", { title: "Terms", url: "https://provider.example/terms", kind: "terms" }],
      ["doc-c", { title: "DPA", url: "https://provider.example/dpa", kind: "legal" }],
      ["doc-d", { title: "Subprocessors", url: "https://provider.example/subprocessors", kind: "legal" }],
      ["doc-e", { title: "Service", url: "https://provider.example/service", kind: "service" }],
    ]);
    expect(readOfficialDocuments(Array.from({ length: 51 }, (_, index) => ({
      documentId: `doc-${index}`, kind: "privacy", title: "Privacy", url: "https://provider.example/privacy",
    }))).size).toBe(0);
  });

  it("requires fetched receipts with hashes and exact provider/document matches for facts", () => {
    const snapshotValue = snapshot([
      receipt("doc-a", "fetched", "a".repeat(64)),
      receipt("doc-b", "seeded", "b".repeat(64)),
      receipt("doc-no-hash", "fetched", null),
      { ...receipt("doc-wrong-provider", "fetched", "c".repeat(64)), providerId: "other-provider" },
    ]);
    const facts = [
      { factId: "fact-a", value: true, documentId: "doc-a", excerpt: "verified" },
      { factId: "fact-seeded", value: true, documentId: "doc-b", excerpt: "seeded" },
      { factId: "fact-no-hash", value: true, documentId: "doc-no-hash", excerpt: "no hash" },
      { factId: "fact-wrong-provider", value: true, documentId: "doc-wrong-provider", excerpt: "wrong provider" },
      { factId: "fact-missing-document", value: true, documentId: "absent", excerpt: "missing" },
    ];

    expect(readDocumentedFacts(provider(facts, documentsFor(["doc-a", "doc-b", "doc-no-hash", "doc-wrong-provider"])), snapshotValue)
      .map(({ factId }) => factId)).toEqual(["fact-a"]);
  });

  it("keeps fact order, resolves equal conflicts by source ID and omits conflicting values", () => {
    const snapshotValue = snapshot([
      receipt("z-doc", "fetched", "z".repeat(64)),
      receipt("a-doc", "fetched", "a".repeat(64)),
      receipt("conflict-a", "fetched", "1".repeat(64)),
      receipt("conflict-b", "fetched", "2".repeat(64)),
    ]);
    const result = readDocumentedFacts(provider([
      { factId: "first", value: true, documentId: "z-doc", excerpt: "first from z" },
      { factId: "second", value: false, documentId: "conflict-b", excerpt: "conflict" },
      { factId: "first", value: true, documentId: "a-doc", excerpt: "first from a" },
      { factId: "second", value: true, documentId: "conflict-a", excerpt: "conflict" },
    ], documentsFor(["z-doc", "a-doc", "conflict-a", "conflict-b"])), snapshotValue);

    expect(result.map(({ factId }) => factId)).toEqual(["first"]);
    expect(result[0]?.source.sourceId).toBe("a-doc");
    expect(result[0]?.source.excerpt).toBe("first from a");
  });

  it("caps excerpts at 500 characters and rejects more than 30 documented facts", () => {
    const snapshotValue = snapshot([receipt("doc-a", "fetched", "a".repeat(64))]);
    const result = readDocumentedFacts(provider([
      { factId: "long", value: true, documentId: "doc-a", excerpt: "x".repeat(700) },
    ]), snapshotValue);
    expect(result[0]?.source.excerpt).toHaveLength(500);
    expect(readDocumentedFacts(provider(Array.from({ length: 31 }, (_, index) => ({
      factId: `fact-${index}`, value: true, documentId: "doc-a", excerpt: "valid",
    }))), snapshotValue)).toEqual([]);
  });

  it("projects allowlisted receipts in snapshot order, only for declared provider documents, capped at 50", () => {
    const documents = Array.from({ length: 51 }, (_, index) => ({
      documentId: `doc-${index}`, title: `Title ${index}`, url: `https://provider.example/${index}`,
    }));
    const receipts = [
      receipt("doc-1", "unavailable", null),
      receipt("doc-0", "fetched", "a".repeat(64)),
      receipt("doc-2", "failed", null),
      receipt("doc-3", "not_localized", null),
      receipt("doc-4", "seeded", null),
      { ...receipt("doc-5", "fetched", "b".repeat(64)), providerId: "other-provider" },
      receipt("undeclared", "fetched", "c".repeat(64)),
    ];
    expect(readSourceEvidence(providerId, { providerId, officialDocuments: documents.slice(0, 5) }, snapshot(receipts)))
      .toEqual(receipts.slice(0, 5).map((item) => ({
        documentId: item.documentId,
        title: `Title ${item.documentId.slice(4)}`,
        url: `https://provider.example/${item.documentId.slice(4)}`,
        status: item.status,
        sha256: item.sha256,
        checkedAt: item.checkedAt,
      })));
    expect(readSourceEvidence(providerId, { providerId, officialDocuments: documents }, snapshot(receipts))).toEqual([]);
    expect(readSourceEvidence(providerId, { providerId, officialDocuments: documents.slice(0, 50) }, snapshot(
      Array.from({ length: 51 }, (_, index) => receipt(`doc-${index % 50}`, "fetched", "d".repeat(64))),
    ))).toHaveLength(50);
  });
});

function provider(documentedFacts: unknown[], officialDocuments: unknown[] = docs): Record<string, unknown> {
  return { providerId, officialDocuments, documentedFacts };
}

function documentsFor(documentIds: string[]): Array<{ documentId: string; kind: string; title: string; url: string }> {
  return documentIds.map((documentId) => ({
    documentId,
    kind: "privacy",
    title: documentId,
    url: `https://provider.example/${documentId}`,
  }));
}

function receipt(documentId: string, status: "seeded" | "fetched" | "unavailable" | "failed" | "not_localized", sha256: string | null) {
  return {
    providerId,
    documentId,
    title: documentId,
    url: `https://provider.example/${documentId}`,
    status,
    sha256,
    checkedAt: "2026-11-30T03:00:00Z",
  };
}

function snapshot(sources: ProviderCatalogSnapshot["sources"]): ProviderCatalogSnapshot {
  return {
    catalogVersion: "a".repeat(64),
    providerFacts: [],
    legalRules: [],
    sources,
    createdAt: new Date("2026-11-30T03:00:00Z"),
  };
}
