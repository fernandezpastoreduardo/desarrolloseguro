import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 as CODES,
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityMeasurementV1,
  type PublicAuditAccessibilityProfileV1,
  type PublicAuditAccessibilityPublishedStateV1,
} from "./public-audit-accessibility-measurement-v1.js";
import { calculatePublicAuditAccessibilityScoreV1 } from "./public-audit-accessibility-score-v1.js";

type States = Partial<Record<PublicAuditAccessibilityCheckCodeV1, PublicAuditAccessibilityPublishedStateV1>>;

function profile(
  name: PublicAuditAccessibilityProfileV1,
  states: States = {},
  status: PublicAuditAccessibilityMeasurementV1["status"] = "measured",
): PublicAuditAccessibilityMeasurementV1 {
  const checks = CODES.map((code) => ({ code, state: states[code] ?? "no_issue_published", variant: null, counts: null }));
  return {
    measurementVersion: "public-audit-accessibility-measurement-v1",
    referenceVersion: "wcag-2.2-a-aa",
    profile: name,
    status,
    observedAt: "2026-12-26T10:00:00.000Z",
    noIssuesPublished: checks.every((check) => check.state === "no_issue_published"),
    checks,
  };
}

const none = Object.fromEntries(CODES.map((code) => [code, "not_evaluated"])) as States;

describe("calculatePublicAuditAccessibilityScoreV1", () => {
  it("100 sin incidencias y con todo medido", () => {
    expect(calculatePublicAuditAccessibilityScoreV1([profile("mobile"), profile("desktop")])).toEqual({
      scoreVersion: "public-audit-accessibility-score-v1",
      score: 100,
      measuredPoints: 100,
      failedChecks: [],
      unmeasuredChecks: [],
    });
  });

  it("85 con el zoom restringido y 60 con zoom y enlaces", () => {
    const zoom: States = { viewport_zoom_restricted: "confirmed_issue" };
    expect(calculatePublicAuditAccessibilityScoreV1([profile("mobile", zoom)]).score).toBe(85);
    const both: States = { ...zoom, link_or_button_name_missing: "confirmed_issue" };
    expect(calculatePublicAuditAccessibilityScoreV1([profile("mobile", both)]).score).toBe(60);
  });

  it("la misma comprobación en dos perfiles resta una vez", () => {
    const zoom: States = { viewport_zoom_restricted: "confirmed_issue" };
    const result = calculatePublicAuditAccessibilityScoreV1([profile("mobile", zoom), profile("desktop", zoom)]);
    expect(result.score).toBe(85);
    expect(result.failedChecks).toEqual(["viewport_zoom_restricted"]);
  });

  it("basta un perfil para dar una comprobación por medida o fallada", () => {
    const result = calculatePublicAuditAccessibilityScoreV1([
      profile("mobile", none),
      profile("desktop", { form_field_name_missing: "confirmed_issue" }),
    ]);
    expect(result).toMatchObject({ score: 75, measuredPoints: 100, unmeasuredChecks: [] });
  });

  it("con 45 puntos medidos no hay nota y el fallo confirmado se conserva", () => {
    const states: States = {
      ...none,
      form_field_name_missing: "confirmed_issue",
      image_text_alternative_missing: "no_issue_published",
    };
    const result = calculatePublicAuditAccessibilityScoreV1([profile("mobile", states)]);
    expect(result).toMatchObject({ score: null, measuredPoints: 45, failedChecks: ["form_field_name_missing"] });
    expect(result.unmeasuredChecks).toHaveLength(4);
  });

  it("con 50 puntos medidos hay nota", () => {
    const states: States = {
      ...none,
      form_field_name_missing: "no_issue_published",
      link_or_button_name_missing: "no_issue_published",
    };
    expect(calculatePublicAuditAccessibilityScoreV1([profile("mobile", states)])).toMatchObject({
      score: 100,
      measuredPoints: 50,
    });
  });

  it("sin mediciones o con los perfiles sin medir nunca da 100", () => {
    for (const input of [undefined, [], [profile("mobile", {}, "not_measured_failed")]]) {
      expect(calculatePublicAuditAccessibilityScoreV1(input)).toMatchObject({
        score: null,
        measuredPoints: 0,
        failedChecks: [],
        unmeasuredChecks: [...CODES],
      });
    }
  });
});
