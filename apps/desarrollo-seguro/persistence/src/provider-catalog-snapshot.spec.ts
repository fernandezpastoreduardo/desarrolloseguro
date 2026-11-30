import { describe, expect, it } from "vitest";
import {
  canonicalize,
  computeProviderCatalogVersion,
  parseSnapshot,
  validateJsonArray,
  validateSourceReceipts,
  type ProviderCatalogSourceReceipt,
} from "./provider-catalog-snapshot.js";

const receipt: ProviderCatalogSourceReceipt = {
  providerId: "sample-provider",
  documentId: "privacy-notice",
  title: "Privacy notice",
  url: "https://provider.example/privacy",
  status: "fetched",
  sha256: "a".repeat(64),
  checkedAt: "2026-11-01T02:00:00.000Z",
};

describe("provider catalog snapshot adapter", () => {
  it("canonicalizes object keys recursively while preserving array order", () => {
    expect(canonicalize([{ z: 1, a: { y: 2, b: 3 } }])).toEqual([{ a: { b: 3, y: 2 }, z: 1 }]);
    expect(computeProviderCatalogVersion([{ a: 1, b: 2 }], [], [receipt]))
      .toBe(computeProviderCatalogVersion([{ b: 2, a: 1 }], [], [receipt]));
    expect(computeProviderCatalogVersion([{ a: 1 }, { b: 2 }], [], [receipt]))
      .not.toBe(computeProviderCatalogVersion([{ b: 2 }, { a: 1 }], [], [receipt]));
  });

  it("clones JSON arrays and enforces item and serialized byte limits", () => {
    const source = [{ key: "value" }];
    const cloned = validateJsonArray(source, 1, 100);
    expect(cloned).toEqual(source);
    expect(cloned).not.toBe(source);
    expect(validateJsonArray(source, 0, 100)).toBeNull();
    expect(validateJsonArray(source, 1, 1)).toBeNull();
  });

  it("validates source receipt shape, status/hash relationship, URL and timestamp", () => {
    expect(validateSourceReceipts([receipt])).toEqual([receipt]);
    expect(validateSourceReceipts([{ ...receipt, status: "fetched", sha256: null }])).toBeNull();
    expect(validateSourceReceipts([{ ...receipt, url: "http://provider.example/privacy" }])).toBeNull();
    expect(validateSourceReceipts([{ ...receipt, checkedAt: "invalid" }])).toBeNull();
    expect(validateSourceReceipts([{ ...receipt, extra: true } as unknown as ProviderCatalogSourceReceipt])).toBeNull();
  });

  it("normalizes receipt dates while reading a checksum-verified snapshot", () => {
    const facts = [{ providerId: "sample-provider", facts: ["hosting"] }];
    const rules = [{ ruleId: "gdpr-13", article: "13" }];
    const sources = [{ ...receipt, checkedAt: "2026-11-01T03:00:00+01:00" }];
    const catalogVersion = computeProviderCatalogVersion(facts, rules, [{ ...receipt, checkedAt: "2026-11-01T02:00:00.000Z" }]);
    const snapshot = parseSnapshot({
      catalog_version: catalogVersion,
      provider_facts_json: JSON.stringify(facts),
      legal_rules_json: rules,
      source_receipts_json: sources,
      created_at: "2026-11-01T02:00:00.000Z",
    });

    expect(snapshot).toEqual({
      catalogVersion,
      providerFacts: facts,
      legalRules: rules,
      sources: [receipt],
      createdAt: new Date("2026-11-01T02:00:00.000Z"),
    });
  });

  it("rejects malformed, stale-checksum, or invalid-date snapshots", () => {
    const row = {
      catalog_version: "b".repeat(64),
      provider_facts_json: [],
      legal_rules_json: [],
      source_receipts_json: [receipt],
      created_at: new Date("2026-11-01T02:00:00.000Z"),
    };
    expect(parseSnapshot(row)).toBeNull();
    expect(parseSnapshot({ ...row, catalog_version: "not-a-hash" })).toBeNull();
    expect(parseSnapshot({ ...row, created_at: "not-a-date" })).toBeNull();
    expect(parseSnapshot({ ...row, legal_rules_json: "{}" })).toBeNull();
  });
});
