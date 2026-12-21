import { describe, expect, it } from "vitest";
import { checkPublicAuditV2AccessibilityFormFieldNames } from "./public-audit-v2-accessibility-check-form-field-name.js";
import { elementFixture, OBSERVED } from "./public-audit-v2-accessibility-check-fixtures.js";

function run(elements: Parameters<typeof checkPublicAuditV2AccessibilityFormFieldNames>[0]["elements"]) {
  return checkPublicAuditV2AccessibilityFormFieldNames({ observation: OBSERVED, elements });
}

describe("checkPublicAuditV2AccessibilityFormFieldNames (1.3.1, 3.3.2, 4.1.2)", () => {
  it("passes a field named by an associated label", () => {
    expect(run([elementFixture("input", { attributes: { type: "email" }, accessibleName: "Correo", nameSource: "label" })]).state)
      .toBe("evaluated_pass");
  });

  it("passes a field named by aria-label or aria-labelledby", () => {
    for (const nameSource of ["aria-label", "aria-labelledby"] as const) {
      expect(run([elementFixture("textarea", { accessibleName: "Mensaje", nameSource })]).state, nameSource)
        .toBe("evaluated_pass");
    }
  });

  it("does not accept placeholder, title or content as the name of a field", () => {
    for (const nameSource of ["placeholder", "title", "content"] as const) {
      const outcome = run([elementFixture("input", { accessibleName: "Buscar", nameSource })]);
      expect(outcome.state, nameSource).toBe("evaluated_issue");
      expect(outcome.counts).toEqual({ fields: 1 });
    }
  });

  it("reports a field without any name with the count of fields and the element candidate", () => {
    const outcome = run([elementFixture("select", { attributes: { name: "pais" } })]);
    expect(outcome.state).toBe("evaluated_issue");
    expect(outcome.counts).toEqual({ fields: 1 });
    expect(outcome.candidates).toEqual([
      { element: { tag: "select", position: 0, attributeNames: ["name"] }, fragment: "<select>" },
    ]);
  });

  it("treats an accessible name made only of spaces as missing", () => {
    expect(run([elementFixture("input", { accessibleName: "  ", nameSource: "label" })]).state).toBe("evaluated_issue");
  });

  it("checks inputs of type text by default (no type attribute) and textarea and select", () => {
    const outcome = run([
      elementFixture("input"),
      elementFixture("textarea"),
      elementFixture("select"),
    ]);
    expect(outcome.counts).toEqual({ fields: 3 });
  });

  it("excludes the input types hidden, submit, button, reset and image, whatever their case", () => {
    const excluded = ["hidden", "submit", "button", "reset", "image", "SUBMIT", "Reset"].map((type) =>
      elementFixture("input", { attributes: { type } }),
    );
    expect(run(excluded).state).toBe("evaluated_pass");
  });

  it("excludes hidden fields from the check", () => {
    expect(run([elementFixture("input", { hidden: true })]).state).toBe("evaluated_pass");
  });

  it("counts only the unnamed fields among several", () => {
    const outcome = run([
      elementFixture("input", { position: 1, accessibleName: "Nombre", nameSource: "label" }),
      elementFixture("input", { position: 2 }),
      elementFixture("textarea", { position: 3, accessibleName: "Notas", nameSource: "aria-labelledby" }),
      elementFixture("select", { position: 4 }),
    ]);
    expect(outcome.counts).toEqual({ fields: 2 });
    expect(outcome.candidates.map((candidate) => candidate.element.position)).toEqual([2, 4]);
  });

  it("ignores elements that are not form fields", () => {
    expect(run([elementFixture("div"), elementFixture("span")]).state).toBe("evaluated_pass");
  });

  it("is not evaluable behind a protection block", () => {
    const outcome = checkPublicAuditV2AccessibilityFormFieldNames({
      observation: { status: "blocked", reasonCode: "protection_block" },
      elements: [elementFixture("input")],
    });
    expect(outcome).toEqual({ state: "not_evaluable", reasonCode: "protection_block", candidates: [], counts: null, variant: null });
  });
});
