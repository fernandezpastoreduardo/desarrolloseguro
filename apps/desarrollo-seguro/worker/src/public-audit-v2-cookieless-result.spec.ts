import { describe, expect, it } from "vitest";
import { buildCookielessIdentifier } from "./public-audit-v2-cookieless-result.js";
import { storedProofFromReload } from "./public-audit-v2-cookieless-stored-proof.js";

const stored = (providers: Record<string, string[]>) => ({
  status: "completed" as const, providerIds: Object.keys(providers), fingerprintsByProvider: providers,
});
const repeated = (providers: Record<string, string[]>) => ({
  status: "completed" as const, providerIds: Object.keys(providers), fingerprintsByProvider: providers,
});
const NONE = { status: "completed" as const, providerIds: [], fingerprintsByProvider: {} };

describe("buildCookielessIdentifier", () => {
  it("publishes `both` only when one and the same fingerprint satisfies stored and repeated", () => {
    expect(buildCookielessIdentifier(stored({ hotjar: ["fp-1"] }), repeated({ hotjar: ["fp-1"], "meta-pixel": ["fp-9"] }))).toEqual({
      status: "measured",
      completedProofs: ["stored", "repeated"],
      providers: [
        { providerId: "hotjar", proof: "both" },
        { providerId: "meta-pixel", proof: "repeated" },
      ],
    });
  });

  it("publishes `stored` when stored and repeated hold on different fingerprints of the same provider, never `both`", () => {
    expect(buildCookielessIdentifier(stored({ hotjar: ["fp-stored"] }), repeated({ hotjar: ["fp-repeated"] }))).toEqual({
      status: "measured",
      completedProofs: ["stored", "repeated"],
      providers: [{ providerId: "hotjar", proof: "stored" }],
    });
  });

  it("publishes `repeated` when only the repeat test proves the provider", () => {
    expect(buildCookielessIdentifier(NONE, repeated({ hotjar: ["fp-1"] }))).toEqual({
      status: "measured",
      completedProofs: ["stored", "repeated"],
      providers: [{ providerId: "hotjar", proof: "repeated" }],
    });
  });

  it("is measured when the repeat test completes without providers, and keeps the stored provider", () => {
    expect(buildCookielessIdentifier(stored({ "google-analytics": ["fp-1"] }), NONE)).toEqual({
      status: "measured",
      completedProofs: ["stored", "repeated"],
      providers: [{ providerId: "google-analytics", proof: "stored" }],
    });
  });

  it("keeps the stored proofs as not_measured_budget when the repeat test runs out of budget", () => {
    expect(buildCookielessIdentifier(stored({ hotjar: ["fp-1"] }), { status: "budget" })).toEqual({
      status: "not_measured_budget",
      completedProofs: ["stored"],
      providers: [{ providerId: "hotjar", proof: "stored" }],
    });
  });

  it("is not_measured_budget when the reload never ran for the stored test, and keeps the repeated proofs", () => {
    const identifier = buildCookielessIdentifier(
      { status: "budget" },
      { status: "completed", providerIds: ["hotjar"], fingerprintsByProvider: { hotjar: ["fp-repeat"] } },
    );

    expect(identifier).toEqual({ status: "not_measured_budget", completedProofs: ["repeated"], providers: [{ providerId: "hotjar", proof: "repeated" }] });
  });

  it("has no providers with not_measured_budget when nothing was proven, and records a completed stored test with no providers", () => {
    expect(buildCookielessIdentifier(NONE, { status: "budget" })).toEqual({ status: "not_measured_budget", completedProofs: ["stored"], providers: [] });
    expect(buildCookielessIdentifier({ status: "budget" }, { status: "budget" })).toEqual({ status: "not_measured_budget", completedProofs: [], providers: [] });
  });

  it("keeps repeated proofs as not_measured_failed when the stored test failed", () => {
    expect(buildCookielessIdentifier({ status: "failed" }, repeated({ hotjar: ["fp-1"] }))).toEqual({
      status: "not_measured_failed",
      completedProofs: ["repeated"],
      providers: [{ providerId: "hotjar", proof: "repeated" }],
    });
  });

  it("gives a real failure precedence over an exhausted budget", () => {
    expect(buildCookielessIdentifier({ status: "failed" }, { status: "budget" })).toEqual({ status: "not_measured_failed", completedProofs: [], providers: [] });
    expect(buildCookielessIdentifier(NONE, { status: "failed" })).toEqual({ status: "not_measured_failed", completedProofs: ["stored"], providers: [] });
  });

  it("sorts providers by identifier without duplicates", () => {
    const result = buildCookielessIdentifier(
      stored({ "meta-pixel": ["fp-1"], hotjar: ["fp-2"] }),
      repeated({ hotjar: ["fp-3"], "linkedin-insight": ["fp-4"] }),
    );
    expect(result.providers.map((provider) => provider.providerId)).toEqual(["hotjar", "linkedin-insight", "meta-pixel"]);
  });
});

describe("prototype-safe providerId lookup", () => {
  it("does not inherit fingerprints for providerIds that name Object.prototype members", () => {
    const identifier = buildCookielessIdentifier(stored({ constructor: ["fp-own"] }), { status: "budget" });
    expect(identifier).toEqual({
      status: "not_measured_budget",
      completedProofs: ["stored"],
      providers: [{ providerId: "constructor", proof: "stored" }],
    });
  });

  it("keeps a `__proto__` providerId as an own key in the stored proof and in the published identifier", () => {
    const reloaded = new Map([["__proto__", ["fp-own"]], ["toString", ["fp-other"]]]);
    const outcome = storedProofFromReload(["fp-own", "fp-other"], reloaded);
    expect(outcome).toMatchObject({ status: "completed", providerIds: ["__proto__", "toString"] });
    const identifier = buildCookielessIdentifier(outcome, { status: "budget" });
    expect(identifier.providers).toEqual([
      { providerId: "__proto__", proof: "stored" },
      { providerId: "toString", proof: "stored" },
    ]);
  });
});
