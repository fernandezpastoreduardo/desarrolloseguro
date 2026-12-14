import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PublicPolicyClassification } from "./public-policy-classification-contract.js";
import type { PublicPolicyLink } from "./public-policy-link-extractor.js";
import {
  MAX_CLASSIFIED_IDS,
  mergeClassification,
  mergeLegalContextClaims,
  mergeSiteStatements,
  type DeclaredServiceAccumulator,
  type PublicPolicyLegalContextAccumulator,
} from "./public-policy-evidence-assembler.js";

const link: PublicPolicyLink = {
  hostname: "privacy.example.net",
  path: "/privacy",
  kind: "privacy",
};
const capturedAt = new Date("2026-11-30T21:00:00.000Z");

function emptyServices(): DeclaredServiceAccumulator {
  return new Map();
}

function classification(overrides: Partial<PublicPolicyClassification> = {}): PublicPolicyClassification {
  return {
    providerIds: [],
    providersWithPurpose: [],
    purposeIds: [],
    categories: [],
    ...overrides,
  };
}

describe("public policy evidence assembler", () => {
  it("merges normalized identifiers in insertion order and provider purposes", () => {
    const providers = new Set(["existing-provider"]);
    const providersWithPurpose = new Set<string>();
    const purposes = new Set<string>();
    const categories = new Set<string>();
    const services = emptyServices();

    mergeClassification(classification({
      providerIds: ["vendor-example", "vendor-example"],
      providersWithPurpose: ["vendor-example"],
      purposeIds: ["analytics", "analytics"],
      categories: ["analytics", "analytics"],
      declaredServices: [{ providerId: "vendor-example", purposeIds: ["analytics", "analytics"] }],
    }), providers, providersWithPurpose, purposes, categories, services);

    expect([...providers]).toEqual(["existing-provider", "vendor-example"]);
    expect([...providersWithPurpose]).toEqual(["vendor-example"]);
    expect([...purposes]).toEqual(["analytics"]);
    expect([...categories]).toEqual(["analytics"]);
    expect([...services.get("vendor-example")!.purposes]).toEqual(["analytics"]);
  });

  it("rejects malformed classifier metadata and provider purpose claims", () => {
    const accumulators = [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>(), emptyServices()] as const;
    expect(() => mergeClassification(
      classification({ accessDenied: "false" as unknown as boolean }), ...accumulators,
    )).toThrow("public_policy_classification_invalid");
    expect(() => mergeClassification(
      classification({ providerIds: ["vendor-example"], providersWithPurpose: ["other-vendor"] }),
      ...accumulators,
    )).toThrow("public_policy_classification_invalid");
    expect(() => mergeClassification(
      classification({ declaredServices: [{ providerId: "Vendor Name", purposeIds: [] }] }),
      ...accumulators,
    )).toThrow("public_policy_classification_invalid");
  });

  it("accepts up to 30 identifiers and services and rejects the 31st", () => {
    const ids = Array.from({ length: MAX_CLASSIFIED_IDS }, (_, index) => `provider-${String(index).padStart(2, "0")}`);
    const purposes = Array.from({ length: MAX_CLASSIFIED_IDS }, (_, index) => `purpose-${String(index).padStart(2, "0")}`);
    const categories = Array.from({ length: MAX_CLASSIFIED_IDS }, (_, index) => `category-${String(index).padStart(2, "0")}`);
    const services = ids.map((providerId) => ({ providerId, purposeIds: ["analytics"] }));
    const accepted = [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>(), emptyServices()] as const;

    mergeClassification(classification({
      providerIds: ids,
      providersWithPurpose: ids,
      purposeIds: purposes,
      categories,
      declaredServices: services,
    }), ...accepted);
    expect(accepted.map((value) => value.size)).toEqual([MAX_CLASSIFIED_IDS, MAX_CLASSIFIED_IDS, MAX_CLASSIFIED_IDS, MAX_CLASSIFIED_IDS, MAX_CLASSIFIED_IDS]);

    const invalidCases: Array<Partial<PublicPolicyClassification>> = [
      { providerIds: [...ids, "provider-extra"] },
      { providerIds: ids, providersWithPurpose: [...ids, "provider-extra"] },
      { purposeIds: [...purposes, "purpose-extra"] },
      { categories: [...categories, "category-extra"] },
      { declaredServices: [...services, { providerId: "provider-extra", purposeIds: [] }] },
      { declaredServices: [{ providerId: "provider-00", purposeIds: [...purposes, "purpose-extra"] }] },
    ];
    for (const invalid of invalidCases) {
      expect(() => mergeClassification(classification(invalid), ...accepted)).toThrow("public_policy_classification_invalid");
    }
  });

  it("attaches stable sanitized provenance to site statements", () => {
    const services = emptyServices();
    const classificationInput = classification({
      documentTitle: "  Privacy\n Notice  ",
      siteStatements: [{
        providerId: "vendor-example",
        factId: "provider_receives_data",
        value: true,
        basis: "explicit_claim",
        excerpt: "The service receives submitted data.",
      }],
    });

    mergeSiteStatements(classificationInput, link, capturedAt, services);

    const source = services.get("vendor-example")?.siteStatements[0]?.source;
    const expectedId = createHash("sha256")
      .update("https://privacy.example.net/privacy")
      .digest("hex")
      .slice(0, 32);
    expect(source).toMatchObject({
      sourceId: `policy-${expectedId}`,
      version: "public-policy-source-v1",
      title: "Privacy Notice",
      url: "https://privacy.example.net/privacy",
      capturedAt: "2026-11-30T21:00:00.000Z",
      documentKind: "privacy",
      sourceKind: "audited_site",
      excerpt: "The service receives submitted data.",
    });
  });

  it("rejects sensitive or invalid statement excerpts", () => {
    const services = emptyServices();
    expect(() => mergeSiteStatements(classification({
      siteStatements: [{
        providerId: "vendor-example",
        factId: "provider_receives_data",
        value: true,
        basis: "explicit_claim",
        excerpt: "Contact user@example.com for details.",
      }],
    }), link, capturedAt, services)).toThrow("public_policy_classification_invalid");
    expect(services.size).toBe(0);
  });

  it("accepts 29 or 30 site statements and rejects 31", () => {
    for (const count of [29, 30]) {
      const services = emptyServices();
      const statements = Array.from({ length: count }, (_, index) => ({
        providerId: "vendor-example",
        factId: `provider_fact_${String(index).padStart(2, "0")}`,
        value: true,
        basis: "explicit_claim" as const,
        excerpt: `Site statement ${index}.`,
      }));
      mergeSiteStatements(classification({ siteStatements: statements }), link, capturedAt, services);
      expect(services.get("vendor-example")?.siteStatements).toHaveLength(count);
    }

    const tooMany = Array.from({ length: 31 }, (_, index) => ({
      providerId: "vendor-example",
      factId: `provider_fact_${String(index).padStart(2, "0")}`,
      value: true,
      basis: "explicit_claim" as const,
      excerpt: `Site statement ${index}.`,
    }));
    expect(() => mergeSiteStatements(classification({ siteStatements: tooMany }), link, capturedAt, emptyServices()))
      .toThrow("public_policy_classification_invalid");
  });

  it("enforces the global and per-provider site statement caps", () => {
    const perProvider = emptyServices();
    const thirtyForOne = Array.from({ length: 30 }, (_, index) => ({
      providerId: "vendor-one",
      factId: `provider_fact_${String(index).padStart(2, "0")}`,
      value: true,
      basis: "explicit_claim" as const,
      excerpt: `Statement ${index}.`,
    }));
    mergeSiteStatements(classification({ siteStatements: thirtyForOne }), link, capturedAt, perProvider);
    mergeSiteStatements(classification({ siteStatements: [{
      providerId: "vendor-one",
      factId: "provider_fact_extra",
      value: true,
      basis: "explicit_claim",
      excerpt: "One more statement.",
    }] }), link, capturedAt, perProvider);
    expect(perProvider.get("vendor-one")?.siteStatements).toHaveLength(30);

    const global = emptyServices();
    for (const [providerId, start] of [["vendor-one", 0], ["vendor-two", 15]] as const) {
      const statements = Array.from({ length: 15 }, (_, index) => ({
        providerId,
        factId: `provider_fact_${String(start + index).padStart(2, "0")}`,
        value: true,
        basis: "explicit_claim" as const,
        excerpt: `Statement ${start + index}.`,
      }));
      mergeSiteStatements(classification({ siteStatements: statements }), link, capturedAt, global);
    }
    mergeSiteStatements(classification({ siteStatements: [{
      providerId: "vendor-three",
      factId: "provider_fact_extra",
      value: true,
      basis: "explicit_claim",
      excerpt: "The global cap is already full.",
    }] }), link, capturedAt, global);
    expect([...global.values()].reduce((total, service) => total + service.siteStatements.length, 0)).toBe(30);
    expect(global.has("vendor-three")).toBe(false);
  });

  it("preserves existing purposes when a statement exceeds the serialized byte cap", () => {
    const purposes = new Set(Array.from({ length: MAX_CLASSIFIED_IDS }, (_, index) =>
      `purpose-${String(index).padStart(2, "0")}-${"x".repeat(24)}`));
    const services: DeclaredServiceAccumulator = new Map(
      Array.from({ length: MAX_CLASSIFIED_IDS }, (_, index) => [
        `vendor-${String(index).padStart(2, "0")}`,
        { purposes: new Set(purposes), siteStatements: [] },
      ]),
    );

    mergeSiteStatements(classification({
      siteStatements: [{
        providerId: "vendor-00",
        factId: "provider_receives_data",
        value: true,
        basis: "explicit_claim",
        excerpt: "x".repeat(500),
      }],
    }), link, capturedAt, services);

    expect(services.get("vendor-00")?.purposes.size).toBe(MAX_CLASSIFIED_IDS);
    expect(services.get("vendor-00")?.siteStatements).toEqual([]);
  });

  it("removes a conflicting data-origin claim and retains the conflict marker", () => {
    const context: PublicPolicyLegalContextAccumulator = {};
    mergeLegalContextClaims(classification({
      legalContextClaims: [{
        kind: "data_origin",
        value: "obtained_from_subject",
        excerpt: "We collect the data from the subject.",
      }],
    }), link, capturedAt, context);
    expect(context.dataOrigin?.value).toBe("obtained_from_subject");

    mergeLegalContextClaims(classification({
      legalContextClaims: [{
        kind: "data_origin",
        value: "not_obtained_from_subject",
        excerpt: "We receive the data elsewhere.",
      }],
    }), { ...link, path: "/terms" }, capturedAt, context);

    expect(context.dataOrigin).toBeUndefined();
    expect(context.dataOriginConflict).toBe(true);
    mergeLegalContextClaims(classification({
      legalContextClaims: [{
        kind: "data_origin",
        value: "obtained_from_subject",
        excerpt: "Later text repeats the first declaration.",
      }],
    }), link, capturedAt, context);
    expect(context.dataOrigin).toBeUndefined();
  });

  it("limits each legal claim source list to five and rejects malformed claims", () => {
    const context: PublicPolicyLegalContextAccumulator = {};
    for (let index = 0; index < 6; index += 1) {
      mergeLegalContextClaims(classification({
        legalContextClaims: [{
          kind: "audited_entity_is_controller",
          excerpt: `We are the controller ${index}.`,
        }],
      }), { ...link, path: `/privacy-${index}` }, capturedAt, context);
    }
    expect(context.controllerEvidence).toHaveLength(5);
    expect(() => mergeLegalContextClaims(classification({
      legalContextClaims: [{
        kind: "audited_entity_is_controller",
        excerpt: "Call user@example.com.",
      }],
    }), link, capturedAt, context)).toThrow("public_policy_classification_invalid");
  });

  it("accepts up to 30 legal claims and rejects 31", () => {
    const claims = Array.from({ length: 30 }, (_, index) => ({
      kind: "audited_entity_is_controller" as const,
      excerpt: `We are the controller ${index}.`,
    }));
    const context: PublicPolicyLegalContextAccumulator = {};
    mergeLegalContextClaims(classification({ legalContextClaims: claims }), link, capturedAt, context);
    expect(context.controllerEvidence).toHaveLength(5);

    expect(() => mergeLegalContextClaims(classification({ legalContextClaims: [...claims, {
      kind: "audited_entity_is_controller" as const,
      excerpt: "The thirty-first claim.",
    }] }), link, capturedAt, {})).toThrow("public_policy_classification_invalid");
  });

  it("rejects malformed legal claim shapes, keys and values", () => {
    const nullPrototypeClaim = Object.assign(Object.create(null) as Record<string, unknown>, {
      kind: "audited_entity_is_controller",
      excerpt: "We are the controller.",
    });
    const malformedClaims: unknown[] = [
      null,
      "not-an-object",
      [],
      nullPrototypeClaim,
      { kind: "audited_entity_is_controller", excerpt: "We are the controller.", extra: true },
      { kind: "audited_entity_is_controller" },
      { kind: "unknown_claim", excerpt: "A site claim." },
      { kind: "data_origin", value: "unknown_source", excerpt: "We collect data." },
      { kind: "data_origin", value: "obtained_from_subject", excerpt: "Call user@example.com." },
    ];

    for (const claim of malformedClaims) {
      expect(() => mergeLegalContextClaims(classification({
        legalContextClaims: [claim] as unknown as PublicPolicyClassification["legalContextClaims"],
      }), link, capturedAt, {})).toThrow("public_policy_classification_invalid");
    }
  });

  it("caps data-origin and jurisdiction evidence at five sources", () => {
    const context: PublicPolicyLegalContextAccumulator = {};
    for (let index = 0; index < 6; index += 1) {
      mergeLegalContextClaims(classification({
        legalContextClaims: [
          {
            kind: "data_origin",
            value: "obtained_from_subject",
            excerpt: `The data origin is declared on page ${index}.`,
          },
          {
            kind: "aepd_jurisdiction_is_established",
            excerpt: `The AEPD is identified on page ${index}.`,
          },
        ],
      }), { ...link, path: `/page-${index}` }, capturedAt, context);
    }
    expect(context.dataOrigin?.evidence).toHaveLength(5);
    expect(context.jurisdictionEvidence).toHaveLength(5);
  });
});
