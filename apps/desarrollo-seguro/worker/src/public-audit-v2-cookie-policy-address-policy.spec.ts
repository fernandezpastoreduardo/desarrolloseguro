import { describe, expect, it } from "vitest";
import {
  isNonPublicIpAddress,
  isNonPublicIpv4,
  isNonPublicIpv6,
} from "./public-audit-v2-cookie-policy-address-policy.js";

describe("direcciones no públicas", () => {
  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.0.0.8",
    "192.168.1.1",
    "198.18.0.1",
    "224.0.0.1",
    "240.0.0.1",
  ])("clasifica la IPv4 %s como no pública", (address) => {
    expect(isNonPublicIpv4(address)).toBe(true);
  });

  it.each(["8.8.8.8", "93.184.216.34", "172.32.0.1", "100.128.0.1"])(
    "clasifica la IPv4 %s como pública",
    (address) => {
      expect(isNonPublicIpv4(address)).toBe(false);
    },
  );

  it.each(["::", "::1", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "2001:db8::1", "::ffff:127.0.0.1", "::ffff:169.254.169.254"])(
    "clasifica la IPv6 %s como no pública",
    (address) => {
      expect(isNonPublicIpv6(address)).toBe(true);
    },
  );

  it.each(["2001:4860:4860::8888", "2606:4700::1111", "::ffff:8.8.8.8"])(
    "clasifica la IPv6 %s como pública",
    (address) => {
      expect(isNonPublicIpv6(address)).toBe(false);
    },
  );

  it("trata como no pública cualquier texto que no sea IP", () => {
    expect(isNonPublicIpAddress("example.com")).toBe(true);
    expect(isNonPublicIpAddress("")).toBe(true);
  });
});
