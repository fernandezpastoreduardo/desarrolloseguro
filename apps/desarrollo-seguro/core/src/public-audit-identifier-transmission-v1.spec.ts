import { describe, expect, it } from "vitest";
import {
  isIdentifierProofAllowedForStatusV1,
  parsePublicAuditIdentifierTransmissionV1,
} from "./public-audit-identifier-transmission-v1.js";

describe("public audit identifier transmission v1 (C3b-1)", () => {
  it("accepts each status with the proofs its state allows, in providerId order", () => {
    expect(parsePublicAuditIdentifierTransmissionV1({
      status: "measured",
      providers: [{ providerId: "alpha-ads", proof: "both" }, { providerId: "beta-metrics", proof: "repeated" }],
    })).toEqual({
      status: "measured",
      providers: [{ providerId: "alpha-ads", proof: "both" }, { providerId: "beta-metrics", proof: "repeated" }],
    });
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_budget", providers: [{ providerId: "alpha-ads", proof: "stored" }] }).status)
      .toBe("not_measured_budget");
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_failed", providers: [{ providerId: "alpha-ads", proof: "repeated" }] }).status)
      .toBe("not_measured_failed");
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers: [] })).toEqual({ status: "measured", providers: [] });
  });

  it("rejects proofs outside the state table: both outside measured, repeated under budget", () => {
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_budget", providers: [{ providerId: "alpha-ads", proof: "both" }] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_budget", providers: [{ providerId: "alpha-ads", proof: "repeated" }] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_failed", providers: [{ providerId: "alpha-ads", proof: "both" }] })).toThrow();
    expect(isIdentifierProofAllowedForStatusV1("not_measured_budget", "stored")).toBe(true);
    expect(isIdentifierProofAllowedForStatusV1("not_measured_budget", "both")).toBe(false);
  });

  it("rejects statuses outside the published set, including the reserved disabled state", () => {
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_disabled", providers: [] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "unknown", providers: [] })).toThrow();
  });

  it("rejects extra keys, non-canonical provider identifiers, duplicates and unsorted providers", () => {
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers: [], value: "x" })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers: [{ providerId: "alpha-ads", proof: "stored", extra: 1 }] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers: [{ providerId: "Alpha.Ads", proof: "stored" }] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers: [{ providerId: "uid=abc12345", proof: "stored" }] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({
      status: "measured", providers: [{ providerId: "alpha-ads", proof: "stored" }, { providerId: "alpha-ads", proof: "repeated" }],
    })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({
      status: "measured", providers: [{ providerId: "beta-metrics", proof: "stored" }, { providerId: "alpha-ads", proof: "stored" }],
    })).toThrow();
  });

  it("rejects more than 64 providers and non-object inputs", () => {
    const providers = Array.from({ length: 65 }, (_, index) => ({ providerId: `p-${String(index).padStart(3, "0")}`, proof: "stored" }));
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1(null)).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1("measured")).toThrow();
  });
});
