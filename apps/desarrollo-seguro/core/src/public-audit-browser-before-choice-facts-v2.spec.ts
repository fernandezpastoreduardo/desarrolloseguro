import { describe, expect, it } from "vitest";
import {
  parsePublicAuditBrowserBeforeChoiceFactsV2,
  PUBLIC_AUDIT_BROWSER_BEFORE_CHOICE_MAX_PER_BRANCH_V2,
  type PublicAuditBrowserBeforeChoiceContextV2,
} from "./public-audit-browser-before-choice-facts-v2.js";

const OBSERVED_AT = "2026-12-11T10:00:00.000Z";
const CONTEXT: PublicAuditBrowserBeforeChoiceContextV2 = {
  phase: "before_consent",
  requestedHostname: "example.org",
  factsObservedAt: OBSERVED_AT,
  networkComplete: true,
  browserLoadComplete: true,
};

describe("public audit browser before-choice facts v2", () => {
  it("parses exact cookie, web storage and third-party facts observed before any choice", () => {
    const input = { cookies: [cookie()], webStorage: [storage()], thirdPartyRequests: [thirdParty()] };
    expect(parsePublicAuditBrowserBeforeChoiceFactsV2(input, CONTEXT)).toEqual(input);
  });

  it("accepts empty lists in every phase and requires them empty outside before_consent and rejected", () => {
    const empty = { cookies: [], webStorage: [], thirdPartyRequests: [] };
    for (const phase of ["accepted", "after_withdrawal"] as const) {
      expect(parsePublicAuditBrowserBeforeChoiceFactsV2(empty, { ...CONTEXT, phase })).toEqual(empty);
      expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
        { ...empty, cookies: [cookie()] }, { ...CONTEXT, phase },
      )).toThrow("public_audit_browser_before_choice_facts_v2_invalid");
      expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
        { ...empty, webStorage: [storage()] }, { ...CONTEXT, phase },
      )).toThrow("public_audit_browser_before_choice_facts_v2_invalid");
      expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
        { ...empty, thirdPartyRequests: [thirdParty()] }, { ...CONTEXT, phase },
      )).toThrow("public_audit_browser_before_choice_facts_v2_invalid");
    }
  });

  it("accepts browser facts in the rejected phase when they carry the after_action timestamp", () => {
    const input = { cookies: [cookie()], webStorage: [storage()], thirdPartyRequests: [thirdParty()] };
    expect(parsePublicAuditBrowserBeforeChoiceFactsV2(input, { ...CONTEXT, phase: "rejected" })).toEqual(input);
  });

  it("rejects rejected-phase facts without a known after_action timestamp", () => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [storage()], thirdPartyRequests: [] },
      { ...CONTEXT, phase: "rejected", factsObservedAt: null },
    )).toThrow("public_audit_browser_before_choice_facts_v2_invalid");
  });

  it("rejects rejected-phase facts whose timestamp is not the after_action one", () => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [cookie()], webStorage: [], thirdPartyRequests: [] },
      { ...CONTEXT, phase: "rejected", factsObservedAt: "2026-12-11T10:00:05.000Z" },
    )).toThrow("public_audit_browser_before_choice_facts_v2_invalid");
  });

  it("applies the pending rule per phase: a rejected-phase pending request is invalid when that load is complete", () => {
    const pending = thirdParty({ outcome: "pending", statusCode: null });
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [], thirdPartyRequests: [pending] }, { ...CONTEXT, phase: "rejected", browserLoadComplete: true },
    )).toThrow("public_audit_browser_before_choice_facts_v2_invalid");
    expect(parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [], thirdPartyRequests: [pending] }, { ...CONTEXT, phase: "rejected", browserLoadComplete: false },
    ).thirdPartyRequests).toHaveLength(1);
  });

  it("keeps the before_consent contract unchanged: a rejected-phase rule does not relax it", () => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [], thirdPartyRequests: [] }, { ...CONTEXT, phase: "before_consent", factsObservedAt: null },
    )).not.toThrow();
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [storage()], thirdPartyRequests: [] }, { ...CONTEXT, factsObservedAt: null },
    )).toThrow();
  });

  it.each([
    { cookies: [{ ...cookie(), value: "session=abc" }] },
    { cookies: [{ ...cookie(), path: "/private" }] },
    { cookies: [cookie({ name: "a=b" })] },
    { cookies: [cookie({ name: "with space" })] },
    { cookies: [cookie({ name: "x".repeat(129) })] },
    { cookies: [cookie({ domain: "https://example.org/path" })] },
    { cookies: [cookie({ domain: ".example.org" })] },
    { cookies: [cookie({ domain: "203.0.113.7" })] },
    { cookies: [cookie({ sameSite: "Lax" as never })] },
    { cookies: [cookie({ setBy: "network" as never })] },
    { cookies: [cookie({ secure: "true" as never })] },
    { cookies: [cookie({ firstParty: false })] },
    { cookies: [cookie({ observedAt: "2026-12-11T10:00:01.000Z" })] },
    { cookies: [cookie({ observedAt: "2026-02-31T10:00:00.000Z" })] },
  ])("rejects unsafe or inconsistent cookie facts: %o", (override) => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: override.cookies, webStorage: [], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();
  });

  it.each([
    { webStorage: [{ ...storage(), value: "token" }] },
    { webStorage: [storage({ keyName: "x".repeat(129) })] },
    { webStorage: [storage({ keyName: "" })] },
    { webStorage: [storage({ keyName: " padded " })] },
    { webStorage: [storage({ keyName: "line\nbreak" })] },
    { webStorage: [storage({ storageKind: "cookie" as never })] },
    { webStorage: [storage({ hostname: "https://example.org" })] },
    { webStorage: [storage({ observedAt: "2026-12-11T10:00:01.000Z" })] },
  ])("rejects storage facts with values, bad keys or bad origins: %o", (override) => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: override.webStorage, thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();
  });

  it.each([
    { thirdPartyRequests: [{ ...thirdParty(), url: "https://cdn.example.net/?id=1" }] },
    { thirdPartyRequests: [thirdParty({ hostname: "example.org" })] },
    { thirdPartyRequests: [thirdParty({ hostname: "cdn.example.net/path" })] },
    { thirdPartyRequests: [thirdParty({ resourceType: "beacon" as never })] },
    { thirdPartyRequests: [thirdParty({ statusCode: 99 })] },
    { thirdPartyRequests: [thirdParty({ statusCode: null })] },
    { thirdPartyRequests: [thirdParty({ outcome: "failed", statusCode: 500 })] },
    { thirdPartyRequests: [thirdParty({ outcome: "pending", statusCode: null })] },
    { thirdPartyRequests: [thirdParty({ hasIdentifierParam: "yes" as never })] },
    { thirdPartyRequests: [thirdParty({ observedAt: "2026-12-11T10:00:01.000Z" })] },
  ])("rejects third-party facts that are first-party, sensitive or inconsistent: %o", (override) => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [], thirdPartyRequests: override.thirdPartyRequests }, CONTEXT,
    )).toThrow();
  });

  it("rejects pending third-party requests when the browser load is complete, whatever the network source says", () => {
    const pending = thirdParty({ outcome: "pending", statusCode: null });
    for (const networkComplete of [true, false]) {
      expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
        { cookies: [], webStorage: [], thirdPartyRequests: [pending] }, { ...CONTEXT, networkComplete, browserLoadComplete: true },
      )).toThrow();
    }
  });

  it("accepts pending third-party requests when the browser load is incomplete, whatever the network source says", () => {
    const pending = thirdParty({ outcome: "pending", statusCode: null });
    for (const networkComplete of [true, false]) {
      expect(parsePublicAuditBrowserBeforeChoiceFactsV2(
        { cookies: [], webStorage: [], thirdPartyRequests: [pending] },
        { ...CONTEXT, networkComplete, browserLoadComplete: false },
      ).thirdPartyRequests).toHaveLength(1);
    }
  });

  it("treats www. and subdomains of the requested site as first-party and requires the flag to match", () => {
    const parse = (c: ReturnType<typeof cookie>) => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [c], webStorage: [], thirdPartyRequests: [] }, CONTEXT,
    ).cookies[0];
    expect(parse(cookie({ domain: `www.${CONTEXT.requestedHostname}`, firstParty: true })).firstParty).toBe(true);
    expect(parse(cookie({ domain: `cdn.${CONTEXT.requestedHostname}`, firstParty: true })).firstParty).toBe(true);
    expect(() => parse(cookie({ domain: `www.${CONTEXT.requestedHostname}`, firstParty: false }))).toThrow();
    expect(() => parse(cookie({ domain: "static.example.net", firstParty: true }))).toThrow();
  });

  it("rejects duplicated cookie identities and storage identities, but allows repeated request events", () => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [cookie(), cookie({ httpOnly: true })], webStorage: [], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [storage(), storage()], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();

    expect(parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [cookie(), cookie({ domain: "static.example.net", firstParty: false })], webStorage: [], thirdPartyRequests: [] },
      CONTEXT,
    ).cookies).toHaveLength(2);
    expect(parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [], thirdPartyRequests: [thirdParty(), thirdParty()] }, CONTEXT,
    ).thirdPartyRequests).toHaveLength(2);
  });

  it("accepts curated, seed and absent recognitions on every browser list", () => {
    const parsed = parsePublicAuditBrowserBeforeChoiceFactsV2({
      cookies: [cookie({ recognition: CURATED }), cookie({ name: "other", recognition: SEED })],
      webStorage: [storage({ recognition: CURATED })],
      thirdPartyRequests: [thirdParty({ recognition: SEED }), thirdParty({ recognition: null })],
    }, CONTEXT);
    expect(parsed.cookies.map(({ recognition }) => recognition)).toEqual([CURATED, SEED]);
    expect(parsed.webStorage[0]?.recognition).toEqual(CURATED);
    expect(parsed.thirdPartyRequests.map(({ recognition }) => recognition)).toEqual([SEED, null]);
  });

  it("requires the recognition field on every fact", () => {
    const missing = cookie();
    delete missing.recognition;
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [missing], webStorage: [], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();
  });

  it.each([
    { recognition: { ...CURATED, providerId: null } },
    { recognition: { ...CURATED, providerId: "" } },
    { recognition: { ...CURATED, category: "unclassified_tracker" } },
    { recognition: { ...SEED, providerId: "analytics-provider" } },
    { recognition: { ...SEED, category: "analytics" } },
    { recognition: { ...CURATED, origin: "catalog" } },
    { recognition: { ...CURATED, category: "fingerprinting" } },
    { recognition: { ...CURATED, catalogVersion: "2026 12" } },
    { recognition: { ...CURATED, catalogVersion: "V1" } },
    { recognition: { ...CURATED, catalogVersion: "x".repeat(65) } },
    { recognition: { ...CURATED, providerId: "Analytics.Provider" } },
    { recognition: { ...CURATED, providerId: "x".repeat(65) } },
    { recognition: { ...CURATED, url: "https://tracker.example.net/?id=1" } },
    { recognition: { catalogVersion: "2026.12.01", origin: "curated", providerId: "analytics-provider" } },
    { recognition: "curated" },
  ])("rejects incoherent or unsafe recognitions on cookies: %o", ({ recognition }) => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [cookie({ recognition })], webStorage: [], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();
  });

  it("applies the same recognition rules to storage and third-party facts", () => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [storage({ recognition: { ...SEED, category: "social" } })], thirdPartyRequests: [] },
      CONTEXT,
    )).toThrow();
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [], thirdPartyRequests: [thirdParty({ recognition: { ...CURATED, providerId: null } })] },
      CONTEXT,
    )).toThrow();
  });

  it("enforces the per-branch budget of 400 items on each list and never truncates", () => {
    const max = PUBLIC_AUDIT_BROWSER_BEFORE_CHOICE_MAX_PER_BRANCH_V2;
    expect(max).toBe(400);

    const cookies = Array.from({ length: max }, (_, index) => cookie({ name: `c${index}` }));
    expect(parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies, webStorage: [], thirdPartyRequests: [] }, CONTEXT,
    ).cookies).toHaveLength(max);
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [...cookies, cookie({ name: "overflow" })], webStorage: [], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();

    const webStorage = Array.from({ length: max + 1 }, (_, index) => storage({ keyName: `k${index}` }));
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage, thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();

    const thirdPartyRequests = Array.from({ length: max + 1 }, () => thirdParty());
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [], thirdPartyRequests }, CONTEXT,
    )).toThrow();
  });
});

// Fixtures are untyped on purpose: the parser receives unknown input and must reject any drift from the contract.
function cookie(override: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "session_pref",
    domain: "example.org",
    secure: true,
    httpOnly: false,
    sameSite: "lax",
    session: false,
    setBy: "http_response",
    firstParty: true,
    recognition: null,
    observedAt: OBSERVED_AT,
    ...override,
  };
}

function storage(override: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    storageKind: "local_storage",
    keyName: "theme",
    hostname: "example.org",
    recognition: null,
    observedAt: OBSERVED_AT,
    ...override,
  };
}

function thirdParty(override: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hostname: "cdn.example.net",
    resourceType: "script",
    statusCode: 200,
    outcome: "completed",
    hasIdentifierParam: false,
    recognition: null,
    observedAt: OBSERVED_AT,
    ...override,
  };
}

const CURATED = { catalogVersion: "2026.12.01", origin: "curated", providerId: "analytics-provider", category: "analytics" };
const SEED = { catalogVersion: "2026.12.01", origin: "seed", providerId: null, category: "unclassified_tracker" };

describe("public audit browser before-choice facts v2 hostile inputs", () => {
  it("rejects a fact carrying an extra own key named __proto__, which JSON can deliver as data", () => {
    const polluted = JSON.parse(JSON.stringify(cookie()).replace(/\}$/u, ',"__proto__":{"admin":true}}')) as Record<string, unknown>;
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [polluted], webStorage: [], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow("public_audit_browser_before_choice_facts_v2_invalid");
  });

  it.each(["Example.ORG", "example.org.", "example.org:443", "[::1]", "exa mple.org", "", "a..b"])(
    "rejects a cookie domain that is not a canonical hostname: %j",
    (domain) => {
      expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
        { cookies: [cookie({ domain })], webStorage: [], thirdPartyRequests: [] }, CONTEXT,
      )).toThrow();
    },
  );

  it.each(["sesión", "name\u0000", "a;b", "a\tb", "\"quoted\""])("rejects a cookie name outside the RFC 6265 token: %j", (name) => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [cookie({ name })], webStorage: [], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();
  });

  it("rejects a storage key with an invisible format character inside it", () => {
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [storage({ keyName: "a​b" })], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();
  });

  it("counts a storage key by code points, accepting 128 emoji and rejecting 129", () => {
    const at128 = "\u{1F600}".repeat(128);
    expect(parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [storage({ keyName: at128 })], thirdPartyRequests: [] }, CONTEXT,
    ).webStorage[0]?.keyName).toBe(at128);
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [storage({ keyName: `${at128}\u{1F600}` })], thirdPartyRequests: [] }, CONTEXT,
    )).toThrow();
  });

  it("accepts the HTTP status boundaries 100 and 599 and rejects 600 on third-party requests", () => {
    for (const statusCode of [100, 599]) {
      expect(parsePublicAuditBrowserBeforeChoiceFactsV2(
        { cookies: [], webStorage: [], thirdPartyRequests: [thirdParty({ statusCode })] }, CONTEXT,
      ).thirdPartyRequests[0]?.statusCode).toBe(statusCode);
    }
    expect(() => parsePublicAuditBrowserBeforeChoiceFactsV2(
      { cookies: [], webStorage: [], thirdPartyRequests: [thirdParty({ statusCode: 600 })] }, CONTEXT,
    )).toThrow();
  });
});
