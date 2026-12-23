import { describe, expect, it } from "vitest";
import { parseTransportV1HstsPolicyWire } from "./transport-v1-hsts-policy-wire.js";

describe("parseTransportV1HstsPolicyWire (strict HSTS policy on the executor wire)", () => {
  it.each([
    { state: "active", maxAgeSeconds: 31536000, includeSubDomains: true },
    { state: "active", maxAgeSeconds: 0, includeSubDomains: false },
    { state: "not_observed" },
    { state: "not_evaluated" },
  ])("accepts the closed shape %j", (policy) => {
    expect(parseTransportV1HstsPolicyWire(policy)).toEqual(policy);
  });

  it.each([
    ["extra key on active", { state: "active", maxAgeSeconds: 1, includeSubDomains: false, preload: true }],
    ["extra key on not_observed", { state: "not_observed", maxAgeSeconds: 0 }],
    ["missing includeSubDomains", { state: "active", maxAgeSeconds: 1 }],
    ["negative max-age", { state: "active", maxAgeSeconds: -1, includeSubDomains: false }],
    ["fractional max-age", { state: "active", maxAgeSeconds: 1.5, includeSubDomains: false }],
    ["max-age above 32 bits", { state: "active", maxAgeSeconds: 2147483648, includeSubDomains: false }],
    ["string includeSubDomains", { state: "active", maxAgeSeconds: 1, includeSubDomains: "true" }],
    ["unknown state", { state: "observed" }],
    ["null", null],
    ["array", []],
    ["string", "active"],
  ])("rejects %s", (_label, value) => {
    expect(parseTransportV1HstsPolicyWire(value)).toBeNull();
  });
});
