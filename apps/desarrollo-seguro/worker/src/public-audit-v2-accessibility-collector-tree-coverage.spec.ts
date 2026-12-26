import { describe, expect, it } from "vitest";
import { snapshotOf } from "./public-audit-v2-accessibility-collector-playwright.js";
import { evaluateAccessibilityLoadV1 } from "./public-audit-v2-accessibility-load-evaluator.js";

type Raw = Parameters<typeof snapshotOf>[0];
const link = (hidden = false) => ({ tag: "a", hidden, attributes: { href: "/x" } });
const names = (ids: number[]) => new Map(ids.map((id) => [id, { backendDOMNodeId: id, ignored: false, name: { value: "n", sources: [] } }]));
const raw = (elements: Raw["elements"]): Raw => ({ htmlLang: "es", title: "t", elements });

describe("cobertura del árbol de accesibilidad", () => {
  it("sin un aviso observado no se dice que un aviso cubría la página", () => {
    const context = { profile: "desktop" as const, loadNumber: 1 as const, requestedUrl: "https://example.org/", finalUrl: "https://example.org/",
      measuredAt: "2026-12-25T10:00:00.000Z", browser: { name: "Chromium", version: "x" }, viewport: { width: 1350, height: 940 }, consentState: "not_interacted" };
    const results = evaluateAccessibilityLoadV1({ observation: { status: "observed" }, htmlLang: "es", title: "t", elements: [], treeUnavailable: true },
      context, ["image_text_alternative_missing", "form_field_name_missing", "link_or_button_name_missing"]);
    expect(results.map((result) => [result.state, result.reasonCode]))
      .toEqual(Array(3).fill(["not_evaluable", "element_not_evaluable"]));
  });

  it("con la mitad o más de los candidatos visibles en el árbol, evalúa", () => {
    const snapshot = snapshotOf(raw([link(), link(), link(), link()]), [1, 2, 3, 4], names([1, 2]));
    expect(snapshot.treeUnavailable).toBeUndefined();
  });

  it("con menos de la mitad, marca el árbol como no disponible", () => {
    const snapshot = snapshotOf(raw([link(), link(), link(), link()]), [1, 2, 3, 4], names([1]));
    expect(snapshot.treeUnavailable).toBe(true);
  });

  it("no cuenta los ocultos por CSS, las imágenes decorativas ni las anclas sin destino", () => {
    const elements: Raw["elements"] = [
      link(), link(true), link(true),
      { tag: "img", hidden: false, attributes: { alt: "" } },
      { tag: "a", hidden: false, attributes: {} },
      { tag: "img", hidden: false, attributes: { role: "presentation" } },
    ];
    expect(snapshotOf(raw(elements), [1, 2, 3, 4, 5, 6], names([1])).treeUnavailable).toBeUndefined();
  });

  it("trata como ocultos los elementos fuera del árbol cuando el resto sí está", () => {
    const snapshot = snapshotOf(raw([link(), link()]), [1, 2], names([1]));
    expect(snapshot.elements.map((element) => element.hidden)).toEqual([false, true]);
  });

  it("deja las tres comprobaciones de nombre no evaluables y las demás intactas", () => {
    const context = { profile: "desktop" as const, loadNumber: 1 as const, requestedUrl: "https://example.org/", finalUrl: "https://example.org/", measuredAt: "2026-12-25T10:00:00.000Z",
      browser: { name: "Chromium", version: "x" }, viewport: { width: 1350, height: 940 }, consentState: "not_interacted" };
    const results = evaluateAccessibilityLoadV1(
      { observation: { status: "observed" }, htmlLang: null, title: "t", elements: [], treeUnavailable: true, noticeObserved: true },
      context,
      ["language_not_declared", "image_text_alternative_missing", "form_field_name_missing", "link_or_button_name_missing"],
    );
    expect(results.map((result) => [result.evidence.ruleCode, result.state])).toEqual([
      ["language_not_declared", "evaluated_issue"],
      ["image_text_alternative_missing", "not_evaluable"],
      ["form_field_name_missing", "not_evaluable"],
      ["link_or_button_name_missing", "not_evaluable"],
    ]);
    expect(results.filter((result) => result.state === "not_evaluable").map((result) => result.reasonCode))
      .toEqual(["notice_covering_page", "notice_covering_page", "notice_covering_page"]);
  });
});
