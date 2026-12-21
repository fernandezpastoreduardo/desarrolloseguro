import { describe, expect, it } from "vitest";
import { checkPublicAuditV2AccessibilityLinkOrButtonNames } from "./public-audit-v2-accessibility-check-link-or-button-name.js";
import { elementFixture, OBSERVED } from "./public-audit-v2-accessibility-check-fixtures.js";

function run(elements: Parameters<typeof checkPublicAuditV2AccessibilityLinkOrButtonNames>[0]["elements"]) {
  return checkPublicAuditV2AccessibilityLinkOrButtonNames({ observation: OBSERVED, elements });
}

describe("checkPublicAuditV2AccessibilityLinkOrButtonNames (2.4.4, 4.1.2)", () => {
  it("passes a link with text as accessible name", () => {
    expect(run([elementFixture("a", { attributes: { href: "/privacidad" }, accessibleName: "Privacidad", nameSource: "content" })]).state)
      .toBe("evaluated_pass");
  });

  it("reports a link with href and no accessible name, counting it as a link", () => {
    const outcome = run([elementFixture("a", { attributes: { href: "/x" } })]);
    expect(outcome.state).toBe("evaluated_issue");
    expect(outcome.counts).toEqual({ links: 1, buttons: 0 });
    expect(outcome.candidates).toEqual([
      { element: { tag: "a", position: 0, attributeNames: ["href"] }, fragment: "<a>" },
    ]);
  });

  it("does not consider an a element without href as a link", () => {
    expect(run([elementFixture("a", { attributes: { name: "ancla" } })]).state).toBe("evaluated_pass");
  });

  it("passes an icon button named by aria-label", () => {
    expect(run([elementFixture("button", { attributes: { "aria-label": "Cerrar" }, accessibleName: "Cerrar", nameSource: "aria-label" })]).state)
      .toBe("evaluated_pass");
  });

  it("passes an icon named by aria-labelledby on a link", () => {
    expect(run([elementFixture("a", { attributes: { href: "/x" }, accessibleName: "Inicio", nameSource: "aria-labelledby" })]).state)
      .toBe("evaluated_pass");
  });

  it("reports a button without name, counting it as a button", () => {
    const outcome = run([elementFixture("button")]);
    expect(outcome.counts).toEqual({ links: 0, buttons: 1 });
  });

  it("treats a name made only of spaces as missing", () => {
    expect(run([elementFixture("button", { accessibleName: " \n ", nameSource: "content" })]).state)
      .toBe("evaluated_issue");
  });

  it("classifies elements with a role of link or button, and role=button wins over the tag", () => {
    const outcome = run([
      elementFixture("div", { attributes: { role: "link" } }),
      elementFixture("span", { attributes: { role: " Button " } }),
      elementFixture("a", { attributes: { href: "/y", role: "button" } }),
      elementFixture("button", { attributes: { role: "link" } }),
    ]);
    expect(outcome.counts).toEqual({ links: 1, buttons: 3 });
  });

  it("ignores elements with no interactive role or tag", () => {
    expect(run([elementFixture("div"), elementFixture("p", { attributes: { role: "note" } })]).state)
      .toBe("evaluated_pass");
  });

  it("excludes hidden links and buttons from the check", () => {
    expect(run([elementFixture("a", { attributes: { href: "/x" }, hidden: true }), elementFixture("button", { hidden: true })]).state)
      .toBe("evaluated_pass");
  });

  it("keeps the count of links and buttons separate among several missing names", () => {
    const outcome = run([
      elementFixture("a", { position: 1, attributes: { href: "/1" } }),
      elementFixture("a", { position: 2, attributes: { href: "/2" }, accessibleName: "Dos", nameSource: "content" }),
      elementFixture("button", { position: 3 }),
      elementFixture("button", { position: 4 }),
      elementFixture("a", { position: 5, attributes: { href: "/3" } }),
    ]);
    expect(outcome.counts).toEqual({ links: 2, buttons: 2 });
    expect(outcome.candidates.map((candidate) => candidate.element.position)).toEqual([1, 3, 4, 5]);
  });

  it("is not evaluable when the page is blocked, and never passes", () => {
    const outcome = checkPublicAuditV2AccessibilityLinkOrButtonNames({
      observation: { status: "blocked", reasonCode: "access_wall" },
      elements: [elementFixture("button")],
    });
    expect(outcome.state).toBe("not_evaluable");
    expect(outcome.counts).toBeNull();
  });
});
