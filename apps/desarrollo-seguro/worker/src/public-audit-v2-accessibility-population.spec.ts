import { describe, expect, it } from "vitest";
import {
  evaluateAccessibilityLoadV1,
  type AccessibilityLoadContextV1,
  type AccessibilityPageSnapshotV1,
} from "./public-audit-v2-accessibility-load-evaluator.js";
import type { PublicAuditAccessibilityElementV1 } from "./public-audit-v2-accessibility-check-input.js";

/* Sin elementos que evaluar, o sobre una página sin pintar, una comprobación nunca puede salir superada. */

const CONTEXT: AccessibilityLoadContextV1 = {
  profile: "mobile",
  loadNumber: 1,
  requestedUrl: "https://example.test/",
  finalUrl: "https://example.test/",
  measuredAt: "2026-12-26T10:00:00.000Z",
  browser: { name: "Chromium", version: "1" },
  viewport: { width: 390, height: 844 },
  consentState: "not_interacted",
};
const NAME_CHECKS = ["image_text_alternative_missing", "form_field_name_missing", "link_or_button_name_missing"] as const;

function el(tag: string, attributes: Record<string, string>, hidden = false, position = 0): PublicAuditAccessibilityElementV1 {
  return { tag, position, attributes, hidden, accessibleName: "Nombre", nameSource: tag === "input" ? "label" : "alt" };
}

function page(elements: PublicAuditAccessibilityElementV1[]): AccessibilityPageSnapshotV1 {
  return { observation: { status: "observed" }, htmlLang: "es", title: "Inicio", elements };
}

const statesOf = (snapshot: AccessibilityPageSnapshotV1) =>
  evaluateAccessibilityLoadV1(snapshot, CONTEXT, NAME_CHECKS).map((result) => [result.state, result.reasonCode]);

describe("comprobaciones de accesibilidad sin elementos evaluados", () => {
  const notEvaluable = ["not_evaluable", "element_not_evaluable"];

  it("sin ningún elemento de su clase, ninguna sale superada", () => {
    expect(statesOf(page([]))).toEqual([notEvaluable, notEvaluable, notEvaluable]);
  });

  it("con todos sus elementos ocultos, tampoco", () => {
    const hidden = page([el("img", { alt: "x" }, true), el("input", {}, true, 1), el("a", { href: "/" }, true, 2)]);
    expect(statesOf(hidden)).toEqual([notEvaluable, notEvaluable, notEvaluable]);
  });

  it("cada una se decide por sus elementos: con un enlace y sin campos ni imágenes", () => {
    expect(statesOf(page([el("a", { href: "/" })]))).toEqual([notEvaluable, notEvaluable, ["evaluated_pass", null]]);
  });

  it("sobre una página sin pintar no evalúa nombres aunque haya una imagen (pantalla de carga)", () => {
    const splash = { ...page([el("img", { alt: "Cargando" })]), notPainted: true };
    expect(statesOf(splash)).toEqual([notEvaluable, notEvaluable, notEvaluable]);
  });

  it("idioma y título no dependen de los elementos", () => {
    const results = evaluateAccessibilityLoadV1({ ...page([]), notPainted: true }, CONTEXT,
      ["language_not_declared", "page_title_missing"]);
    expect(results.map((result) => result.state)).toEqual(["evaluated_pass", "evaluated_pass"]);
  });
});
