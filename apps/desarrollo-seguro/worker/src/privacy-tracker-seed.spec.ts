import { describe, expect, it } from "vitest";
import { PRIVACY_TRACKER_SEED_V1_DOMAINS } from "./privacy-tracker-seed-v1-data.js";
import { createPrivacyTrackerSeed, createPrivacyTrackerSeedV1, parseSeedDomains } from "./privacy-tracker-seed.js";

describe("privacy tracker seed v1 data", () => {
  it("contains more than 1000 domains without duplicates", () => {
    const lines = PRIVACY_TRACKER_SEED_V1_DOMAINS.split("\n").filter((line) => line.length > 0);
    const unique = parseSeedDomains(PRIVACY_TRACKER_SEED_V1_DOMAINS);
    expect(unique.size).toBeGreaterThan(1000);
    expect(lines.length).toBe(unique.size);
  });

  it("contains only normalized domains", () => {
    // Una sola aserción sobre las líneas no válidas: una expect por cada una de ~144 000 líneas supera el timeout bajo carga.
    const invalid = PRIVACY_TRACKER_SEED_V1_DOMAINS.split("\n").filter(
      (value) => value.length > 0 && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(value),
    );
    expect(invalid).toEqual([]);
  });
});

describe("createPrivacyTrackerSeed", () => {
  const seed = createPrivacyTrackerSeed(new Set(["tracker.com"]));

  it("matches the registered domain and its subdomains", () => {
    expect(seed.matchHost("tracker.com")).toEqual({ matched: true, matchedDomain: "tracker.com" });
    expect(seed.matchHost("api.tracker.com")).toEqual({ matched: true, matchedDomain: "tracker.com" });
  });

  it("does not match a host whose label only ends with the domain", () => {
    expect(seed.matchHost("nottracker.com")).toEqual({ matched: false, matchedDomain: null });
  });

  it("normalizes case and trailing dot", () => {
    expect(seed.matchHost("API.TRACKER.COM.")).toEqual({ matched: true, matchedDomain: "tracker.com" });
  });

  it("never throws and returns no match for hostile or invalid input", () => {
    const hostile: unknown[] = [undefined, null, 1, {}, [], "", " ", "a..tracker.com", "tracker.com/x", "tracker.com:80"];
    for (const value of hostile) {
      expect(() => seed.matchHost(value as string)).not.toThrow();
      expect(seed.matchHost(value as string)).toEqual({ matched: false, matchedDomain: null });
    }
  });
});

describe("createPrivacyTrackerSeedV1", () => {
  const seed = createPrivacyTrackerSeedV1();
  const firstDomain = parseSeedDomains(PRIVACY_TRACKER_SEED_V1_DOMAINS).values().next().value as string;

  it("exposes the v1 version identifier", () => {
    expect(seed.version).toBe("privacy-tracker-seed-v1");
  });

  it("matches a real seed entry through a subdomain", () => {
    expect(seed.matchHost(`sub.${firstDomain}`)).toEqual({ matched: true, matchedDomain: firstDomain });
  });

  it("does not match an unrelated reserved domain", () => {
    expect(seed.matchHost("not-a-tracker.invalid")).toEqual({ matched: false, matchedDomain: null });
  });
});
