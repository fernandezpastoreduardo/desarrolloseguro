import { describe, expect, it } from "vitest";
import {
  beforeChoiceCoveredKeysV1,
  beforeChoiceVerdictsV1,
  parseOptionalPublishedBeforeChoiceV1,
  type PublicAuditBeforeChoiceLoadV1,
  type PublicAuditPublishedBeforeChoiceRowV1,
  type PublicAuditPublishedBeforeChoiceV1,
} from "./public-audit-before-choice-published-v1.js";
import { clarityP5VerdictV1 } from "./public-audit-clarity-before-choice-v1.js";

const sent: PublicAuditPublishedBeforeChoiceRowV1 = {
  hostname: "www.google-analytics.com", party: "third", method: "POST", resourceType: "ping", outcome: "blocked",
  identifiers: ["user"], data: ["page_url"], contentStatus: "decoded", requests: 1,
  providerId: "google-analytics", provider: "Google Analytics", purpose: "analytics",
};
const stored = { providerId: "google-analytics", provider: "Google Analytics", purpose: "analytics" } as const;
const load = (value: Partial<PublicAuditBeforeChoiceLoadV1> = {}): PublicAuditBeforeChoiceLoadV1 =>
  ({ rows: [], stored: [], ...value });
const of = (...loads: PublicAuditBeforeChoiceLoadV1[]): PublicAuditPublishedBeforeChoiceV1 => ({ version: 1, loads, evidence: "stored" });
const none = new Set<string>();

describe("controles P6 y P7", () => {
  it("P6 resta 50 solo con el mismo proveedor en dos cargas", () => {
    expect(beforeChoiceVerdictsV1(of(load({ rows: [sent] }), load({ rows: [sent] })), none).P6)
      .toEqual({ status: "failed", deduction: 50 });
    expect(beforeChoiceVerdictsV1(of(load({ rows: [sent] }), load()), none).P6).toEqual({ status: "not_evaluated", deduction: 0 });
    expect(beforeChoiceVerdictsV1(undefined, none).P6).toEqual({ status: "not_applicable", deduction: 0 });
  });

  it("sin finalidad demostrada no hay hallazgo, y Clarity cuenta solo en P5", () => {
    for (const row of [{ ...sent, purpose: null }, { ...sent, providerId: "microsoft-clarity" }]) {
      expect(beforeChoiceVerdictsV1(of(load({ rows: [row] }), load({ rows: [row] })), none).P6.status).toBe("not_applicable");
    }
  });

  it("no resta dos veces el mismo hecho entre P1, P6 y P7", () => {
    const both = of(load({ rows: [sent], stored: [stored] }), load({ rows: [sent], stored: [stored] }));
    expect(beforeChoiceVerdictsV1(both, none)).toEqual({
      P6: { status: "failed", deduction: 50 }, P7: { status: "failed", deduction: 0 },
    });
    expect(beforeChoiceVerdictsV1(both, new Set(["google-analytics"])).P6).toEqual({ status: "failed", deduction: 0 });
    expect(beforeChoiceVerdictsV1(of(load({ stored: [stored] }), load({ stored: [stored] })), none).P7)
      .toEqual({ status: "failed", deduction: 50 });
  });

  it.each([
    ["absent", false, { status: "not_evaluated", deduction: 0 }],
    ["absent", true, { status: "failed", deduction: 50 }],
    ["present", true, { status: "not_applicable", deduction: 0 }],
    ["unknown", true, { status: "not_evaluated", deduction: 0 }],
  ] as const)("reCAPTCHA con acción %s y cookie %s", (protectedAction, persistentCookie, expected) => {
    const value = load({ recaptcha: { protectedAction, persistentCookie } });
    expect(beforeChoiceVerdictsV1(of(value, value), none).P7).toEqual(expected);
  });

  it("una sola carga con reCAPTCHA sin nada que proteger no resta", () => {
    const value = load({ recaptcha: { protectedAction: "absent", persistentCookie: false } });
    expect(beforeChoiceVerdictsV1(of(value), none).P7).toEqual({ status: "not_evaluated", deduction: 0 });
  });

  it("P1 cubre el proveedor y el host de su evidencia solo si puntúa", () => {
    const group = { factGroupRef: "g1", causalRuleRef: "tracker_identifier_before_choice_v1", evidenceRefs: ["e1"] };
    const evidence = [{ evidenceRef: "e1", type: "identifier_transmission", providerId: "google-analytics" }];
    expect([...beforeChoiceCoveredKeysV1([group], [{ factGroupRef: "g1", severity: "medium" }], evidence)])
      .toEqual(["google-analytics"]);
    expect(beforeChoiceCoveredKeysV1([group], [{ factGroupRef: "g1", severity: "none" }], evidence).size).toBe(0);
  });

  it("sin evidencia guardada no resta y lo dice", () => {
    const value = load({ rows: [sent], recaptcha: { protectedAction: "absent", persistentCookie: true } });
    const unstored = { status: "not_evaluated", deduction: 0, observation: "evidence_not_stored" };
    expect(beforeChoiceVerdictsV1({ version: 1, loads: [value, value] }, none)).toEqual({ P6: unstored, P7: unstored });
  });

  it("la comunicación de reCAPTCHA con identificador no resta en P6 además de en P7", () => {
    const own = { ...sent, hostname: "www.google.com", providerId: null, provider: null, purpose: "advertising" as const,
      service: "recaptcha" as const };
    const value = load({ rows: [own], recaptcha: { protectedAction: "absent", persistentCookie: true } });
    expect(beforeChoiceVerdictsV1(of(value, value), none)).toEqual({
      P6: { status: "not_applicable", deduction: 0 }, P7: { status: "failed", deduction: 50 },
    });
  });

  it("el lector admite solo la forma cerrada", () => {
    const value = of(load({ rows: [sent], stored: [stored], recaptcha: { protectedAction: "present", persistentCookie: true } }));
    expect(parseOptionalPublishedBeforeChoiceV1({ beforeChoiceConnections: value })).toEqual({ beforeChoiceConnections: value });
    expect(parseOptionalPublishedBeforeChoiceV1({})).toEqual({});
    for (const bad of [of(), of(load({ rows: [{ ...sent, url: "x" } as never] })), { ...value, version: 2 }]) {
      expect(() => parseOptionalPublishedBeforeChoiceV1({ beforeChoiceConnections: bad })).toThrow();
    }
  });
});

describe("cargas sin comprobar (proxy de egreso)", () => {
  const notEvaluated = { status: "not_evaluated", deduction: 0 };

  it("P6, P7 y P5 no dan por «no aplica» lo que no se vio", () => {
    const value = of(load(), load({ unverified: true }));
    expect(beforeChoiceVerdictsV1(value, none)).toEqual({ P6: notEvaluated, P7: notEvaluated });
    expect(clarityP5VerdictV1(undefined, [], none, value)).toEqual(notEvaluated);
    expect(clarityP5VerdictV1(undefined, [], none, of(load(), load()))).toEqual({ status: "not_applicable", deduction: 0 });
  });

  it("lo que sí se vio en las dos cargas sigue restando", () => {
    const value = load({ rows: [sent], unverified: true });
    expect(beforeChoiceVerdictsV1(of(value, value), none).P6).toEqual({ status: "failed", deduction: 50 });
  });

  it("el lector admite la marca y solo con valor true", () => {
    const value = of(load({ unverified: true }));
    expect(parseOptionalPublishedBeforeChoiceV1({ beforeChoiceConnections: value }).beforeChoiceConnections).toEqual(value);
    expect(() => parseOptionalPublishedBeforeChoiceV1({
      beforeChoiceConnections: { version: 1, loads: [{ rows: [], stored: [], unverified: false }] },
    })).toThrow("invalid_public_audit_published_before_choice_v1");
  });
});
