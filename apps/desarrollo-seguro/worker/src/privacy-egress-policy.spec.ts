import { describe, expect, it } from "vitest";
import {
  authorizePrivacyTarget,
  isPublicIpv4,
  resolvePublicCapturePinnedIpv4WithObservationV1,
  resolvePinnedPublicIpv4,
} from "./privacy-egress-policy.js";

describe("privacy egress policy", () => {
  it("accepts only public HTTP(S) host targets on web ports", () => {
    expect(authorizePrivacyTarget("https://www.example.net/path?x=1").hostname).toBe("www.example.net");
    expect(authorizePrivacyTarget("http://example.net:80/").port).toBe(80);
    expect(() => authorizePrivacyTarget("ftp://example.net/")).toThrow("privacy_target_scheme_blocked");
    expect(() => authorizePrivacyTarget("https://example.net:8443/")).toThrow("privacy_target_port_blocked");
    expect(() => authorizePrivacyTarget("https://user:pass@example.net/")).toThrow("privacy_target_invalid");
    expect(() => authorizePrivacyTarget("https://127.0.0.1/")).toThrow("privacy_target_hostname_blocked");
    expect(() => authorizePrivacyTarget("https://service.local/")).toThrow("privacy_target_hostname_blocked");
  });

  it("blocks private, special-use and non-IPv4 destinations", () => {
    for (const address of [
      "0.0.0.0", "10.1.2.3", "100.64.0.1", "127.0.0.1", "169.254.169.254",
      "172.16.0.1", "192.0.2.1", "192.168.1.1", "198.18.0.1", "203.0.113.10",
      "224.0.0.1", "240.0.0.1", "::1", "not-an-ip",
    ]) {
      expect(isPublicIpv4(address), address).toBe(false);
    }
    expect(isPublicIpv4("1.1.1.1")).toBe(true);
    expect(isPublicIpv4("8.8.8.8")).toBe(true);
  });

  it("pins one public IPv4 address from a single DNS resolution", async () => {
    const lookups: string[] = [];
    await expect(resolvePinnedPublicIpv4("example.net", async (hostname) => {
      lookups.push(hostname);
      return [{ address: "8.8.8.8", family: 4 }, { address: "2001:4860:4860::8888", family: 6 }];
    })).resolves.toBe("8.8.8.8");
    expect(lookups).toEqual(["example.net"]);
  });

  it("rejects mixed public/private DNS answers to prevent rebinding", async () => {
    await expect(resolvePinnedPublicIpv4("rebind.example.net", async () => [
      { address: "8.8.8.8", family: 4 },
      { address: "169.254.169.254", family: 4 },
    ])).rejects.toThrow("privacy_dns_address_blocked");
  });

  it("rejects IPv6-only answers until IPv6 egress can be independently contained", async () => {
    await expect(resolvePinnedPublicIpv4("ipv6-only.example.net", async () => [
      { address: "2001:4860:4860::8888", family: 6 },
    ])).rejects.toThrow("privacy_dns_address_blocked");
  });

  describe("public capture DNS observation", () => {
    it("uses one A lookup, authorizes by the existing IPv4 rule and keeps the address out of observation", async () => {
      let lookups = 0;
      const result = await resolvePublicCapturePinnedIpv4WithObservationV1("capture.example.net", async () => {
        lookups += 1;
        return [{ address: "8.8.8.8", family: 4 }, { address: "1.1.1.1", family: 4 }];
      });

      expect(lookups).toBe(1);
      expect(result.connection).toEqual({ status: "authorized", address: "8.8.8.8" });
      expect(result.observation).toEqual({
        status: "resolved",
        aRecordCount: 2,
        aaaaRecordCount: 0,
        addressClass: "all_public",
        authorization: "authorized",
      });
      expect(JSON.stringify(result.observation)).not.toContain("8.8.8.8");
    });

    it("does not classify AAAA answers as public while preserving the IPv4 connection decision", async () => {
      const result = await resolvePublicCapturePinnedIpv4WithObservationV1("dual-stack.example.net", async () => [
        { address: "8.8.8.8", family: 4 },
        { address: "2001:4860:4860::8888", family: 6 },
      ]);

      expect(result.connection).toEqual({ status: "authorized", address: "8.8.8.8" });
      expect(result.observation).toEqual({
        status: "resolved",
        aRecordCount: 1,
        aaaaRecordCount: 1,
        addressClass: "unknown",
        authorization: "authorized",
      });
    });

    it("blocks AAAA-only answers while reporting their classification as unknown", async () => {
      const result = await resolvePublicCapturePinnedIpv4WithObservationV1("ipv6-only.example.net", async () => [
        { address: "2001:4860:4860::8888", family: 6 },
      ]);

      expect(result.connection).toEqual({ status: "blocked", causeCode: "privacy_dns_address_blocked" });
      expect(result.observation).toEqual({
        status: "resolved",
        aRecordCount: 0,
        aaaaRecordCount: 1,
        addressClass: "unknown",
        authorization: "blocked",
      });
    });

    it("reports a known non-public A answer without changing the existing blocked decision", async () => {
      const result = await resolvePublicCapturePinnedIpv4WithObservationV1("mixed.example.net", async () => [
        { address: "8.8.8.8", family: 4 },
        { address: "169.254.169.254", family: 4 },
      ]);

      expect(result.connection).toEqual({ status: "blocked", causeCode: "privacy_dns_address_blocked" });
      expect(result.observation).toEqual({
        status: "resolved",
        aRecordCount: 2,
        aaaaRecordCount: 0,
        addressClass: "contains_non_public",
        authorization: "blocked",
      });
      expect(JSON.stringify(result.observation)).not.toContain("169.254.169.254");
    });

    it("returns a sanitized resolver failure without exposing the underlying error", async () => {
      const result = await resolvePublicCapturePinnedIpv4WithObservationV1("unavailable.example.net", async () => {
        throw new Error("dns provider failure with 192.0.2.44");
      });

      expect(result).toEqual({
        connection: { status: "failed", causeCode: "privacy_dns_lookup_failed" },
        observation: {
          status: "resolution_failed",
          aRecordCount: null,
          aaaaRecordCount: null,
          addressClass: "unknown",
          authorization: "unknown",
        },
      });
      expect(JSON.stringify(result)).not.toContain("192.0.2.44");
      expect(JSON.stringify(result)).not.toContain("dns provider failure");
    });

    it("omits an oversized observation while keeping the existing IPv4 connection decision", async () => {
      const answers = [
        ...Array.from({ length: 32 }, (_, index) => ({ address: `8.8.8.${index + 1}`, family: 4 })),
        { address: "169.254.169.254", family: 4 },
      ];
      const result = await resolvePublicCapturePinnedIpv4WithObservationV1("large.example.net", async () => answers);

      expect(result.connection).toEqual({ status: "blocked", causeCode: "privacy_dns_address_blocked" });
      expect(result.observation).toEqual({ status: "incomplete", causeCode: "dns_observation_limit_exceeded" });
    });

    it("omits an answer with an unsupported family without changing the existing IPv4 decision", async () => {
      const result = await resolvePublicCapturePinnedIpv4WithObservationV1("unknown-family.example.net", async () => [
        { address: "8.8.8.8", family: 4 },
        { address: "203.0.113.24", family: 8 },
      ]);

      expect(result.connection).toEqual({ status: "authorized", address: "8.8.8.8" });
      expect(result.observation).toEqual({ status: "incomplete", causeCode: "dns_metadata_unavailable" });
      expect(JSON.stringify(result.observation)).not.toContain("203.0.113.24");
    });

    it("does not perform a second lookup to produce the observation", async () => {
      let lookups = 0;
      await resolvePublicCapturePinnedIpv4WithObservationV1("single.example.net", async () => {
        lookups += 1;
        return [{ address: "8.8.4.4", family: 4 }];
      });
      expect(lookups).toBe(1);
    });
  });
});
