import { describe, expect, it } from "vitest";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import {
  annotateAfterRejectWithRecognition,
  annotateBrowserObservationWithRecognition,
  createDefaultPublicAuditTrackerCatalogV2,
  createPublicAuditTrackerCatalogV2,
  type PublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

const OBSERVED_AT = "2026-12-16T10:00:00.000Z";
const SITE = "example.org";

/** Catálogo sintético: un proveedor con dominio propio y una cookie de primera parte. */
const SYNTHETIC_CATALOG: PublicAuditTrackerCatalogV2 = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-ads",
    provider: "Synthetic Ads",
    category: "advertising",
    hostnames: ["ads.example.net"],
    cookieNames: ["_sad"],
    firstPartyNames: ["_sad"],
    sourceUrl: "https://example.net/docs",
    sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

function observation(overrides: Partial<PublicAuditV2BrowserObservation> = {}): Pick<
  PublicAuditV2BrowserObservation, "observedAt" | "pageLoad" | "cookies" | "webStorage" | "thirdPartyRequests"
> {
  return { observedAt: OBSERVED_AT, pageLoad: "complete", cookies: [], webStorage: [], thirdPartyRequests: [], ...overrides };
}

const cookie = (name: string, domain: string) => ({
  name, domain, secure: true, httpOnly: false, sameSite: "lax" as const, session: true, setBy: "unknown" as const,
});

describe("annotateBrowserObservationWithRecognition", () => {
  it("marks a curated third-party request host with its provider, category and catalog version", () => {
    const result = annotateBrowserObservationWithRecognition(observation({
      thirdPartyRequests: [{
        hostname: "ads.example.net", resourceType: "script", statusCode: 200, outcome: "completed",
        hasIdentifierParam: true,
      }],
    }), SITE, SYNTHETIC_CATALOG);

    expect(result.thirdPartyRequests).toEqual([{
      hostname: "ads.example.net", resourceType: "script", statusCode: 200, outcome: "completed",
      hasIdentifierParam: true, observedAt: OBSERVED_AT,
      recognition: { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-ads", category: "advertising" },
    }]);
  });

  it("marks a seed host as unclassified with no provider", () => {
    const result = annotateBrowserObservationWithRecognition(observation({
      thirdPartyRequests: [{
        hostname: "cdn.seed-tracker.example.com", resourceType: "image", statusCode: null, outcome: "blocked",
        hasIdentifierParam: false,
      }],
    }), SITE, SYNTHETIC_CATALOG);

    expect(result.thirdPartyRequests[0]!.recognition).toEqual({
      catalogVersion: "synthetic-catalog-v1", origin: "seed", providerId: null, category: "unclassified_tracker",
    });
  });

  it("leaves unrecognized third-party hosts with a null recognition", () => {
    const result = annotateBrowserObservationWithRecognition(observation({
      thirdPartyRequests: [{
        hostname: "fonts.unknown-vendor.test", resourceType: "font", statusCode: 200, outcome: "completed",
        hasIdentifierParam: false,
      }],
    }), SITE, SYNTHETIC_CATALOG);

    expect(result.thirdPartyRequests[0]!.recognition).toBeNull();
  });

  it("annotates a cookie of a curated provider domain as recognized and not first-party", () => {
    const result = annotateBrowserObservationWithRecognition(observation({
      cookies: [cookie("_sad", "ads.example.net")],
    }), SITE, SYNTHETIC_CATALOG);

    expect(result.cookies[0]).toMatchObject({
      name: "_sad", domain: "ads.example.net", firstParty: false, observedAt: OBSERVED_AT,
      recognition: { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-ads", category: "advertising" },
    });
  });

  it("annotates a first-party cookie of the site as first-party and recognized only with a declared first-party name", () => {
    const result = annotateBrowserObservationWithRecognition(observation({
      cookies: [cookie("_sad", SITE), cookie("sid", SITE)],
    }), SITE, SYNTHETIC_CATALOG);

    expect(result.cookies[0]).toMatchObject({
      firstParty: true,
      recognition: { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-ads" },
    });
    expect(result.cookies[1]).toMatchObject({ firstParty: true, recognition: null });
  });

  it("treats www. and subdomains of the site as first-party for cookies, and keeps real third parties", () => {
    const result = annotateBrowserObservationWithRecognition(observation({
      cookies: [cookie("sid", `www.${SITE}`), cookie("sid2", `cdnstatic.${SITE}`), cookie("_sad", "ads.example.net")],
    }), SITE, SYNTHETIC_CATALOG);
    expect(result.cookies.map((c) => c.firstParty)).toEqual([true, true, false]);
    expect(result.cookies[2].recognition).toMatchObject({ providerId: "synthetic-ads" });
  });

  it("annotates web storage by its origin host and keeps the key name without recognition when the host is unknown", () => {
    const result = annotateBrowserObservationWithRecognition(observation({
      webStorage: [
        { storageKind: "local_storage", keyName: "consent-state", hostname: SITE },
        { storageKind: "indexed_db", keyName: "tracker-db", hostname: "seed-tracker.example.com" },
      ],
    }), SITE, SYNTHETIC_CATALOG);

    expect(result.webStorage).toEqual([
      { storageKind: "local_storage", keyName: "consent-state", hostname: SITE, recognition: null, observedAt: OBSERVED_AT },
      {
        storageKind: "indexed_db", keyName: "tracker-db", hostname: "seed-tracker.example.com", observedAt: OBSERVED_AT,
        recognition: { catalogVersion: "synthetic-catalog-v1", origin: "seed", providerId: null, category: "unclassified_tracker" },
      },
    ]);
  });

  it("recognizes a Hotjar sessionStorage key by its name on the site origin, as the same name is recognized in a cookie", () => {
    const result = annotateBrowserObservationWithRecognition(observation({
      webStorage: [{ storageKind: "session_storage", keyName: "_hjSessionStorageTest", hostname: SITE }],
      cookies: [cookie("_hjSessionStorageTest", SITE)],
    }), SITE, createDefaultPublicAuditTrackerCatalogV2());

    expect(result.webStorage[0]!.recognition).toEqual({
      catalogVersion: expect.any(String), origin: "curated", providerId: "hotjar", category: "heatmap",
    });
    expect(result.cookies[0]!.recognition).toMatchObject({ origin: "curated", providerId: "hotjar", category: "heatmap" });
  });

  it("keeps a web storage key with an unknown name on the site origin without recognition", () => {
    const result = annotateBrowserObservationWithRecognition(observation({
      webStorage: [{ storageKind: "session_storage", keyName: "_hjSessionStorageTestX", hostname: SITE }],
    }), SITE, createDefaultPublicAuditTrackerCatalogV2());

    expect(result.webStorage[0]!.recognition).toBeNull();
  });

  it("fails closed when a third-party resource type is outside the core contract", () => {
    expect(() => annotateBrowserObservationWithRecognition(observation({
      thirdPartyRequests: [{
        hostname: "ads.example.net", resourceType: "beacon", statusCode: 204, outcome: "completed", hasIdentifierParam: false,
      }],
    }), SITE, SYNTHETIC_CATALOG)).toThrow("public_audit_browser_resource_type_invalid");
  });

  it("derives a stable catalog version from the default curation and seed", () => {
    const first = createDefaultPublicAuditTrackerCatalogV2();
    expect(first.catalogVersion).toMatch(/^privacy-tracker-v1-[0-9a-f]{16}$/u);
    expect(createDefaultPublicAuditTrackerCatalogV2().catalogVersion).toBe(first.catalogVersion);
  });
});

describe("annotateBrowserObservationWithRecognition edge cases", () => {
  const request = (hostname: string) => ({
    hostname, resourceType: "script" as const, statusCode: 200, outcome: "completed" as const, hasIdentifierParam: false,
  });

  it("recognizes a third-party host written in upper case with a trailing dot", () => {
    const result = annotateBrowserObservationWithRecognition(
      observation({ thirdPartyRequests: [request("ADS.Example.NET.")] }), SITE, SYNTHETIC_CATALOG,
    );
    expect(result.thirdPartyRequests[0]?.recognition).toMatchObject({ origin: "curated", providerId: "synthetic-ads" });
  });

  it("does not recognize a host that only ends with a curated domain as a label", () => {
    const result = annotateBrowserObservationWithRecognition(
      observation({ thirdPartyRequests: [request("notads.example.net")] }), SITE, SYNTHETIC_CATALOG,
    );
    expect(result.thirdPartyRequests[0]?.recognition).toBeNull();
  });

  it("does not mark a cookie as first-party when its domain is a sibling of the audited site", () => {
    const result = annotateBrowserObservationWithRecognition(
      observation({ cookies: [{ ...cookie("_sad", "example.org.evil.net"), session: true }] }), SITE, SYNTHETIC_CATALOG,
    );
    expect(result.cookies[0]).toMatchObject({ firstParty: false, recognition: null });
  });

  it("attaches the providerId of the host that matched when two curated entries share a provider name", () => {
    const catalog = createPublicAuditTrackerCatalogV2({
      curated: [
        {
          providerId: "acme-analytics", provider: "Acme", category: "analytics", hostnames: ["a.acme-one.example"],
          cookieNames: [], firstPartyNames: [], sourceUrl: "https://example.net/a", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
        },
        {
          providerId: "acme-advertising", provider: "Acme", category: "advertising", hostnames: ["b.acme-two.example"],
          cookieNames: [], firstPartyNames: [], sourceUrl: "https://example.net/b", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
        },
      ],
      seed: createPrivacyTrackerSeed(new Set()),
      catalogVersion: "synthetic-catalog-v2",
    });
    const result = annotateBrowserObservationWithRecognition(
      observation({ thirdPartyRequests: [request("b.acme-two.example")] }), SITE, catalog,
    );
    expect(result.thirdPartyRequests[0]?.recognition).toMatchObject({ providerId: "acme-advertising", category: "advertising" });
  });
});

describe("annotateBrowserObservationWithRecognition browser load", () => {
  it("publishes browserLoadComplete from pageLoad: complete is true, incomplete is false", () => {
    expect(annotateBrowserObservationWithRecognition(observation({ pageLoad: "complete" }), SITE, SYNTHETIC_CATALOG)
      .browserLoadComplete).toBe(true);
    expect(annotateBrowserObservationWithRecognition(observation({ pageLoad: "incomplete" }), SITE, SYNTHETIC_CATALOG)
      .browserLoadComplete).toBe(false);
  });
});

describe("annotateAfterRejectWithRecognition (paso 2b-ii)", () => {
  const AFTER_REJECT_AT = "2026-12-16T10:00:09.000Z";

  it("annotates the post-click reading with the same rules as before consent, and keeps its own instant", () => {
    const result = annotateAfterRejectWithRecognition({
      status: "applied", observedAt: AFTER_REJECT_AT,
      cookies: [cookie("_sad", "ads.example.net"), cookie("consent", SITE)],
      webStorage: [{ storageKind: "local_storage", keyName: "consent-state", hostname: SITE }],
      thirdPartyRequests: [{
        hostname: "ads.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: false,
      }],
      pageLoad: "complete", pendingRequestCount: 0,
    }, SITE, SYNTHETIC_CATALOG);

    expect(result.browserLoadComplete).toBe(true);
    expect(result.cookies.map(({ name, firstParty, observedAt }) => ({ name, firstParty, observedAt }))).toEqual([
      { name: "_sad", firstParty: false, observedAt: AFTER_REJECT_AT },
      { name: "consent", firstParty: true, observedAt: AFTER_REJECT_AT },
    ]);
    expect(result.cookies[0]!.recognition).toMatchObject({ origin: "curated", providerId: "synthetic-ads", category: "advertising" });
    expect(result.webStorage[0]).toMatchObject({ keyName: "consent-state", observedAt: AFTER_REJECT_AT });
    expect(result.thirdPartyRequests[0]).toMatchObject({ hostname: "ads.example.net", observedAt: AFTER_REJECT_AT });
  });

  it("carries an incomplete post-click load as browserLoadComplete false", () => {
    const result = annotateAfterRejectWithRecognition({
      status: "applied", observedAt: AFTER_REJECT_AT, cookies: [], webStorage: [], thirdPartyRequests: [],
      pageLoad: "incomplete", pendingRequestCount: 2,
    }, SITE, SYNTHETIC_CATALOG);
    expect(result.browserLoadComplete).toBe(false);
  });
});
