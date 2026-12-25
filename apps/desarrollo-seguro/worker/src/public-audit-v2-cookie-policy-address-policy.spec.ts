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
    "192.0.2.1",
    "198.51.100.1",
    "203.0.113.1",
  ])("clasifica la IPv4 %s como no pública", (address) => {
    expect(isNonPublicIpv4(address)).toBe(true);
  });

  it.each(["8.8.8.8", "93.184.216.34", "172.32.0.1", "100.128.0.1"])(
    "clasifica la IPv4 %s como pública",
    (address) => {
      expect(isNonPublicIpv4(address)).toBe(false);
    },
  );

  it.each(["::", "::1", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "2001:db8::1", "::ffff:127.0.0.1", "::ffff:169.254.169.254", "64:ff9b::8.8.8.8", "64:ff9b::1", "64:ff9b:1::1", "64:ff9b:1:ffff::8", "2002:7f00:1::", "2002:a9fe:a9fe::1", "2002:c000:201::1", "2002:cb00:7100::1", "2002:cb00:7100:0:0:0:0:1", "2002:0:0:0:0:0:0:1"])(
    "clasifica la IPv6 %s como no pública",
    (address) => {
      expect(isNonPublicIpv6(address)).toBe(true);
    },
  );

  it.each(["2001:4860:4860::8888", "2606:4700::1111", "::ffff:8.8.8.8", "2002:0808:0808::1", "2002:0808:0808:0:0:0:0:1"])(
    "clasifica la IPv6 %s como pública",
    (address) => {
      expect(isNonPublicIpv6(address)).toBe(false);
    },
  );

  it.each([
    "::127.0.0.1",
    "::10.0.0.1",
    "::169.254.169.254",
    "100::1",
    "100::8.8.8.8",
    "100:0:0:0:ffff::1",
    "2001:0:0a00:0001:0:0:f7f7:f7f7",
    "2001:0:0808:0808:0:0:f5ff:fffe",
  ])("clasifica la IPv6 %s como no pública (::/96, 100::/64 y Teredo)", (address) => {
    expect(isNonPublicIpv6(address)).toBe(true);
  });

  it.each(["::808:808", "2001:0:0808:0808:0:0:f7f7:f7f7"])(
    "clasifica la IPv6 %s como pública cuando su IPv4 embebida es pública",
    (address) => {
      expect(isNonPublicIpv6(address)).toBe(false);
    },
  );

  it("bloquea 6to4 por su IPv4 embebida, no por el prefijo completo", () => {
    expect(isNonPublicIpv6("2002:0808:0808::1")).toBe(false);
    expect(isNonPublicIpv6("2002:0a00:0001::1")).toBe(true);
  });

  it("trata como no pública cualquier texto que no sea IP", () => {
    expect(isNonPublicIpAddress("example.com")).toBe(true);
    expect(isNonPublicIpAddress("")).toBe(true);
  });

  it("clasifica los límites de cada rango reservado", () => {
    expect(isNonPublicIpv4("100.127.255.255")).toBe(true);
    expect(isNonPublicIpv4("100.128.0.0")).toBe(false);
    expect(isNonPublicIpv4("172.31.255.255")).toBe(true);
    expect(isNonPublicIpv4("172.32.0.0")).toBe(false);
    expect(isNonPublicIpv4("198.19.255.255")).toBe(true);
    expect(isNonPublicIpv4("198.20.0.0")).toBe(false);
    expect(isNonPublicIpv4("255.255.255.255")).toBe(true);
  });

  it("clasifica IPv4 embebidas en IPv6 con tramo decimal final", () => {
    expect(isNonPublicIpv6("::ffff:10.0.0.1")).toBe(true);
    expect(isNonPublicIpv6("::ffff:8.8.8.8")).toBe(false);
    expect(isNonPublicIpv6("64:ff9b::8.8.8.8")).toBe(true);
  });
});

describe("IPv6 fuera del espacio público", () => {
  // Se admite solo 2000::/3 (unicast global) menos sus bloques especiales: lo no asignado no es público.
  it.each([
    "fec0::1", // site-local (en desuso)
    "::ffff:0:127.0.0.1", // IPv4-translated (SIIT)
    "::ffff:0:a9fe:a9fe",
    "5f00::1", // SRv6 SID
    "4000::1", // sin asignar
    "2001:2::1", // benchmark
    "2001:10::1", // ORCHID
    "3fff::1", // documentación
  ])("clasifica la IPv6 %s como no pública", (address) => {
    expect(isNonPublicIpv6(address)).toBe(true);
  });

  it("clasifica 192.88.99.0/24 (anycast de retransmisión 6to4) como no pública", () => {
    expect(isNonPublicIpv4("192.88.99.1")).toBe(true);
    expect(isNonPublicIpv4("192.88.100.1")).toBe(false);
  });
});
