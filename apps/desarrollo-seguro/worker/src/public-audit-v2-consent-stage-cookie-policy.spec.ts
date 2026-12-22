import { describe, expect, it } from "vitest";
import type { PassiveCookiePolicyResult } from "./public-audit-v2-cookie-policy-passive-record.js";
import { consentStageCookiePolicyOf } from "./public-audit-v2-consent-stage-cookie-policy.js";

const KEY = { name: "_ga", domain: "example.org" };
const READ: PassiveCookiePolicyResult = {
  status: "read",
  source: { priority: 1, cmpId: null, tieBreak: false, otherCandidatesCount: 0 },
  declarations: [{ name: "_ga", category: "analytics" }],
  declaredCount: 1,
  textSha256: "a".repeat(64),
} as PassiveCookiePolicyResult;

describe("consentStageCookiePolicyOf", () => {
  it("maps a disabled reading to disabled", () => {
    expect(consentStageCookiePolicyOf({ status: "disabled" })).toEqual({ state: "disabled" });
  });

  it("maps a missing policy link to not_located", () => {
    expect(consentStageCookiePolicyOf({ status: "not_read", reason: "not_found" })).toEqual({ state: "not_located" });
  });

  it("maps a located policy that could not be read to located_unread, for every other reason", () => {
    for (const reason of ["inaccessible", "not_interpretable", "too_large", "read_limit_exceeded"] as const) {
      expect(consentStageCookiePolicyOf({ status: "not_read", reason })).toEqual({ state: "located_unread" });
    }
  });

  it("declares a key declared with an R1 category as declared_tracking", () => {
    const observation = consentStageCookiePolicyOf(READ);
    expect(observation.state).toBe("read");
    if (observation.state !== "read") return;
    expect(observation.declarationOf(KEY)).toBe("declared_tracking");
  });

  it("declares any other key as undeclared, including a technical one that R1 does not record (decision B)", () => {
    const observation = consentStageCookiePolicyOf(READ);
    if (observation.state !== "read") throw new Error("expected read");
    expect(observation.declarationOf({ name: "PHPSESSID", domain: "example.org" })).toBe("undeclared");
  });

  it("matches the name exactly, not by domain or case", () => {
    const observation = consentStageCookiePolicyOf(READ);
    if (observation.state !== "read") throw new Error("expected read");
    expect(observation.declarationOf({ name: "_GA", domain: "example.org" })).toBe("undeclared");
  });

  it("a read policy with no declarations makes every key undeclared", () => {
    const observation = consentStageCookiePolicyOf({ ...READ, declarations: [], declaredCount: 0 } as PassiveCookiePolicyResult);
    if (observation.state !== "read") throw new Error("expected read");
    expect(observation.declarationOf(KEY)).toBe("undeclared");
  });
});
