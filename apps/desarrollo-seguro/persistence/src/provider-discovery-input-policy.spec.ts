import { describe, expect, it } from "vitest";
import { normalizeProviderDiscovery, type ProviderDiscoveryInput } from "./provider-discovery-input-policy.js";

const validInput: ProviderDiscoveryInput = {
  providerId: "mail-vendor",
  displayName: " Mail Vendor ",
  aliases: ["Mail Vendor"],
  products: ["Transactional email"],
  evidence: {
    kind: "observed_destination",
    sourceId: "home-page",
    title: "Privacy policy",
    url: "https://audited-site.io/privacy?session=discard#contact",
    capturedAt: "2026-11-24T03:00:00Z",
    excerpt: "Sent by support@example.com with key_token_abcdefghijklmnop.",
    destinationHostname: "MAIL-VENDOR.IO.",
    destinationPath: "/send?to=user",
  },
  officialDocuments: [{
    documentId: "mail-vendor-privacy",
    kind: "privacy",
    title: "Privacy notice",
    url: "https://mail-vendor.io/privacy?lang=en",
    discoveryMethod: "audited_site_link",
    status: "fetched",
    sha256: "a".repeat(64),
    checkedAt: "2026-11-24T03:01:00Z",
    documentedFacts: [{ factId: "provider_receives_personal_data", value: true, excerpt: "Email address is received." }],
  }],
};

describe("provider discovery input policy", () => {
  it("normalizes public evidence while redacting sensitive text and preserving document URL", () => {
    expect(normalizeProviderDiscovery(validInput)).toEqual({
      ...validInput,
      displayName: "Mail Vendor",
      evidence: {
        ...validInput.evidence,
        title: "Privacy policy",
        url: "https://audited-site.io/privacy",
        capturedAt: "2026-11-24T03:00:00.000Z",
        excerpt: "Sent by [redactado] with [redactado].",
        destinationHostname: "mail-vendor.io",
        destinationPath: "/send",
      },
      officialDocuments: [{
        ...validInput.officialDocuments[0],
        title: "Privacy notice",
        checkedAt: "2026-11-24T03:01:00.000Z",
      }],
    });
  });

  it("rejects unsafe URLs, duplicate document ids, and facts on an unfetched document", () => {
    expect(normalizeProviderDiscovery({
      ...validInput,
      evidence: { ...validInput.evidence, url: "http://audited.example/privacy" },
    })).toBeNull();
    expect(normalizeProviderDiscovery({
      ...validInput,
      officialDocuments: [validInput.officialDocuments[0], validInput.officialDocuments[0]],
    })).toBeNull();
    expect(normalizeProviderDiscovery({
      ...validInput,
      officialDocuments: [{ ...validInput.officialDocuments[0], status: "failed", sha256: null }],
    })).toBeNull();
  });

  it("rejects private destinations and unknown evidence fields", () => {
    expect(normalizeProviderDiscovery({
      ...validInput,
      evidence: { ...validInput.evidence, destinationHostname: "service.local" },
    })).toBeNull();
    expect(normalizeProviderDiscovery({
      ...validInput,
      evidence: { ...validInput.evidence, hidden: true },
    } as ProviderDiscoveryInput)).toBeNull();
  });
});
