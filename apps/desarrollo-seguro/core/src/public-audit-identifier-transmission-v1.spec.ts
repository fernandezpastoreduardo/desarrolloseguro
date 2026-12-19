import { describe, expect, it } from "vitest";
import {
  isIdentifierProofAllowedV1,
  parsePublicAuditIdentifierTransmissionV1,
} from "./public-audit-identifier-transmission-v1.js";

describe("public audit identifier transmission v1 (C3b-1)", () => {
  it("accepts each status with the proofs its state allows, in providerId order", () => {
    expect(parsePublicAuditIdentifierTransmissionV1({
      status: "measured",
      providers: [{ providerId: "alpha-ads", proof: "both" }, { providerId: "beta-metrics", proof: "repeated" }],
    })).toEqual({
      status: "measured",
      completedProofs: ["stored", "repeated"],
      providers: [{ providerId: "alpha-ads", proof: "both" }, { providerId: "beta-metrics", proof: "repeated" }],
    });
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_budget", providers: [{ providerId: "alpha-ads", proof: "stored" }] }).status)
      .toBe("not_measured_budget");
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_failed", providers: [{ providerId: "alpha-ads", proof: "repeated" }] }).status)
      .toBe("not_measured_failed");
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers: [] }))
      .toEqual({ status: "measured", completedProofs: ["stored", "repeated"], providers: [] });
  });

  it("publishes stored-only completion: a stored proof stays valid while repeated is not measured", () => {
    expect(parsePublicAuditIdentifierTransmissionV1({
      status: "not_measured_budget", completedProofs: ["stored"], providers: [{ providerId: "alpha-ads", proof: "stored" }],
    })).toEqual({ status: "not_measured_budget", completedProofs: ["stored"], providers: [{ providerId: "alpha-ads", proof: "stored" }] });
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_budget", completedProofs: [], providers: [] }))
      .toEqual({ status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(parsePublicAuditIdentifierTransmissionV1({
      status: "not_measured_failed", completedProofs: ["repeated"], providers: [{ providerId: "alpha-ads", proof: "repeated" }],
    }).completedProofs).toEqual(["repeated"]);
  });

  it("rejects a proof that its completed proofs do not confirm, and a measured status without stored completion", () => {
    expect(() => parsePublicAuditIdentifierTransmissionV1({
      status: "not_measured_budget", completedProofs: [], providers: [{ providerId: "alpha-ads", proof: "stored" }],
    })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({
      status: "not_measured_budget", completedProofs: ["stored"], providers: [{ providerId: "alpha-ads", proof: "both" }],
    })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "measured", completedProofs: ["repeated"], providers: [] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_failed", completedProofs: ["repeated", "stored"], providers: [] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_budget", completedProofs: ["stored", "repeated"], providers: [] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_budget", completedProofs: ["stored", "stored"], providers: [] })).toThrow();
  });

  it("derives completedProofs from legacy payloads without the field, conservatively", () => {
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers: [] }).completedProofs).toEqual(["stored", "repeated"]);
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_budget", providers: [{ providerId: "alpha-ads", proof: "stored" }] }).completedProofs)
      .toEqual(["stored"]);
    expect(parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_budget", providers: [] }).completedProofs).toEqual([]);
  });

  it("rejects proofs that the completed proofs do not confirm", () => {
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_failed", completedProofs: ["stored"], providers: [{ providerId: "alpha-ads", proof: "both" }] })).toThrow();
    expect(isIdentifierProofAllowedV1(["stored"], "stored")).toBe(true);
    expect(isIdentifierProofAllowedV1(["stored"], "both")).toBe(false);
    expect(isIdentifierProofAllowedV1(["repeated"], "stored")).toBe(false);
    expect(isIdentifierProofAllowedV1(["stored", "repeated"], "both")).toBe(true);
  });

  it("rejects statuses outside the published set, including the reserved disabled state", () => {
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "not_measured_disabled", providers: [] })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "unknown", providers: [] })).toThrow();
  });

  it("rejects extra keys, non-canonical provider identifiers, duplicates and unsorted providers", () => {
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers: [], value: "x" })).toThrow();
    expect(() => parsePublicAuditIdentifierTransmissionV1({ status: "measured", providers: [], completedProofs: ["stored", "repeated"], value: "x" })).toThrow();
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
