import { describe, expect, it } from "vitest";
import { parsePublicAuditAccessibilityLoadResultV1 } from "@desarrolloseguro/core/public-audit-accessibility-load-parser-v1";
import type { PublicAuditAccessibilityLoadResultV1 } from "@desarrolloseguro/core/public-audit-accessibility-load-v1";
import {
  blockedOutcome,
  evaluatedIssueOutcome,
  evaluatedPassOutcome,
} from "./public-audit-v2-accessibility-check-outcome.js";
import { candidateForElementV1, candidateFor } from "./public-audit-v2-accessibility-check-candidate.js";
import { checkPublicAuditV2AccessibilityLanguage } from "./public-audit-v2-accessibility-check-language.js";
import { checkPublicAuditV2AccessibilityPageTitle } from "./public-audit-v2-accessibility-check-page-title.js";
import { checkPublicAuditV2AccessibilityImageAlternatives } from "./public-audit-v2-accessibility-check-image-alternative.js";
import { checkPublicAuditV2AccessibilityFormFieldNames } from "./public-audit-v2-accessibility-check-form-field-name.js";
import { checkPublicAuditV2AccessibilityLinkOrButtonNames } from "./public-audit-v2-accessibility-check-link-or-button-name.js";
import { checkPublicAuditV2AccessibilityViewportZoom } from "./public-audit-v2-accessibility-check-viewport-zoom.js";
import { elementFixture, OBSERVED } from "./public-audit-v2-accessibility-check-fixtures.js";

/** Envuelve un resultado de comprobación en la evidencia mínima del contrato core, como haría el colector. */
function asLoadResult(
  ruleCode: PublicAuditAccessibilityLoadResultV1["evidence"]["ruleCode"],
  outcome: ReturnType<typeof evaluatedPassOutcome>,
): unknown {
  return {
    state: outcome.state,
    reasonCode: outcome.reasonCode,
    evidence: {
      ruleCode,
      engineVersion: "accessibility-checks-v1",
      requestedUrl: "https://example.test/",
      finalUrl: "https://example.test/",
      measuredAt: "2026-12-21T10:00:00.000Z",
      browser: { name: "Chromium", version: "1" },
      profile: "mobile",
      viewport: { width: 390, height: 844 },
      loadNumber: 1,
      consentState: "no_banner",
      candidates: outcome.candidates,
      screenshot: null,
    },
  };
}

describe("check outcome builders", () => {
  it("builds a pass with no candidates and no counts", () => {
    expect(evaluatedPassOutcome()).toEqual({ state: "evaluated_pass", reasonCode: null, candidates: [], counts: null, variant: null });
  });

  it("refuses an issue without candidates, so a count-less issue cannot be published", () => {
    expect(() => evaluatedIssueOutcome("page_title_missing", [], null)).toThrow("accessibility_issue_without_candidates:page_title_missing");
  });

  it("refuses counts whose keys do not match the contract for the check", () => {
    const candidate = candidateFor("img", 0, []);
    expect(() => evaluatedIssueOutcome("image_text_alternative_missing", [candidate], { fields: 1 }))
      .toThrow("accessibility_counts_keys_mismatch:image_text_alternative_missing");
    expect(() => evaluatedIssueOutcome("image_text_alternative_missing", [candidate], null))
      .toThrow("accessibility_counts_keys_mismatch:image_text_alternative_missing");
    expect(() => evaluatedIssueOutcome("page_title_missing", [candidate], { images: 1 }))
      .toThrow("accessibility_unexpected_counts:page_title_missing");
  });

  it("maps a blocked observation to the state fixed by the core reason table", () => {
    expect(blockedOutcome("time_limit")).toMatchObject({ state: "error", reasonCode: "time_limit" });
    expect(blockedOutcome("element_not_evaluable")).toMatchObject({ state: "not_evaluable", reasonCode: "element_not_evaluable" });
  });

  it("builds candidates with tag, position and attribute names only, never values", () => {
    const candidate = candidateForElementV1(elementFixture("input", {
      position: 7,
      attributes: { type: "email", "data-secret": "valor-privado" },
    }));
    expect(candidate).toEqual({
      element: { tag: "input", position: 7, attributeNames: ["type", "data-secret"] },
      fragment: "<input>",
    });
    expect(JSON.stringify(candidate)).not.toContain("valor-privado");
  });
});

describe("check outputs are accepted by the core load contract", () => {
  const scenarios: [string, PublicAuditAccessibilityLoadResultV1["evidence"]["ruleCode"], ReturnType<typeof evaluatedPassOutcome>][] = [
    ["language issue", "language_not_declared", checkPublicAuditV2AccessibilityLanguage({ observation: OBSERVED, htmlLang: null })],
    ["title pass", "page_title_missing", checkPublicAuditV2AccessibilityPageTitle({ observation: OBSERVED, title: "Inicio" })],
    ["image issue", "image_text_alternative_missing", checkPublicAuditV2AccessibilityImageAlternatives({
      observation: OBSERVED, variant: "text_alternative", elements: [elementFixture("img")],
    })],
    ["form issue", "form_field_name_missing", checkPublicAuditV2AccessibilityFormFieldNames({
      observation: OBSERVED, elements: [elementFixture("input")],
    })],
    ["link issue", "link_or_button_name_missing", checkPublicAuditV2AccessibilityLinkOrButtonNames({
      observation: OBSERVED, elements: [elementFixture("a", { attributes: { href: "/x" } })],
    })],
    ["viewport issue", "viewport_zoom_restricted", checkPublicAuditV2AccessibilityViewportZoom({
      observation: OBSERVED, viewportMeta: elementFixture("meta", { attributes: { content: "user-scalable=no" } }),
    })],
    ["blocked page", "link_or_button_name_missing", checkPublicAuditV2AccessibilityLinkOrButtonNames({
      observation: { status: "blocked", reasonCode: "access_wall" }, elements: [],
    })],
  ];

  for (const [label, ruleCode, outcome] of scenarios) {
    it(`parses the ${label} without changes`, () => {
      expect(() => parsePublicAuditAccessibilityLoadResultV1(asLoadResult(ruleCode, outcome))).not.toThrow();
    });
  }
});
