import { describe, expect, it } from "vitest";
import { ACCESSIBILITY_APPROVED_COPY } from "../../copy/accessibility-copy.js";
import { check } from "./accessibility-fixtures.js";
import { formatObservedAt, issueText, issueTiles } from "./accessibility-text.js";

describe("texto de las incidencias (literal aprobado con recuento)", () => {
  it("con N distinto de 1 el literal queda intacto, solo con el número", () => {
    const text = issueText(check("form_field_name_missing", "confirmed_issue", { fields: 2 }));
    expect(text).toBe(ACCESSIBILITY_APPROVED_COPY.checks.form_field_name_missing.text.replace("{N}", "2"));
  });

  it("con N = 1 concuerda en singular (A7, dictamen n.º 18), también en la variante solo alt", () => {
    expect(issueText(check("form_field_name_missing", "confirmed_issue", { fields: 1 }))).toMatch(/^Se ha detectado 1 campo de formulario para el que /u);
    expect(issueText(check("image_text_alternative_missing", "confirmed_issue", { images: 1 }))).toMatch(/^Se ha detectado 1 elemento de imagen para el que /u);
    expect(issueText(check("image_text_alternative_missing", "confirmed_issue", { images: 1 }, "alt_attribute_only"))).toBe("Se ha detectado 1 imagen sin atributo alt en la página analizada.");
    expect(issueText(check("image_text_alternative_missing", "confirmed_issue", { images: 12 }, "alt_attribute_only"))).toBe("Se han detectado 12 imágenes sin atributo alt en la página analizada.");
  });

  it("enlaces y botones: concuerda cada sustantivo y el verbo con el total, y admite cero", () => {
    expect(issueText(check("link_or_button_name_missing", "confirmed_issue", { links: 3, buttons: 1 }))).toMatch(/^Se han detectado 3 enlaces y 1 botón cuyo nombre accesible/u);
    expect(issueText(check("link_or_button_name_missing", "confirmed_issue", { links: 1, buttons: 0 }))).toMatch(/^Se ha detectado 1 enlace y 0 botones cuyo/u);
    expect(issueText(check("link_or_button_name_missing", "confirmed_issue", { links: 0, buttons: 1 }))).toMatch(/^Se ha detectado 0 enlaces y 1 botón cuyo/u);
    expect(issueText(check("link_or_button_name_missing", "confirmed_issue", { links: 1, buttons: 1 }))).toMatch(/^Se han detectado 1 enlace y 1 botón cuyo/u);
    expect(issueText(check("link_or_button_name_missing", "confirmed_issue", { links: 11, buttons: 1 }))).toMatch(/^Se han detectado 11 enlaces y 1 botón cuyo/u);
  });

  it("las comprobaciones sin recuento publican su literal", () => {
    expect(issueText(check("viewport_zoom_restricted", "confirmed_issue"))).toBe(ACCESSIBILITY_APPROVED_COPY.checks.viewport_zoom_restricted.text);
  });

  it("un recuento ausente es un error de entrada, no se rellena", () => {
    expect(() => issueText(check("form_field_name_missing", "confirmed_issue"))).toThrow("accessibility_count_missing:form_field_name_missing:fields");
  });

  it("fichas de recuento con rótulo en singular o plural", () => {
    expect(issueTiles(check("link_or_button_name_missing", "confirmed_issue", { links: 3, buttons: 1 }))).toEqual([
      { key: "links", value: "3", label: "enlaces" },
      { key: "buttons", value: "1", label: "botón" },
    ]);
    expect(issueTiles(check("page_title_missing", "confirmed_issue"))).toEqual([]);
  });

  it("formatea el instante de observación en UTC", () => {
    expect(formatObservedAt("2026-12-22T10:44:12.000Z")).toBe("2026-12-22 10:44 UTC");
  });
});
