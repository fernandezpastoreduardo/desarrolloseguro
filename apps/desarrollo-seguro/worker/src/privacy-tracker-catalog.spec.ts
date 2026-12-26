import { describe, expect, it } from "vitest";
import { createPrivacyTrackerCatalog, classifyTrackerCookie, classifyTrackerHost, PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-catalog.js";
import type { PrivacyTrackerCuratedEntry } from "./privacy-tracker-catalog-types.js";
import { createPrivacyTrackerSeed, createPrivacyTrackerSeedV1, parseSeedDomains } from "./privacy-tracker-seed.js";
import { PRIVACY_TRACKER_SEED_V1_DOMAINS } from "./privacy-tracker-seed-v1-data.js";

const SYNTHETIC_CURATED: readonly PrivacyTrackerCuratedEntry[] = [
  {
    providerId: "synthetic-ads",
    provider: "Synthetic Ads",
    category: "advertising",
    hostnames: ["ads.example.net"],
    cookieNames: ["_sad", "_sad_prefix*"],
    firstPartyNames: ["_sad"],
    sourceUrl: "https://example.net/docs",
    sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  },
];

describe("curated tracker data v1", () => {
  it("contains between 15 and 35 providers with unique ids", () => {
    expect(PRIVACY_TRACKER_CURATED_V1.length).toBeGreaterThanOrEqual(15);
    expect(PRIVACY_TRACKER_CURATED_V1.length).toBeLessThanOrEqual(35);
    const ids = PRIVACY_TRACKER_CURATED_V1.map((entry) => entry.providerId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has official https sources, the review date and normalized hostnames", () => {
    for (const entry of PRIVACY_TRACKER_CURATED_V1) {
      expect(entry.sourceUrl.startsWith("https://")).toBe(true);
      expect(["2026-12-16", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-25"]).toContain(entry.sourceVerifiedAt);
      // Una entrada solo de primera parte (sin host de proveedor) debe declarar al menos un nombre de primera parte.
      expect(entry.hostnames.length > 0 || entry.firstPartyNames.length > 0, entry.providerId).toBe(true);
      for (const hostname of entry.hostnames) {
        expect(hostname).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
      }
    }
  });

  it("only marks as first-party names that are also declared cookie names", () => {
    for (const entry of PRIVACY_TRACKER_CURATED_V1) {
      for (const name of entry.firstPartyNames) {
        expect(entry.cookieNames).toContain(name);
      }
    }
  });
});

describe("classifyTrackerHost", () => {
  const seedDomain = parseSeedDomains(PRIVACY_TRACKER_SEED_V1_DOMAINS).values().next().value as string;

  it("recognizes a curated provider with its category", () => {
    expect(classifyTrackerHost("www.google-analytics.com")).toEqual({
      recognized: true,
      origin: "curated",
      providerId: "google-analytics",
      provider: "Google Analytics",
      category: "analytics",
      matchedDomain: "google-analytics.com",
    });
  });

  it("gives curated classification priority over the seed", () => {
    const catalog = createPrivacyTrackerCatalog(
      SYNTHETIC_CURATED,
      createPrivacyTrackerSeed(new Set(["ads.example.net", "example.net"])),
    );
    expect(catalog.classifyTrackerHost("x.ads.example.net")).toMatchObject({
      origin: "curated", providerId: "synthetic-ads", provider: "Synthetic Ads", category: "advertising",
    });
    expect(catalog.classifyTrackerHost("other.example.net")).toEqual({
      recognized: true,
      origin: "seed",
      providerId: null,
      provider: null,
      category: "unclassified_tracker",
      matchedDomain: "example.net",
    });
  });

  it("classifies a seed-only host as unclassified_tracker", () => {
    expect(classifyTrackerHost(`sub.${seedDomain}`)).toEqual({
      recognized: true,
      origin: "seed",
      providerId: null,
      provider: null,
      category: "unclassified_tracker",
      matchedDomain: seedDomain,
    });
  });

  it("does not recognize a host outside curated and seed lists", () => {
    const notRecognized = { recognized: false, origin: null, providerId: null, provider: null, category: null, matchedDomain: null };
    expect(classifyTrackerHost("not-a-tracker.invalid")).toEqual(notRecognized);
    expect(classifyTrackerHost("nottracker-google-analytics.com")).toEqual(notRecognized);
  });

  it("never throws for hostile or non-string input", () => {
    for (const value of [undefined, null, 3, {}, "", "a..b", "x/y", "[::1]"]) {
      expect(classifyTrackerHost(value)).toMatchObject({ recognized: false, origin: null });
    }
  });

  it("keeps curated hostnames when combined with the real seed", () => {
    const catalog = createPrivacyTrackerCatalog(SYNTHETIC_CURATED, createPrivacyTrackerSeedV1());
    expect(catalog.classifyTrackerHost("ads.example.net")).toMatchObject({ origin: "curated" });
  });

  it("does not attribute Meta Pixel to the social-plugin domain www.facebook.com, only to its pixel hosts", () => {
    expect(classifyTrackerHost("www.facebook.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerHost("connect.facebook.net")).toMatchObject({ recognized: true, providerId: "meta-pixel" });
  });

  it("gives two curated providers with the same visible name distinct identifiers from the matched host", () => {
    const catalog = createPrivacyTrackerCatalog(
      [
        { providerId: "acme-analytics", provider: "Acme", category: "analytics", hostnames: ["a.acme-one.example"], cookieNames: [], firstPartyNames: [], sourceUrl: "https://example.net/a", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null },
        { providerId: "acme-advertising", provider: "Acme", category: "advertising", hostnames: ["b.acme-two.example"], cookieNames: [], firstPartyNames: [], sourceUrl: "https://example.net/b", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null },
      ],
      createPrivacyTrackerSeed(new Set()),
    );
    expect(catalog.classifyTrackerHost("b.acme-two.example")).toMatchObject({ providerId: "acme-advertising", provider: "Acme" });
    expect(catalog.classifyTrackerHost("a.acme-one.example")).toMatchObject({ providerId: "acme-analytics", provider: "Acme" });
  });
});

describe("classifyTrackerCookie", () => {
  it("recognizes a curated prefix cookie on a provider domain", () => {
    const catalog = createPrivacyTrackerCatalog(SYNTHETIC_CURATED, createPrivacyTrackerSeedV1());
    expect(catalog.classifyTrackerCookie("_sad_prefix_1", "ads.example.net")).toEqual({
      recognized: true,
      providerId: "synthetic-ads",
      provider: "Synthetic Ads",
      category: "advertising",
      basis: "provider_domain",
    });
  });

  it("recognizes a provider cookie with its own domain from the curated list", () => {
    expect(classifyTrackerCookie("CLID", ".clarity.ms")).toMatchObject({
      recognized: true,
      providerId: "microsoft-clarity",
      category: "heatmap",
      basis: "provider_domain",
    });
  });

  it("recognizes every third-party cookie that Microsoft documents for Clarity, only on its domain", () => {
    for (const name of ["MUID", "ANONCHK", "MR", "SM"]) {
      expect(classifyTrackerCookie(name, ".c.clarity.ms")).toMatchObject({
        recognized: true,
        providerId: "microsoft-clarity",
        category: "heatmap",
        basis: "provider_domain",
      });
      expect(classifyTrackerCookie(name, ".bing.com")).toMatchObject({ recognized: false });
      expect(classifyTrackerCookie(name, "example.com", "example.com")).toMatchObject({ recognized: false });
    }
  });

  it("recognizes the Clarity tab key (_cltk, sessionStorage) on the audited site", () => {
    expect(classifyTrackerCookie("_cltk", "shop.example.com", "shop.example.com")).toMatchObject({
      recognized: true,
      providerId: "microsoft-clarity",
      basis: "first_party_site",
    });
    expect(classifyTrackerCookie("_cltk", "other.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("does not recognize Matomo cookie names on the site domain, since self-hosted Matomo uses the same names", () => {
    expect(classifyTrackerCookie("_pk_id.1.abcd", ".example.com", "shop.example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_pk_id.1.abcd", "matomo.cloud")).toMatchObject({ recognized: true, providerId: "matomo-cloud" });
  });

  it("recognizes a first-party name only with the site domain", () => {
    expect(classifyTrackerCookie("_clck", "example.com", "example.com")).toMatchObject({
      recognized: true,
      providerId: "microsoft-clarity",
      basis: "first_party_site",
    });
    expect(classifyTrackerCookie("_clck", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_clck", "other.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("accepts a parent cookie domain for the site but never a bare TLD", () => {
    expect(classifyTrackerCookie("_clck", ".example.com", "shop.example.com")).toMatchObject({
      recognized: true,
      basis: "first_party_site",
    });
    expect(classifyTrackerCookie("_clck", "com", "example.com")).toMatchObject({ recognized: false });
  });

  it("does not recognize an unknown name or a name in a different case", () => {
    expect(classifyTrackerCookie("session_id", "clarity.ms")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("clid", ".clarity.ms")).toMatchObject({ recognized: false });
  });

  it("does not treat a non-first-party name as first-party", () => {
    expect(classifyTrackerCookie("CLID", "example.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("does not recognize a provider name on a domain that merely ends with the provider domain", () => {
    expect(classifyTrackerCookie("CLID", "noclarity.ms")).toMatchObject({ recognized: false });
  });

  it("never throws for hostile input", () => {
    const cases: Array<[unknown, unknown, unknown]> = [
      [undefined, undefined, undefined],
      [null, "clarity.ms", null],
      ["", "clarity.ms", undefined],
      ["CLID", "", undefined],
      ["CLID", 9, undefined],
      ["_clck", "example.com", "a..b"],
    ];
    for (const [name, domain, site] of cases) {
      expect(classifyTrackerCookie(name, domain, site)).toMatchObject({ recognized: false, basis: null });
    }
  });
});

describe("seed and curated composition", () => {
  it("exposes the seed version through the default seed factory", () => {
    expect(createPrivacyTrackerSeedV1().version).toBe("privacy-tracker-seed-v1");
  });
});

describe("classifyTrackerCookie edge cases", () => {
  it("does not recognize a cookie name for a provider whose cookie list is empty", () => {
    expect(classifyTrackerCookie("twclid", ".ads-twitter.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("twclid", "example.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("recognizes the GA4 first-party cookies documented officially, only with the audited site hostname", () => {
    expect(classifyTrackerCookie("_ga", ".example.com", "www.example.com")).toMatchObject({
      recognized: true,
      providerId: "google-analytics",
      category: "analytics",
      basis: "first_party_site",
    });
    expect(classifyTrackerCookie("_ga_4ZW5GCS16C", "example.com", "example.com")).toMatchObject({ recognized: true, providerId: "google-analytics" });
    expect(classifyTrackerCookie("_ga", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_gid", "example.com", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_gat", "example.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("recognizes first-party names that the provider documents officially, only with the audited site hostname", () => {
    expect(classifyTrackerCookie("_fbp", "example.com", "example.com")).toMatchObject({ recognized: true, providerId: "meta-pixel" });
    expect(classifyTrackerCookie("_ttp", "example.com", "example.com")).toMatchObject({ recognized: true, providerId: "tiktok-pixel" });
    expect(classifyTrackerCookie("ttcsid_ABC123", "example.com", "example.com")).toMatchObject({ recognized: true, providerId: "tiktok-pixel" });
    expect(classifyTrackerCookie("_fbp", "example.com")).toMatchObject({ recognized: false });
  });

  it("recognizes Hotjar hosts and its first-party Tracking Code cookies only with the audited site hostname", () => {
    expect(classifyTrackerHost("static.hotjar.com")).toMatchObject({ recognized: true, providerId: "hotjar", category: "heatmap" });
    expect(classifyTrackerHost("metrics.hotjar.io")).toMatchObject({ recognized: true, providerId: "hotjar" });
    expect(classifyTrackerCookie("_hjSessionUser_123456", ".example.com", "www.example.com")).toMatchObject({
      recognized: true,
      providerId: "hotjar",
      basis: "first_party_site",
    });
    expect(classifyTrackerCookie("_hjTLDTest", "example.com", "example.com")).toMatchObject({ recognized: true, providerId: "hotjar" });
    expect(classifyTrackerCookie("_hjSessionUser_123456", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_hjUnknownName", "example.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("recognizes only the X Pixel hosts documented officially, not X embeds or link shortener", () => {
    expect(classifyTrackerHost("static.ads-twitter.com")).toMatchObject({ recognized: true, providerId: "x-pixel", category: "advertising" });
    expect(classifyTrackerHost("analytics.twitter.com")).toMatchObject({ recognized: true, providerId: "x-pixel" });
    expect(classifyTrackerHost("ads-api.twitter.com")).toMatchObject({ recognized: true, providerId: "x-pixel" });
    expect(classifyTrackerHost("platform.twitter.com")).not.toMatchObject({ providerId: "x-pixel" });
    expect(classifyTrackerHost("t.co")).not.toMatchObject({ providerId: "x-pixel" });
  });

  it("matches a prefix pattern only from its full prefix", () => {
    const catalog = createPrivacyTrackerCatalog(SYNTHETIC_CURATED, createPrivacyTrackerSeedV1());
    expect(catalog.classifyTrackerCookie("_sad_prefix", "ads.example.net")).toMatchObject({ recognized: true });
    expect(catalog.classifyTrackerCookie("_sad_prefi", "ads.example.net")).toMatchObject({ recognized: false });
    expect(catalog.classifyTrackerCookie("_sa", "ads.example.net")).toMatchObject({ recognized: false });
  });

  it("normalizes a first-party site host and cookie domain with a trailing dot before comparing", () => {
    expect(classifyTrackerCookie("_clck", "example.com.", "EXAMPLE.com.")).toMatchObject({
      recognized: true,
      basis: "first_party_site",
    });
  });
});

describe("curated social-network providers (2026-12-21)", () => {
  const SOCIAL_IDS = ["linkedin-social", "tiktok-social", "youtube-embed", "sharethis"];

  it("registers the social entries with category social and verified review date", () => {
    for (const id of SOCIAL_IDS) {
      const entry = PRIVACY_TRACKER_CURATED_V1.find((item) => item.providerId === id);
      expect(entry, id).toBeDefined();
      expect(entry?.category).toBe("social");
      expect(entry?.sourceVerifiedAt).toBe("2026-12-21");
    }
  });

  it("LinkedIn: recognizes its identity cookies on its domain and keeps Insight Tag hosts separate", () => {
    expect(classifyTrackerHost("www.linkedin.com")).toMatchObject({ recognized: true, providerId: "linkedin-social", category: "social" });
    expect(classifyTrackerHost("px.ads.linkedin.com")).toMatchObject({ providerId: "linkedin-insight", category: "advertising" });
    expect(classifyTrackerCookie("bcookie", ".linkedin.com")).toEqual({
      recognized: true, providerId: "linkedin-social", provider: "LinkedIn", category: "social", basis: "provider_domain",
    });
    expect(classifyTrackerCookie("lidc", ".www.linkedin.com")).toMatchObject({ recognized: true, providerId: "linkedin-social" });
    expect(classifyTrackerCookie("bscookie", ".www.linkedin.com")).toMatchObject({ recognized: true, providerId: "linkedin-social" });
  });

  it("LinkedIn: does not recognize its preference cookie, case variants, or foreign domains", () => {
    expect(classifyTrackerCookie("lang", ".linkedin.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("BCOOKIE", ".linkedin.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("bcookie", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("bcookie", "example.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("TikTok: recognizes ttwid on its domain, keeps ttp pending, keeps the pixel host and excludes functional cookies", () => {
    expect(classifyTrackerHost("www.tiktok.com")).toMatchObject({ recognized: true, providerId: "tiktok-social", category: "social" });
    expect(classifyTrackerHost("analytics.tiktok.com")).toMatchObject({ providerId: "tiktok-pixel", category: "advertising" });
    expect(classifyTrackerCookie("ttwid", ".tiktok.com")).toMatchObject({ recognized: true, providerId: "tiktok-social", basis: "provider_domain" });
    // `ttp` queda pendiente de verificación de fuente: no clasifica (dictamen n.º 13, 5.b; dictamen n.º 15, 8.3).
    expect(classifyTrackerCookie("ttp", ".tiktok.com")).toMatchObject({ recognized: false });
    expect(PRIVACY_TRACKER_CURATED_V1.find((item) => item.providerId === "tiktok-social")?.pendingVerificationCookieNames).toEqual(["ttp"]);
    expect(classifyTrackerCookie("sid_tt", ".tiktok.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("locale", ".tiktok.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("ttwid", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("ttp", "example.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("YouTube: recognizes its analytics and personalization cookies on youtube.com only", () => {
    expect(classifyTrackerHost("www.youtube.com")).toMatchObject({ recognized: true, providerId: "youtube-embed", category: "social" });
    expect(classifyTrackerCookie("VISITOR_INFO1_LIVE", ".youtube.com")).toMatchObject({ recognized: true, providerId: "youtube-embed" });
    expect(classifyTrackerCookie("__Secure-YENID", ".youtube.com")).toMatchObject({ recognized: true, providerId: "youtube-embed" });
    expect(classifyTrackerCookie("__Secure-ROLLOUT_TOKEN", ".youtube.com")).toMatchObject({ recognized: true, providerId: "youtube-embed" });
    expect(classifyTrackerCookie("VISITOR_INFO1_LIVE", "example.com")).toMatchObject({ recognized: false });
  });

  it("YouTube: does not recognize functional, antispam or unlinked Google cookies", () => {
    for (const name of ["PREF", "YSC", "__Secure-YEC", "AEC", "__Secure-YNID", "NID", "CONSENT"]) {
      expect(classifyTrackerCookie(name, ".youtube.com"), name).toMatchObject({ recognized: false });
    }
  });

  it("ShareThis: recognizes _stid and _stidv on its domain, not the undocumented __stid", () => {
    expect(classifyTrackerHost("www.sharethis.com")).toMatchObject({ recognized: true, providerId: "sharethis", category: "social" });
    expect(classifyTrackerCookie("_stid", ".sharethis.com")).toMatchObject({ recognized: true, providerId: "sharethis" });
    expect(classifyTrackerCookie("_stidv", ".sharethis.com")).toMatchObject({ recognized: true, providerId: "sharethis" });
    expect(classifyTrackerCookie("__stid", ".sharethis.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_stid", "example.com")).toMatchObject({ recognized: false });
  });
});

describe("curated Pinterest cookies (2026-12-21)", () => {
  it("recognizes _pin_unauth as first-party on the site and _pinterest_ct_ua on the tag domain", () => {
    expect(classifyTrackerCookie("_pin_unauth", "example.com", "example.com")).toEqual({
      recognized: true, providerId: "pinterest-tag", provider: "Pinterest Tag", category: "advertising", basis: "first_party_site",
    });
    expect(classifyTrackerCookie("_pinterest_ct_ua", ".ct.pinterest.com")).toEqual({
      recognized: true, providerId: "pinterest-tag", provider: "Pinterest Tag", category: "advertising", basis: "provider_domain",
    });
  });

  it("does not recognize the third-party copy as first-party, nor the undocumented Pinterest cookies", () => {
    expect(classifyTrackerCookie("_pinterest_ct_ua", "example.com", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_pin_unauth", ".pinterest.com")).toMatchObject({ recognized: false });
    for (const name of ["_routing_id", "_pinterest_sess", "_fbc", "personalization_id"]) {
      expect(classifyTrackerCookie(name, ".ct.pinterest.com", "example.com"), name).toMatchObject({ recognized: false });
    }
  });

  it("records the official reference, purpose and one-year duration for Pinterest", () => {
    const entry = PRIVACY_TRACKER_CURATED_V1.find((item) => item.providerId === "pinterest-tag");
    expect(entry).toMatchObject({
      referenceProvider: "Pinterest",
      referencePurpose: "advertising",
      referenceDuration: "1 año",
      sourceUrl: "https://help.pinterest.com/en/business/article/pinterest-tag-parameters-and-cookies",
      sourceVerifiedAt: "2026-12-21",
    });
  });
});

describe("advertising cookies _epik and _derived_epik (dictamen 14, 9.2, decision 2026-12-23)", () => {
  const EPIK_NAMES = ["_epik", "_derived_epik"];

  it("recognizes _epik and _derived_epik only as first-party cookies of the audited site", () => {
    for (const name of EPIK_NAMES) {
      expect(classifyTrackerCookie(name, "example.com", "example.com"), name).toEqual({
        recognized: true, providerId: "pinterest-epik", provider: "Pinterest Tag", category: "advertising", basis: "first_party_site",
      });
    }
  });

  it("does not recognize them on Pinterest domains or other domains, with or without the audited site", () => {
    for (const name of EPIK_NAMES) {
      for (const domain of [".ct.pinterest.com", ".pinterest.com", "www.pinterest.com", ".epik.com", "other.example.org"]) {
        expect(classifyTrackerCookie(name, domain), `${name} ${domain}`).toMatchObject({ recognized: false });
        expect(classifyTrackerCookie(name, domain, "example.com"), `${name} ${domain} site`).toMatchObject({ recognized: false });
      }
    }
  });

  it("does not treat partial, suffixed or differently cased names as _epik", () => {
    expect(classifyTrackerCookie("_epi", "example.com", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("epik", "example.com", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_epik_x", "example.com", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_EPIK", "example.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("carries the Pinterest reference, 1 year and the help page verified on 2026-12-23, without host", () => {
    const entry = PRIVACY_TRACKER_CURATED_V1.find((item) => item.providerId === "pinterest-epik");
    expect(entry).toMatchObject({
      hostnames: [],
      cookieNames: EPIK_NAMES,
      firstPartyNames: EPIK_NAMES,
      category: "advertising",
      referenceProvider: "Pinterest",
      referencePurpose: "advertising",
      referenceDuration: "1 año",
      sourceVerifiedAt: "2026-12-23",
    });
  });

  it("recognizes _pin_aem (2026-12-22) only as first-party cookie of the audited site, never on Pinterest domains", () => {
    expect(classifyTrackerCookie("_pin_aem", "example.com", "example.com")).toEqual({
      recognized: true, providerId: "pinterest-enhanced-match", provider: "Pinterest Tag", category: "advertising", basis: "first_party_site",
    });
    expect(classifyTrackerCookie("_pin_aem", ".ct.pinterest.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_pin_aem", ".pinterest.com", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_pin_aem", "other.example.org", "example.com")).toMatchObject({ recognized: false });
    const entry = PRIVACY_TRACKER_CURATED_V1.find((item) => item.providerId === "pinterest-enhanced-match");
    expect(entry).toMatchObject({ hostnames: [], referencePurpose: "advertising", referenceDuration: "1 año" });
  });

  it("keeps _pinterest_ct_ua recognized only on ct.pinterest.com, as the dictamen 14 restriction requires", () => {
    expect(classifyTrackerCookie("_pinterest_ct_ua", ".ct.pinterest.com")).toMatchObject({ recognized: true, basis: "provider_domain" });
    expect(classifyTrackerCookie("_pinterest_ct_ua", ".pinterest.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_pinterest_ct_ua", "www.pinterest.com")).toMatchObject({ recognized: false });
  });

  it("TikTok Pixel: _ttp is third-party on .tiktok.com through a cookie-domain list separate from the host list (dictamen 22, 3)", () => {
    expect(classifyTrackerCookie("_ttp", ".tiktok.com")).toEqual({
      recognized: true, providerId: "tiktok-pixel", provider: "TikTok Pixel", category: "advertising", basis: "provider_domain",
    });
    expect(classifyTrackerCookie("_ttp", "example.com", "example.com")).toMatchObject({ recognized: true, basis: "first_party_site" });
    expect(classifyTrackerCookie("_ttp", "example.com")).toMatchObject({ recognized: false });
    // El host de la página de TikTok sigue siendo de la red social: el dominio de cookie no altera la clasificación de hosts.
    expect(classifyTrackerHost("www.tiktok.com")).toMatchObject({ providerId: "tiktok-social" });
    expect(classifyTrackerHost("analytics.tiktok.com")).toMatchObject({ providerId: "tiktok-pixel" });
    const entry = PRIVACY_TRACKER_CURATED_V1.find((item) => item.providerId === "tiktok-pixel");
    expect(entry).toMatchObject({ hostnames: ["analytics.tiktok.com"], cookieDomains: ["tiktok.com"] });
  });

  it("keeps ttp inert on .tiktok.com and on advertiser sites after the _ttp change (dictamen 22, 3)", () => {
    expect(classifyTrackerCookie("ttp", ".tiktok.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("ttp", "example.com", "example.com")).toMatchObject({ recognized: false });
  });

  it("does not extend _ttp to ttp: ttp stays inert while _ttp keeps its own entry (dictamen 15, 8.2 and 8.3)", () => {
    expect(classifyTrackerCookie("ttp", ".analytics.tiktok.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("ttp", "example.com", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_ttp", ".analytics.tiktok.com")).toMatchObject({ recognized: true, providerId: "tiktok-pixel" });
  });
});
