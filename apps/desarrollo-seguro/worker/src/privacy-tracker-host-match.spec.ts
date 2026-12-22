import { describe, expect, it } from "vitest";
import { classifyTrackerHost } from "./privacy-tracker-catalog.js";
import { PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-curated-v1.js";
import {
  findDomainSuffixMatch,
  hostBelongsToDomain,
  normalizeCookieDomain,
  normalizeTrackerHostname,
} from "./privacy-tracker-host-match.js";

describe("normalizeTrackerHostname", () => {
  it("lowercases, trims and removes one trailing dot", () => {
    expect(normalizeTrackerHostname("  API.Tracker.COM. ")).toBe("api.tracker.com");
  });

  it("rejects non-string, empty, oversized and malformed hostnames without throwing", () => {
    const hostile: unknown[] = [
      undefined,
      null,
      42,
      {},
      [],
      "",
      "   ",
      ".",
      "a..b",
      "tracker.com/path",
      "tracker.com:443",
      "[::1]",
      "exa mple.com",
      "a".repeat(254),
    ];
    for (const value of hostile) {
      expect(normalizeTrackerHostname(value)).toBeNull();
    }
  });
});

describe("normalizeCookieDomain", () => {
  it("removes the leading dot of RFC 6265 domains", () => {
    expect(normalizeCookieDomain(".Example.com")).toBe("example.com");
  });

  it("rejects non-string values", () => {
    expect(normalizeCookieDomain(undefined)).toBeNull();
    expect(normalizeCookieDomain(7)).toBeNull();
  });
});

describe("findDomainSuffixMatch", () => {
  const domains: ReadonlySet<string> = new Set(["tracker.com", "deep.example.org"]);

  it("matches subdomains of a registered domain with a label boundary", () => {
    expect(findDomainSuffixMatch("api.tracker.com", domains)).toBe("tracker.com");
    expect(findDomainSuffixMatch("a.b.tracker.com", domains)).toBe("tracker.com");
    expect(findDomainSuffixMatch("tracker.com", domains)).toBe("tracker.com");
  });

  it("does not match a label that merely ends with the domain", () => {
    expect(findDomainSuffixMatch("nottracker.com", domains)).toBeNull();
    expect(findDomainSuffixMatch("tracker.com.evil.net", domains)).toBeNull();
  });

  it("returns the most specific registered domain", () => {
    const nested: ReadonlySet<string> = new Set(["example.org", "deep.example.org"]);
    expect(findDomainSuffixMatch("x.deep.example.org", nested)).toBe("deep.example.org");
  });
});

describe("hostBelongsToDomain", () => {
  it("accepts the domain itself and its subdomains only", () => {
    expect(hostBelongsToDomain("clarity.ms", "clarity.ms")).toBe(true);
    expect(hostBelongsToDomain("c.clarity.ms", "clarity.ms")).toBe(true);
    expect(hostBelongsToDomain("noclarity.ms", "clarity.ms")).toBe(false);
  });
});

describe("regresión: una IP no coincide con ningún dominio del catálogo real", () => {
  const curatedDomains: ReadonlySet<string> = new Set(
    PRIVACY_TRACKER_CURATED_V1.flatMap((entry) => entry.hostnames.map((host) => host.toLowerCase())),
  );

  it.each(["10.0.0.1", "0.0.1", "0.1", "1", "192.168.1.10"])(
    "«%s» no coincide por sufijo con ningún dominio curado (sufijos numéricos incluidos)",
    (ip) => {
      expect(findDomainSuffixMatch(ip, curatedDomains)).toBeNull();
    },
  );

  it.each(["10.0.0.1", "192.168.1.10"])("«%s» no se reconoce como rastreador por el catálogo", (ip) => {
    expect(classifyTrackerHost(ip).recognized).toBe(false);
  });
});
