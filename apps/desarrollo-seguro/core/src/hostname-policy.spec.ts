import { describe, expect, it } from "vitest";
import { normalizePublicAuditHostname } from "./hostname-policy.js";
import { normalizeHostname } from "./scan-policy.js";

const VALID_HOSTNAMES = [
  "  WWW.Example.COM.  ",
  "mañana.es",
  "%65xample.com",
  `${"a".repeat(63)}.example.com`,
];

const INVALID_HOSTNAMES: unknown[] = [
  "https://example.com",
  "example.com/path",
  "user@example.com",
  "example.com:443",
  "127.0.0.1",
  "127.1",
  "0x7f.1",
  "2130706433",
  "2001:db8::1",
  "localhost",
  "service.local",
  "example.com?next=other.example",
  "example.com#fragment",
  "example.com..",
  "a..example.com",
  "-label.example.com",
  "label-.example.com",
  "under_score.example.com",
  "example.com.localhost",
  "example.example",
  "hidden.onion",
  `${"a".repeat(64)}.example.com`,
  `${"a".repeat(250)}.com`,
  null,
  undefined,
  1,
  {},
  [],
  "",
  "   ",
];

describe("public audit hostname policy parity", () => {
  it.each(VALID_HOSTNAMES)("canonicalizes public hostnames like the shared policy: %s", (hostname) => {
    expect(normalizePublicAuditHostname(hostname)).toBe(normalizeHostname(hostname));
  });

  it.each(INVALID_HOSTNAMES)("rejects invalid input like the shared policy: %s", (hostname) => {
    expect(() => normalizePublicAuditHostname(hostname)).toThrow("invalid_hostname");
    expect(() => normalizeHostname(hostname)).toThrow("invalid_hostname");
  });

  it.each(["127.000.0.1", "999.999.999.999"])(
    "rejects ambiguous numeric host input without changing the shared hostname policy: %s",
    (hostname) => {
      expect(() => normalizePublicAuditHostname(hostname)).toThrow("invalid_hostname");
    },
  );
});
