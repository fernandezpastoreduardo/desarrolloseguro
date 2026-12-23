import { describe, expect, it } from "vitest";
import {
  collapseCapturedWhitespace,
  normalizeCapturedLabel,
  normalizeNoticeNodeLabels,
} from "./public-audit-v2-captured-text.js";
import { consentStageCaptureIssues } from "./public-audit-v2-consent-stage-transport.js";
import { normalizeNoticeLabel } from "./public-audit-v2-notice-vocabulary.js";

describe("captured text normalization (V2)", () => {
  it("collapses line breaks, tabs and indentation into single spaces and trims the ends", () => {
    expect(collapseCapturedWhitespace("\n              \n  Para personas\n   ")).toBe("Para personas");
    expect(collapseCapturedWhitespace("Rechazar\t\ttodo")).toBe("Rechazar todo");
  });

  it("is the same collapse the notice classifier uses, so both modules read the same label", () => {
    expect(normalizeNoticeLabel("\n   Rechazar \n todo.  ")).toBe(normalizeNoticeLabel("Rechazar todo"));
  });

  it("drops a label that is empty after normalizing, instead of publishing a blank label", () => {
    expect(normalizeCapturedLabel("\n   \n  ", 64)).toBeUndefined();
    expect(normalizeNoticeNodeLabels([{ tag: "button", labelText: " \n " }], 64)).toEqual([{ tag: "button" }]);
  });

  it("bounds the label after normalizing, and does not leave a trailing space from the cut", () => {
    expect(normalizeCapturedLabel("abc def", 4)).toBe("abc");
  });

  it("keeps non-whitespace control characters so the validator still rejects them", () => {
    const label = normalizeCapturedLabel("Acept\u0007ar", 64);
    expect(label).toBe("Acept\u0007ar");
    const issues = consentStageCaptureIssues({
      snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [{ tag: "button", labelText: label }] }] },
      controlNodes: [],
    });
    expect(issues).toEqual(["consent_stage_capture_invalid"]);
  });

  it("normalizes labels at every depth, including shadow DOM, and keeps the rest of each node", () => {
    const nodes = normalizeNoticeNodeLabels([
      {
        tag: "div",
        id: "cmp",
        classes: ["cookie"],
        children: [{ tag: "button", labelText: "\n  Aceptar \n" }],
        shadowRoot: [{ tag: "button", labelText: "\t Configurar\n" }],
      },
    ], 64);
    expect(nodes).toEqual([
      {
        tag: "div",
        id: "cmp",
        classes: ["cookie"],
        children: [{ tag: "button", labelText: "Aceptar" }],
        shadowRoot: [{ tag: "button", labelText: "Configurar" }],
      },
    ]);
  });
});
