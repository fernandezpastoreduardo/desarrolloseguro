import { normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";
import { describe, expect, it } from "vitest";
import { hostnameFromPastedAddress } from "./public-audit-v2-pasted-address.js";

const audited = (input: string): string => normalizePublicAuditHostname(hostnameFromPastedAddress(input));

describe("hostnameFromPastedAddress", () => {
  it.each([
    ["https://example.com", "example.com"],
    ["http://example.com/", "example.com"],
    ["  HTTPS://WWW.Example.COM/Ruta/Larga  ", "www.example.com"],
    ["example.com/path", "example.com"],
    ["example.com?next=https://other.example", "example.com"],
    ["example.com#@other", "example.com"],
    ["https://example.com:8443/a?b=c#d", "example.com"],
    ["example.com:443", "example.com"],
    ["https://example.com./", "example.com"],
    ["https://bücher.de/%20?q=%41", "xn--bcher-kva.de"],
    ["example.com", "example.com"],
  ])("reduce «%s» a %s", (input, hostname) => {
    expect(audited(input)).toBe(hostname);
  });

  it.each([
    "user@example.com",
    "https://user:secret@example.com/",
    "https://example.com:443@other.org",
    "https://other.org\\@example.com",
    "https://example.com\\path",
    "ftp://example.com",
    "javascript:alert(1)",
    "https:/example.com",
    "https://http://example.com",
    "//example.com",
    "example.com:abc",
    "example.com:65536",
    "example.com /path",
    "exa mple.com",
    "http://127.0.0.1/admin",
    "http://127.1",
    "http://2130706433/",
    "https://[::1]:8080/",
    "2001:db8::1",
    "https://",
    "",
  ])("no debilita la política: rechaza «%s»", (input) => {
    expect(() => audited(input)).toThrow("invalid_hostname");
  });

  it.each(["localhost:3000", "http://localhost/", "https://printer.local/x", "https://app.internal:443"])(
    "sigue reservando «%s»",
    (input) => {
      expect(() => audited(input)).toThrow("hostname_reserved_suffix");
    },
  );

  it("sigue rechazando «%» en el nombre de host", () => {
    expect(() => audited("https://ex%41mple.com/")).toThrow("hostname_percent_encoding");
  });
});
