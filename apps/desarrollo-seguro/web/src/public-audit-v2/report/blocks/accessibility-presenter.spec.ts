import { describe, expect, it } from "vitest";
import { ACCESSIBILITY_APPROVED_COPY, ACCESSIBILITY_PROVISIONAL_COPY } from "../../copy/accessibility-copy.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { ACCESSIBILITY_CASES } from "./accessibility-fixtures.js";
import { selectAccessibility } from "./accessibility-presenter.js";
import { reportWithAccessibility } from "./accessibility-report-fixture.js";

const select = (id: keyof typeof ACCESSIBILITY_CASES) => selectAccessibility(reportWithAccessibility(ACCESSIBILITY_CASES[id]()));
const model = (id: keyof typeof ACCESSIBILITY_CASES) => {
  const result = select(id);
  if (result === null) throw new Error("modelo ausente");
  return result;
};

describe("presentador del bloque de accesibilidad", () => {
  it("sin accessibilityMeasurements (o lista vacía) no hay modelo y el bloque no se pinta", () => {
    expect(selectAccessibility(publicAuditReportV2Fixture())).toBeNull();
    expect(select("empty")).toBeNull();
  });

  it("dos perfiles con incidencias: solo las confirmadas, en el orden de la lista cerrada, y A3 bajo cada perfil", () => {
    const result = model("issues");
    expect(result.state).toBe("measured");
    expect(result.globalNoIssues).toBeNull();
    expect(result.profiles.map(({ profile, state }) => [profile, state])).toEqual([["mobile", "measured"], ["desktop", "measured"]]);
    expect(result.profiles[0].facts.map((fact) => fact.code)).toEqual([
      "image_text_alternative_missing", "form_field_name_missing", "link_or_button_name_missing", "viewport_zoom_restricted",
    ]);
    expect(result.profiles[1].facts).toHaveLength(3);
    expect(result.profiles.map((profile) => profile.note)).toEqual([ACCESSIBILITY_PROVISIONAL_COPY.restWithoutIncidents, ACCESSIBILITY_PROVISIONAL_COPY.restWithoutIncidents]);
  });

  it("los hechos llevan título aprobado, texto con recuento, fichas, nota y referencia", () => {
    const links = model("issues").profiles[0].facts[2];
    expect(links).toMatchObject({
      kind: "issue", title: ACCESSIBILITY_APPROVED_COPY.checks.link_or_button_name_missing.title,
      note: ACCESSIBILITY_APPROVED_COPY.checks.link_or_button_name_missing.note, reference: "WCAG 2.4.4 y 4.1.2",
    });
    expect(links.kind === "issue" && links.text).toContain("3 enlaces y 1 botón");
    expect(links.kind === "issue" && links.tiles.map((tile) => tile.value)).toEqual(["3", "1"]);
  });

  it("ambos perfiles sin incidencias: texto global aprobado y ningún texto por perfil (A6)", () => {
    const result = model("clean");
    expect(result.globalNoIssues).toBe(ACCESSIBILITY_APPROVED_COPY.noIssues);
    expect(result.profiles.every((profile) => profile.facts.length === 0 && profile.note === null)).toBe(true);
  });

  it("un perfil con incidencias y otro sin: no hay texto global y el limpio usa A4", () => {
    const result = model("noeval");
    expect(result.globalNoIssues).toBeNull();
    expect(result.profiles[1].note).toBe(ACCESSIBILITY_PROVISIONAL_COPY.profileWithoutIncidents);
  });

  it("una comprobación no completada en un perfil medido figura «No evaluada» sin causa", () => {
    const facts = model("noeval").profiles[0].facts;
    expect(facts[0]).toEqual({ kind: "not-evaluated", code: "form_field_name_missing", name: ACCESSIBILITY_PROVISIONAL_COPY.checkNames.form_field_name_missing });
    expect(facts[1]).toMatchObject({ kind: "issue", code: "link_or_button_name_missing" });
    expect(JSON.stringify(facts[0])).not.toMatch(/time_limit|internal_error|access_wall/u);
  });

  it("un candidato no confirmado solo cuenta como pendiente (A5) y impide el texto global", () => {
    const result = model("unconfirmed");
    expect(result.profiles[0]).toMatchObject({ facts: [], note: ACCESSIBILITY_PROVISIONAL_COPY.unconfirmedCandidate });
    expect(result.globalNoIssues).toBeNull();
    expect(result.profiles[1].note).toBe(ACCESSIBILITY_PROVISIONAL_COPY.profileWithoutIncidents);
  });

  it("un perfil sin medir (Q5): «No medido», sin hechos ni texto, y el bloque queda Incompleto", () => {
    const result = model("single");
    expect(result.state).toBe("incomplete");
    expect(result.profiles[0]).toMatchObject({ profile: "mobile", state: "not-measured", facts: [], note: null });
    expect(result.profiles[1].facts.map((fact) => fact.code)).toEqual(["language_not_declared", "page_title_missing"]);
  });

  it("ningún perfil medido: bloque «No medido», sin hechos y sin texto global", () => {
    const result = model("none");
    expect(result.state).toBe("not-measured");
    expect(result.globalNoIssues).toBeNull();
    expect(result.profiles.every((profile) => profile.state === "not-measured" && profile.facts.length === 0)).toBe(true);
  });

  it("N = 1 frente a N > 1 en el texto de las incidencias", () => {
    const facts = model("singular").profiles[0].facts;
    const texts = facts.map((fact) => (fact.kind === "issue" ? fact.text : ""));
    expect(texts[0]).toMatch(/^Se ha detectado 1 elemento de imagen para el que /u);
    expect(texts[1]).toMatch(/^Se ha detectado 1 campo de formulario para el que /u);
    expect(texts[2]).toMatch(/^Se han detectado 1 enlace y 1 botón cuyo /u);
    expect(model("issues").profiles[0].facts[1]).toMatchObject({ text: expect.stringContaining("Se han detectado 2 campos") });
  });

  it("detalle técnico: versiones, fecha y valores crudos con los criterios WCAG, sin inventar evidenceRef", () => {
    const technical = model("issues").technical[0];
    expect(technical.fields.map((field) => field.label)).toEqual(["measurementVersion", "referenceVersion", "status", "observedAt", "noIssuesPublished"]);
    expect(technical.checks).toHaveLength(6);
    expect(technical.checks[3]).toMatchObject({ code: "form_field_name_missing", state: "confirmed_issue", variant: "null", counts: '{"fields":2}', reference: "1.3.1 A · 3.3.2 A · 4.1.2 A" });
  });
});
