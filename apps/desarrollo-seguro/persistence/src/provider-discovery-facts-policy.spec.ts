import { describe, expect, it } from "vitest";
import {
  createDiscoveredProvider,
  mergeDiscoveredProvider,
} from "./provider-discovery-facts-policy.js";
import type { ProviderCatalogSourceReceipt } from "./provider-catalog-snapshot.js";
import type { ProviderDiscoveryInput } from "./provider-discovery-input-policy.js";

const firstDocument: NonNullable<ProviderDiscoveryInput["officialDocuments"][number]> = {
  documentId: "mail-vendor-privacy",
  kind: "privacy",
  title: "Privacy notice",
  url: "https://mail-vendor.io/privacy",
  discoveryMethod: "audited_site_link",
  status: "fetched",
  sha256: "a".repeat(64),
  checkedAt: "2026-11-24T03:01:00.000Z",
  documentedFacts: [{ factId: "provider_receives_personal_data", value: true, excerpt: "Email address is received." }],
};

const firstInput: ProviderDiscoveryInput = {
  providerId: "mail-vendor",
  displayName: "Mail Vendor",
  aliases: ["Mail Vendor"],
  products: ["Transactional email"],
  evidence: {
    kind: "observed_destination",
    sourceId: "home-page",
    title: "Privacy notice",
    url: "https://audited-site.io/privacy",
    capturedAt: "2026-11-24T03:00:00.000Z",
    excerpt: "The page sends a request to mail-vendor.io.",
    destinationHostname: "mail-vendor.io",
  },
  officialDocuments: [firstDocument],
};

const firstReceipt: ProviderCatalogSourceReceipt = {
  providerId: "mail-vendor",
  documentId: firstDocument.documentId,
  title: firstDocument.title,
  url: firstDocument.url,
  status: "fetched",
  sha256: firstDocument.sha256,
  checkedAt: firstDocument.checkedAt,
};

describe("provider discovery facts policy", () => {
  it("projects a newly discovered provider without persisting discovery-only document fields", () => {
    const result = createDiscoveredProvider(firstInput);
    expect(result.documentationStatus).toBe("located");
    expect(result.changed).toBe(true);
    expect(result.providerFact).toMatchObject({
      providerId: "mail-vendor",
      documentationStatus: "located",
      documentedFacts: [{ documentId: "mail-vendor-privacy", factId: "provider_receives_personal_data", value: true }],
    });
    expect(result.providerFact.officialDocuments).toEqual([{
      documentId: firstDocument.documentId,
      kind: "privacy",
      title: firstDocument.title,
      url: firstDocument.url,
      reviewedAt: "2026-11-24",
    }]);
    expect((result.providerFact.officialDocuments as Array<Record<string, unknown>>)[0])
      .not.toHaveProperty("discoveryMethod");
  });

  it("merges a second evidence item while preserving order and deduplicating values", () => {
    const existing = createDiscoveredProvider(firstInput).providerFact;
    const input: ProviderDiscoveryInput = {
      ...firstInput,
      aliases: ["Mail Vendor", "mail.example"],
      products: ["Transactional email", "Outbound mail"],
      evidence: { ...firstInput.evidence, sourceId: "terms-page", title: "Terms" },
      officialDocuments: [],
    };
    const result = mergeDiscoveredProvider(existing, [firstReceipt], input);
    expect(result.changed).toBe(true);
    expect(result.providerFact.aliases).toEqual(["Mail Vendor", "mail.example"]);
    expect(result.providerFact.products).toEqual(["Transactional email", "Outbound mail"]);
    expect(result.providerFact.discoveryEvidence).toEqual([firstInput.evidence, input.evidence]);
    expect(result.providerFact.documentedFacts).toEqual([
      { documentId: firstDocument.documentId, ...firstDocument.documentedFacts?.[0] },
    ]);
  });

  it("ignores a repeated source's capture timestamp but rejects changed evidence", () => {
    const existing = createDiscoveredProvider(firstInput).providerFact;
    const timestampOnly = { ...firstInput, evidence: { ...firstInput.evidence, capturedAt: "2026-11-25T03:00:00.000Z" } };
    expect(mergeDiscoveredProvider(existing, [firstReceipt], timestampOnly).changed).toBe(false);

    const changedEvidence = { ...timestampOnly, evidence: { ...timestampOnly.evidence, excerpt: "Different evidence." } };
    expect(() => mergeDiscoveredProvider(existing, [firstReceipt], changedEvidence))
      .toThrow("provider_catalog_discovery_evidence_conflict");
  });

  it("rejects conflicting facts, immutable document metadata, and merged-list overflow", () => {
    const existing = createDiscoveredProvider(firstInput).providerFact;
    const conflictingFact = {
      ...firstInput,
      officialDocuments: [{
        ...firstDocument,
        documentedFacts: [{ factId: "provider_receives_personal_data" as const, value: false, excerpt: "No personal data." }],
      }],
    };
    expect(() => mergeDiscoveredProvider(existing, [firstReceipt], conflictingFact))
      .toThrow("provider_catalog_discovery_fact_conflict");

    const changedDocument = {
      ...firstInput,
      officialDocuments: [{ ...firstDocument, title: "Changed title" }],
    };
    expect(() => mergeDiscoveredProvider(existing, [firstReceipt], changedDocument))
      .toThrow("provider_catalog_discovery_document_conflict");

    const tooManyAliases = {
      ...firstInput,
      aliases: Array.from({ length: 20 }, (_, index) => `alias-${index}`),
      evidence: { ...firstInput.evidence, sourceId: "second-page" },
    };
    expect(() => mergeDiscoveredProvider(existing, [firstReceipt], tooManyAliases))
      .toThrow("provider_catalog_discovery_payload_invalid");
  });
});
