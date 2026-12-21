import { describe, expect, it } from "vitest";
import { checkPublicAuditV2AccessibilityImageAlternatives } from "./public-audit-v2-accessibility-check-image-alternative.js";
import { MAX_ACCESSIBILITY_CHECK_CANDIDATE_SAMPLE_V1 } from "./public-audit-v2-accessibility-check-candidate.js";
import { elementFixture, OBSERVED } from "./public-audit-v2-accessibility-check-fixtures.js";
import type { PublicAuditAccessibilityElementV1 } from "./public-audit-v2-accessibility-check-input.js";

const TEXT = "text_alternative" as const;
const ALT_ONLY = "alt_attribute_only" as const;

function run(elements: PublicAuditAccessibilityElementV1[], variant: typeof TEXT | typeof ALT_ONLY = TEXT) {
  return checkPublicAuditV2AccessibilityImageAlternatives({ observation: OBSERVED, variant, elements });
}

describe("checkPublicAuditV2AccessibilityImageAlternatives (1.1.1)", () => {
  describe("variant text_alternative", () => {
    it("passes an image whose accessible name comes from alt", () => {
      const outcome = run([elementFixture("img", {
        attributes: { alt: "Logotipo" }, accessibleName: "Logotipo", nameSource: "alt",
      })]);
      expect(outcome).toEqual({ state: "evaluated_pass", reasonCode: null, candidates: [], counts: null, variant: TEXT });
    });

    it("does not report an image with alt empty, treated as possibly decorative", () => {
      expect(run([elementFixture("img", { attributes: { alt: "" }, accessibleName: null })]).state)
        .toBe("evaluated_pass");
    });

    it("reports an image without alt and without any accessible name, with the count of images", () => {
      const outcome = run([elementFixture("img", { attributes: { src: "a.png" } })]);
      expect(outcome.state).toBe("evaluated_issue");
      expect(outcome.counts).toEqual({ images: 1 });
      expect(outcome.variant).toBe(TEXT);
      expect(outcome.candidates).toEqual([
        { element: { tag: "img", position: 0, attributeNames: ["src"] }, fragment: "<img>" },
      ]);
    });

    it("accepts aria-label, aria-labelledby and title (last resort) as identified alternatives", () => {
      for (const nameSource of ["aria-label", "aria-labelledby", "title"] as const) {
        const outcome = run([elementFixture("img", { accessibleName: "Icono", nameSource })]);
        expect(outcome.state, nameSource).toBe("evaluated_pass");
      }
    });

    it("does not accept a name that comes from another source", () => {
      expect(run([elementFixture("img", { accessibleName: "Foto", nameSource: "content" })]).state)
        .toBe("evaluated_issue");
    });

    it("treats a name made only of spaces as missing", () => {
      expect(run([elementFixture("img", { accessibleName: "   ", nameSource: "aria-label" })]).state)
        .toBe("evaluated_issue");
    });

    it("counts input type=image as an image and ignores input of other types", () => {
      const outcome = run([
        elementFixture("input", { attributes: { type: "IMAGE" } }),
        elementFixture("input", { attributes: { type: "button" } }),
        elementFixture("input", { attributes: { type: "text" } }),
      ]);
      expect(outcome.counts).toEqual({ images: 1 });
      expect(outcome.candidates[0]?.element.tag).toBe("input");
    });

    it("excludes hidden images from the check", () => {
      expect(run([elementFixture("img", { hidden: true })]).state).toBe("evaluated_pass");
    });

    it("counts only the missing images among several", () => {
      const outcome = run([
        elementFixture("img", { position: 1, attributes: { alt: "Ok" }, accessibleName: "Ok", nameSource: "alt" }),
        elementFixture("img", { position: 2 }),
        elementFixture("img", { position: 3, hidden: true }),
        elementFixture("img", { position: 4 }),
      ]);
      expect(outcome.counts).toEqual({ images: 2 });
      expect(outcome.candidates.map((candidate) => candidate.element.position)).toEqual([2, 4]);
    });

    it("keeps the full count but samples at most the candidate limit", () => {
      const many = Array.from({ length: MAX_ACCESSIBILITY_CHECK_CANDIDATE_SAMPLE_V1 + 25 }, (_, position) =>
        elementFixture("img", { position }),
      );
      const outcome = run(many);
      expect(outcome.counts).toEqual({ images: MAX_ACCESSIBILITY_CHECK_CANDIDATE_SAMPLE_V1 + 25 });
      expect(outcome.candidates).toHaveLength(MAX_ACCESSIBILITY_CHECK_CANDIDATE_SAMPLE_V1);
    });
  });

  describe("variant alt_attribute_only", () => {
    it("reports an image without alt even if it has an accessible name", () => {
      const outcome = run([elementFixture("img", { accessibleName: "Logo", nameSource: "aria-label" })], ALT_ONLY);
      expect(outcome.state).toBe("evaluated_issue");
      expect(outcome.variant).toBe(ALT_ONLY);
    });

    it("passes an image with alt present and non-empty, and one with alt empty", () => {
      expect(run([elementFixture("img", { attributes: { alt: "Logo" } })], ALT_ONLY).state).toBe("evaluated_pass");
      expect(run([elementFixture("img", { attributes: { alt: "" } })], ALT_ONLY).state).toBe("evaluated_pass");
    });

    it("reports the variant on a passing result", () => {
      expect(run([], ALT_ONLY)).toEqual({ state: "evaluated_pass", reasonCode: null, candidates: [], counts: null, variant: ALT_ONLY });
    });
  });

  it("is not evaluable behind a blocking page and keeps the configured variant", () => {
    const outcome = checkPublicAuditV2AccessibilityImageAlternatives({
      observation: { status: "blocked", reasonCode: "server_error" },
      variant: ALT_ONLY,
      elements: [elementFixture("img")],
    });
    expect(outcome).toEqual({ state: "not_evaluable", reasonCode: "server_error", candidates: [], counts: null, variant: ALT_ONLY });
  });
});
