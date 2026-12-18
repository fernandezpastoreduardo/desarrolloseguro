import { describe, expect, it } from "vitest";
import { buildCookielessIdentifier } from "./public-audit-v2-cookieless-result.js";

describe("buildCookielessIdentifier", () => {
  it("is measured with the proof `both` when both tests complete and a provider satisfies both", () => {
    expect(buildCookielessIdentifier(
      { status: "completed", providerIds: ["hotjar"] },
      { status: "completed", providerIds: ["hotjar", "meta-pixel"] },
    )).toEqual({
      status: "measured",
      providers: [
        { providerId: "hotjar", proof: "both" },
        { providerId: "meta-pixel", proof: "repeated" },
      ],
    });
  });

  it("is measured with `stored` only when the repeat test completes without providers", () => {
    expect(buildCookielessIdentifier({ status: "completed", providerIds: ["google-analytics"] }, { status: "completed", providerIds: [] })).toEqual({
      status: "measured",
      providers: [{ providerId: "google-analytics", proof: "stored" }],
    });
  });

  it("keeps the stored proofs as not_measured_budget when the repeat test runs out of budget", () => {
    expect(buildCookielessIdentifier({ status: "completed", providerIds: ["hotjar"] }, { status: "budget" })).toEqual({
      status: "not_measured_budget",
      providers: [{ providerId: "hotjar", proof: "stored" }],
    });
  });

  it("has no providers with not_measured_budget when nothing was proven", () => {
    expect(buildCookielessIdentifier({ status: "completed", providerIds: [] }, { status: "budget" })).toEqual({
      status: "not_measured_budget",
      providers: [],
    });
  });

  it("keeps repeated proofs as not_measured_failed when the stored test failed", () => {
    expect(buildCookielessIdentifier({ status: "failed" }, { status: "completed", providerIds: ["hotjar"] })).toEqual({
      status: "not_measured_failed",
      providers: [{ providerId: "hotjar", proof: "repeated" }],
    });
  });

  it("gives a real failure precedence over an exhausted budget", () => {
    expect(buildCookielessIdentifier({ status: "failed" }, { status: "budget" })).toEqual({ status: "not_measured_failed", providers: [] });
    expect(buildCookielessIdentifier({ status: "completed", providerIds: [] }, { status: "failed" })).toEqual({ status: "not_measured_failed", providers: [] });
  });

  it("sorts providers by identifier without duplicates", () => {
    const result = buildCookielessIdentifier(
      { status: "completed", providerIds: ["meta-pixel", "hotjar"] },
      { status: "completed", providerIds: ["hotjar", "linkedin-insight"] },
    );
    expect(result.providers.map((provider) => provider.providerId)).toEqual(["hotjar", "linkedin-insight", "meta-pixel"]);
  });
});
