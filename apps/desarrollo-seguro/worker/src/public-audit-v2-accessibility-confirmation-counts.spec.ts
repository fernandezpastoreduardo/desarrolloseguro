import { describe, expect, it } from "vitest";
import { recountConfirmedAccessibilityIssueV1 } from "./public-audit-v2-accessibility-confirmation-counts.js";
import { candidate } from "./public-audit-v2-accessibility-confirmation-fixtures.js";
import { AccessibilityConfirmationInputError } from "./public-audit-v2-accessibility-confirmation-error.js";

const IMG = candidate("img", ["src"]);
const LINK = candidate("a", ["href"]);
const BUTTON = candidate("button");

describe("recountConfirmedAccessibilityIssueV1", () => {
  it("returns no counts for checks without count keys", () => {
    expect(recountConfirmedAccessibilityIssueV1("page_title_missing", [
      { loadNumber: 1, candidates: [candidate("head")] },
      { loadNumber: 2, candidates: [candidate("head")] },
    ])).toBeNull();
    expect(recountConfirmedAccessibilityIssueV1("viewport_zoom_restricted", [
      { loadNumber: 1, candidates: [candidate("meta")] },
    ])).toBeNull();
  });

  it("counts images and fields by number of candidates", () => {
    expect(recountConfirmedAccessibilityIssueV1("image_text_alternative_missing", [
      { loadNumber: 1, candidates: [IMG, IMG] },
      { loadNumber: 2, candidates: [IMG, IMG] },
    ])).toEqual({ images: 2 });
    expect(recountConfirmedAccessibilityIssueV1("form_field_name_missing", [
      { loadNumber: 1, candidates: [candidate("input"), candidate("select")] },
      { loadNumber: 2, candidates: [candidate("textarea")] },
    ])).toEqual({ fields: 1 });
  });

  it("splits links and buttons by tag within the chosen load", () => {
    expect(recountConfirmedAccessibilityIssueV1("link_or_button_name_missing", [
      { loadNumber: 1, candidates: [LINK, LINK, BUTTON] },
      { loadNumber: 2, candidates: [LINK, BUTTON] },
    ])).toEqual({ links: 1, buttons: 1 });
  });

  it("takes the smallest total across confirming loads and never mixes counts from different loads", () => {
    expect(recountConfirmedAccessibilityIssueV1("link_or_button_name_missing", [
      { loadNumber: 1, candidates: [LINK, LINK, BUTTON] },
      { loadNumber: 2, candidates: [BUTTON, BUTTON] },
      { loadNumber: 3, candidates: [LINK, BUTTON, BUTTON, BUTTON] },
    ])).toEqual({ links: 0, buttons: 2 });
  });

  it("takes the smallest total whatever the load order", () => {
    expect(recountConfirmedAccessibilityIssueV1("image_text_alternative_missing", [
      { loadNumber: 2, candidates: [IMG, IMG] },
      { loadNumber: 3, candidates: [IMG] },
    ])).toEqual({ images: 1 });
  });

  it("breaks ties with the lowest load number", () => {
    expect(recountConfirmedAccessibilityIssueV1("link_or_button_name_missing", [
      { loadNumber: 2, candidates: [LINK, LINK] },
      { loadNumber: 1, candidates: [BUTTON, BUTTON] },
    ])).toEqual({ links: 0, buttons: 2 });
  });

  it("refuses to count without confirming loads", () => {
    expect(() => recountConfirmedAccessibilityIssueV1("image_text_alternative_missing", [])).toThrow(
      AccessibilityConfirmationInputError,
    );
  });

  it("refuses a confirming load without candidates", () => {
    expect(() => recountConfirmedAccessibilityIssueV1("image_text_alternative_missing", [
      { loadNumber: 1, candidates: [] },
    ])).toThrow(expect.objectContaining({ code: "issue_without_candidates" }));
  });
});
