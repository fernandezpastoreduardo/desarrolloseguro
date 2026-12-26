import { describe, expect, it } from "vitest";
import * as core from "./index.js";
import {
  parsePublicAuditAccessibilityMeasurementV1,
  parsePublicAuditAccessibilityMeasurementsV1,
} from "./public-audit-accessibility-measurement-parser-v1.js";

const OBSERVED_AT = "2026-12-19T10:00:00.000Z";
const CODES = [
  "language_not_declared",
  "page_title_missing",
  "image_text_alternative_missing",
  "form_field_name_missing",
  "link_or_button_name_missing",
  "viewport_zoom_restricted",
];

function check(code: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    code,
    state: "no_issue_published",
    variant: code === "image_text_alternative_missing" ? "text_alternative" : null,
    counts: null,
    ...overrides,
  };
}

function row(profile: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    measurementVersion: "public-audit-accessibility-measurement-v1",
    referenceVersion: "wcag-2.2-a-aa",
    profile,
    status: "measured",
    observedAt: OBSERVED_AT,
    noIssuesPublished: true,
    checks: CODES.map((code) => check(code)),
    ...overrides,
  };
}

function withCheck(code: string, overrides: Record<string, unknown>): Record<string, unknown> {
  const rowValue = row("mobile", { noIssuesPublished: false });
  rowValue.checks = CODES.map((item) => (item === code ? check(item, overrides) : check(item)));
  return rowValue;
}

function failedRow(profile: string): Record<string, unknown> {
  return row(profile, {
    status: "not_measured_failed",
    noIssuesPublished: false,
    checks: CODES.map((code) => check(code, { state: "not_evaluated" })),
  });
}

describe("core exports for the accessibility measurement contract", () => {
  it("exposes both parsers from the index", () => {
    expect(core.parsePublicAuditAccessibilityMeasurementV1).toBe(parsePublicAuditAccessibilityMeasurementV1);
    expect(core.parsePublicAuditAccessibilityMeasurementsV1).toBe(parsePublicAuditAccessibilityMeasurementsV1);
  });
});

describe("public audit accessibility measurement contract v1", () => {
  it("accepts one row per profile with the six checks and no score", () => {
    const rows = parsePublicAuditAccessibilityMeasurementsV1([row("mobile"), row("desktop")]);
    expect(rows.map((item) => item.profile)).toEqual(["mobile", "desktop"]);
    expect(rows[0]).not.toHaveProperty("score");
    expect(rows[0].checks.map((item) => item.code)).toEqual(CODES);
  });

  it("accepts a confirmed image issue with its count and variant", () => {
    const parsed = parsePublicAuditAccessibilityMeasurementV1(withCheck("image_text_alternative_missing", {
      state: "confirmed_issue",
      counts: { images: 3 },
    }));
    expect(parsed.noIssuesPublished).toBe(false);
    expect(parsed.checks[2]).toEqual({
      code: "image_text_alternative_missing",
      state: "confirmed_issue",
      variant: "text_alternative",
      counts: { images: 3 },
    });
  });

  it("accepts a link or button issue with two counts, one of them zero", () => {
    const parsed = parsePublicAuditAccessibilityMeasurementV1(withCheck("link_or_button_name_missing", {
      state: "confirmed_issue",
      counts: { links: 2, buttons: 0 },
    }));
    expect(parsed.checks[4].counts).toEqual({ links: 2, buttons: 0 });
  });

  it("accepts a measurement where every check is not_evaluated when the measurement failed", () => {
    expect(parsePublicAuditAccessibilityMeasurementV1(failedRow("desktop")).status).toBe("not_measured_failed");
  });

  it("accepts not_evaluated checks inside a measured row", () => {
    const parsed = parsePublicAuditAccessibilityMeasurementV1(withCheck("page_title_missing", { state: "not_evaluated" }));
    expect(parsed.status).toBe("measured");
    expect(parsed.checks[1].state).toBe("not_evaluated");
  });

  it("rejects a set that does not contain exactly one row per profile", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementsV1([row("mobile")])).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementsV1([row("mobile"), row("mobile")])).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementsV1([row("mobile"), row("tablet")])).toThrow();
  });

  it("rejects extra and missing top-level keys, including a score", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementV1({ ...row("mobile"), score: 90 })).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1({ ...row("mobile"), note: "texto libre" })).toThrow();
    const { observedAt: _omitted, ...missing } = row("mobile");
    void _omitted;
    expect(() => parsePublicAuditAccessibilityMeasurementV1(missing)).toThrow();
  });

  it("rejects a seventh check, a missing check, a duplicated check and an unknown code", () => {
    const extra = row("mobile");
    extra.checks = [...(extra.checks as unknown[]), check("contrast_low")];
    expect(() => parsePublicAuditAccessibilityMeasurementV1(extra)).toThrow();

    const missing = row("mobile");
    missing.checks = (missing.checks as unknown[]).slice(1);
    expect(() => parsePublicAuditAccessibilityMeasurementV1(missing)).toThrow();

    const duplicated = row("mobile");
    duplicated.checks = [...(duplicated.checks as unknown[]).slice(0, 5), check("language_not_declared")];
    expect(() => parsePublicAuditAccessibilityMeasurementV1(duplicated)).toThrow();

    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("language_not_declared", { code: "heading_order" })))
      .toThrow();
  });

  it("rejects counts that do not match the approved count keys or that are zero in total", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("image_text_alternative_missing", {
      state: "confirmed_issue", counts: { images: 0 },
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("link_or_button_name_missing", {
      state: "confirmed_issue", counts: { links: 0, buttons: 0 },
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("form_field_name_missing", {
      state: "confirmed_issue", counts: { links: 1 },
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("form_field_name_missing", {
      state: "confirmed_issue", counts: null,
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("form_field_name_missing", {
      state: "confirmed_issue", counts: { fields: 1.5 },
    }))).toThrow();
  });

  it("rejects counts on checks that are not confirmed issues or that have no count keys", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("form_field_name_missing", {
      counts: { fields: 1 },
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("page_title_missing", {
      state: "confirmed_issue", counts: { pages: 1 },
    }))).toThrow();
  });

  it("requires the image variant on the image check only, from the approved set", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("image_text_alternative_missing", {
      variant: null,
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("image_text_alternative_missing", {
      variant: "free_text",
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("page_title_missing", {
      variant: "alt_attribute_only",
    }))).toThrow();
    expect(parsePublicAuditAccessibilityMeasurementV1(withCheck("image_text_alternative_missing", {
      variant: "alt_attribute_only",
    })).checks[2].variant).toBe("alt_attribute_only");
  });

  it("rejects the global no-issues flag unless every check is no_issue_published", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementV1({
      ...row("mobile"),
      noIssuesPublished: true,
      checks: CODES.map((code) => (code === "page_title_missing"
        ? check(code, { state: "not_evaluated" })
        : check(code))),
    })).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1({
      ...row("mobile"),
      noIssuesPublished: true,
      checks: CODES.map((code) => (code === "page_title_missing"
        ? check(code, { state: "confirmed_issue", counts: null })
        : check(code))),
    })).toThrow();
  });

  it("rejects a failed measurement that carries a no-issues flag or evaluated states", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementV1({ ...failedRow("mobile"), noIssuesPublished: true })).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(row("mobile", {
      status: "not_measured_failed",
      noIssuesPublished: false,
    }))).toThrow();
  });

  it("rejects statuses outside the accessibility set, including not_measured_budget", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementV1(row("mobile", { status: "not_measured_budget" }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(row("mobile", { status: "partial" }))).toThrow();
  });

  it("rejects a foreign reference version, a foreign measurement version and non-canonical dates", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementV1(row("mobile", { referenceVersion: "wcag-2.1-aa" }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(row("mobile", {
      measurementVersion: "public-audit-performance-measurement-v1",
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(row("mobile", { observedAt: "2026-12-19 10:00" }))).toThrow();
  });

  it("rejects a check state outside the published set", () => {
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("page_title_missing", {
      state: "unconfirmed_issue",
    }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck("page_title_missing", {
      state: "evaluated_issue",
    }))).toThrow();
  });
});

describe("causa opcional de «no evaluada»", () => {
  const withCheck = (overrides: Record<string, unknown>) => row("mobile", {
    noIssuesPublished: false,
    checks: CODES.map((code) => code === "page_title_missing" ? check(code, overrides) : check(code)),
  });
  it("acepta la causa solo en not_evaluated y sigue aceptando filas sin ella", () => {
    expect(parsePublicAuditAccessibilityMeasurementV1(withCheck({ state: "not_evaluated", cause: "notice_covering_page" })).checks[1])
      .toMatchObject({ cause: "notice_covering_page" });
    expect(parsePublicAuditAccessibilityMeasurementV1(withCheck({ state: "not_evaluated" })).checks[1]).not.toHaveProperty("cause");
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck({ cause: "notice_covering_page" }))).toThrow();
    expect(() => parsePublicAuditAccessibilityMeasurementV1(withCheck({ state: "not_evaluated", cause: "otra" }))).toThrow();
  });
});
