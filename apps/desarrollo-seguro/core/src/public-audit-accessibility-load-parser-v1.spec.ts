import { describe, expect, it } from "vitest";
import * as core from "./index.js";
import {
  parsePublicAuditAccessibilityEvidenceV1,
  parsePublicAuditAccessibilityLoadResultV1,
} from "./public-audit-accessibility-load-parser-v1.js";

const MEASURED_AT = "2026-12-19T10:00:00.000Z";
const RETAIN_UNTIL = "2027-01-18T10:00:00.000Z";

function evidence(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ruleCode: "image_text_alternative_missing",
    engineVersion: "accessibility-checks-v1",
    requestedUrl: "https://example.test/",
    finalUrl: "https://example.test/inicio",
    measuredAt: MEASURED_AT,
    browser: { name: "chromium", version: "131.0" },
    profile: "mobile",
    viewport: { width: 390, height: 844 },
    loadNumber: 1,
    consentState: "not_shown",
    candidates: [{
      element: { tag: "img", position: 4, attributeNames: ["src", "class"] },
      fragment: "<img class=\"hero\">",
    }],
    screenshot: null,
    ...overrides,
  };
}

function result(state: string, reasonCode: string | null, evidenceOverrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { state, reasonCode, evidence: evidence(evidenceOverrides) };
}

const PASS_EVIDENCE = { ruleCode: "page_title_missing", candidates: [] };

describe("core exports for the accessibility load contract", () => {
  it("exposes both parsers from the index", () => {
    expect(core.parsePublicAuditAccessibilityLoadResultV1).toBe(parsePublicAuditAccessibilityLoadResultV1);
    expect(core.parsePublicAuditAccessibilityEvidenceV1).toBe(parsePublicAuditAccessibilityEvidenceV1);
  });
});

describe("public audit accessibility load contract v1", () => {
  it("accepts an evaluated pass without candidates and an evaluated issue with candidates", () => {
    expect(parsePublicAuditAccessibilityLoadResultV1(result("evaluated_pass", null, PASS_EVIDENCE)).state)
      .toBe("evaluated_pass");
    expect(parsePublicAuditAccessibilityLoadResultV1(result("evaluated_issue", null)).evidence.candidates).toHaveLength(1);
  });

  it("requires a candidate for an evaluated issue and forbids candidates on a pass", () => {
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("evaluated_issue", null, { candidates: [] }))).toThrow();
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("evaluated_pass", null))).toThrow();
  });

  it("maps every reason to its approved state and rejects mismatches", () => {
    expect(parsePublicAuditAccessibilityLoadResultV1(result("not_evaluable", "access_wall", { candidates: [] })).reasonCode)
      .toBe("access_wall");
    expect(parsePublicAuditAccessibilityLoadResultV1(result("error", "time_limit", { candidates: [] })).state).toBe("error");
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("not_evaluable", "time_limit", { candidates: [] }))).toThrow();
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("error", "access_wall", { candidates: [] }))).toThrow();
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("not_evaluable", null, { candidates: [] }))).toThrow();
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("not_evaluable", "wall", { candidates: [] }))).toThrow();
  });

  it("rejects a reason on evaluated states and candidates on non-evaluated states", () => {
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("evaluated_pass", "access_wall", PASS_EVIDENCE))).toThrow();
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("not_evaluable", "access_wall"))).toThrow();
  });

  it("rejects load states outside the approved set", () => {
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("unknown", null))).toThrow();
    expect(() => parsePublicAuditAccessibilityLoadResultV1(result("not_measured_budget", null))).toThrow();
  });

  it("rejects evidence with extra fields, such as form values or free text", () => {
    expect(() => parsePublicAuditAccessibilityEvidenceV1({ ...evidence(), formValue: "dato personal" })).toThrow();
    expect(() => parsePublicAuditAccessibilityEvidenceV1({ ...evidence(), userText: "texto" })).toThrow();
    const { consentState: _omitted, ...missing } = evidence();
    void _omitted;
    expect(() => parsePublicAuditAccessibilityEvidenceV1(missing)).toThrow();
  });

  it("rejects attribute values in candidates: only attribute names are accepted", () => {
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({
      candidates: [{ element: { tag: "img", position: 0, attributeNames: ["alt=Juan Pérez"] }, fragment: "x" }],
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({
      candidates: [{ element: { tag: "img", position: 0, attributeNames: ["src"], value: "x" }, fragment: "x" }],
    }))).toThrow();
  });

  it("rejects an unknown rule code, an unknown engine version and a non-http URL", () => {
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({ ruleCode: "contrast_low" }))).toThrow();
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({ engineVersion: "other-v1" }))).toThrow();
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({ requestedUrl: "file:///etc/passwd" }))).toThrow();
  });

  it("rejects load numbers outside 1-3 and profiles outside mobile and desktop", () => {
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({ loadNumber: 4 }))).toThrow();
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({ loadNumber: 0 }))).toThrow();
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({ profile: "tablet" }))).toThrow();
  });

  it("accepts a screenshot only with retention of exactly 30 days from the measurement", () => {
    expect(parsePublicAuditAccessibilityEvidenceV1(evidence({
      screenshot: { ref: "captura-recortada-01", retainUntil: RETAIN_UNTIL },
    })).screenshot).toEqual({ ref: "captura-recortada-01", retainUntil: RETAIN_UNTIL });
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({
      screenshot: { ref: "captura", retainUntil: "2027-01-19T10:00:00.000Z" },
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({
      screenshot: { ref: "captura", retainUntil: "2027-01-17T10:00:00.000Z" },
    }))).toThrow();
  });

  it("rejects non-canonical measurement dates and malformed viewports", () => {
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({ measuredAt: "2026-12-19T10:00:00Z" }))).toThrow();
    expect(() => parsePublicAuditAccessibilityEvidenceV1(evidence({ viewport: { width: 0, height: 844 } }))).toThrow();
  });
});
