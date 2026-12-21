import { describe, expect, it } from "vitest";
import {
  imageVariantForConfirmingLoadsV1,
  imageVariantOfCandidatesV1,
} from "./public-audit-v2-accessibility-confirmation-variant.js";
import { candidate } from "./public-audit-v2-accessibility-confirmation-fixtures.js";

describe("imageVariantOfCandidatesV1", () => {
  it("is text_alternative when no candidate has a name source beyond alt", () => {
    expect(imageVariantOfCandidatesV1([candidate("img", ["src"])])).toBe("text_alternative");
  });

  it.each(["aria-label", "aria-labelledby", "title"])("is alt_attribute_only when a candidate has %s", (name) => {
    expect(imageVariantOfCandidatesV1([candidate("img", ["src"]), candidate("img", ["src", name])]))
      .toBe("alt_attribute_only");
  });
});

describe("imageVariantForConfirmingLoadsV1", () => {
  it("defaults to text_alternative without confirming loads", () => {
    expect(imageVariantForConfirmingLoadsV1([])).toBe("text_alternative");
  });

  it("keeps the shared variant when all confirming loads agree", () => {
    expect(imageVariantForConfirmingLoadsV1([
      [candidate("img", ["src"])],
      [candidate("img", [])],
    ])).toBe("text_alternative");
    expect(imageVariantForConfirmingLoadsV1([
      [candidate("img", ["aria-label"])],
      [candidate("img", ["title"])],
    ])).toBe("alt_attribute_only");
  });

  it("uses the variant most favourable to the site when confirming loads differ", () => {
    expect(imageVariantForConfirmingLoadsV1([
      [candidate("img", ["src"])],
      [candidate("img", ["aria-label"])],
    ])).toBe("alt_attribute_only");
  });
});
