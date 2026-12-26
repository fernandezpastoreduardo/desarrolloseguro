import { describe, expect, it } from "vitest";
import { ACCESSIBILITY_APPROVED_COPY, ACCESSIBILITY_D18_APPROVED_COPY } from "../../copy/accessibility-copy.js";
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

  it("dos perfiles con incidencias: solo las confirmadas, en el orden de la lista cerrada, y sin texto de «demás comprobaciones» (A3)", () => {
    const result = model("issues");
    expect(result.state).toBe("measured");
    expect(result.globalNoIssues).toBeNull();
    expect(result.profiles.map(({ profile, state }) => [profile, state])).toEqual([["mobile", "measured"], ["desktop", "measured"]]);
    expect(result.profiles[0].facts.map((fact) => fact.code)).toEqual([
      "image_text_alternative_missing", "form_field_name_missing", "link_or_button_name_missing", "viewport_zoom_restricted",
    ]);
    expect(result.profiles[1].facts).toHaveLength(3);
    expect(result.profiles.map((profile) => profile.note)).toEqual([null, null]);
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

  it("ambos perfiles sin incidencias: texto global aprobado y A4 por perfil, sin filas favorables", () => {
    const result = model("clean");
    expect(result.globalNoIssues).toBe(ACCESSIBILITY_APPROVED_COPY.noIssues);
    expect(result.profiles.every((profile) => profile.facts.length === 0 && profile.note === ACCESSIBILITY_D18_APPROVED_COPY.profileWithoutIncidents)).toBe(true);
  });

  it("un perfil con incidencias y otro sin: no hay texto global y el limpio usa A4 y el que tiene hechos no", () => {
    const result = model("noeval");
    expect(result.globalNoIssues).toBeNull();
    expect(result.profiles[0].note).toBeNull();
    expect(result.profiles[1].note).toBe(ACCESSIBILITY_D18_APPROVED_COPY.profileWithoutIncidents);
  });

  it("una comprobación no completada en un perfil medido figura «No evaluada» sin causa", () => {
    const facts = model("noeval").profiles[0].facts;
    expect(facts[0]).toEqual({
      kind: "not-evaluated", code: "form_field_name_missing", name: "Nombre accesible de los campos de formulario", criterion: "WCAG 4.1.2", noticeCovering: false,
    });
    expect(facts[1]).toMatchObject({ kind: "issue", code: "link_or_button_name_missing" });
    expect(JSON.stringify(facts[0])).not.toMatch(/time_limit|internal_error|access_wall/u);
  });

  it("A4 solo con al menos una comprobación evaluada: un perfil con las seis «No evaluada» no lo lleva", () => {
    const profile = model("allnoeval").profiles[0];
    expect(profile.facts).toHaveLength(6);
    expect(profile.facts.every((fact) => fact.kind === "not-evaluated")).toBe(true);
    expect(profile.note).toBeNull();
    expect(model("allnoeval").profiles[1].note).toBe(ACCESSIBILITY_D18_APPROVED_COPY.profileWithoutIncidents);
  });

  it("nada sobre pendientes: un candidato no confirmado no se distingue en el contrato y no se infiere (A5)", () => {
    const result = model("unconfirmed");
    expect(result.globalNoIssues).toBeNull();
    expect(result.profiles[0]).toMatchObject({ facts: [], note: ACCESSIBILITY_D18_APPROVED_COPY.profileWithoutIncidents });
    expect(JSON.stringify(result)).not.toMatch(/pendiente/iu);
  });

  it("un perfil sin medir (Q5): «No medido», sin hechos, texto ni fecha, y el bloque queda Incompleto", () => {
    const result = model("single");
    expect(result.state).toBe("incomplete");
    expect(result.profiles[0]).toMatchObject({ profile: "mobile", state: "not-measured", facts: [], note: null, observedAt: null, observedAtText: null });
    expect(result.profiles[1]).toMatchObject({ state: "measured", observedAt: "2026-12-22T10:44:31.000Z" });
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

  it("detalle técnico: versiones, fecha y valores con los criterios WCAG, sin nombres del contrato ni «null» ni evidenceRef", () => {
    const technical = model("issues").technical[0];
    expect(technical.fields.map((field) => field.label)).toEqual([
      "Versión de la medición", "Versión de la referencia WCAG", "Estado de la medición", "Instante de la observación (UTC)", "Todas las comprobaciones sin incidencia",
    ]);
    expect(technical.checks).toHaveLength(6);
    expect(technical.checks[3]).toMatchObject({
      code: "form_field_name_missing", check: "Nombre accesible de los campos de formulario", state: "Incidencia confirmada",
      variant: "Sin dato", counts: "campos de formulario: 2", reference: "1.3.1 A · 3.3.2 A · 4.1.2 A",
    });
    expect(JSON.stringify(technical)).not.toMatch(/null|noIssuesPublished|measurementVersion|confirmed_issue/u);
  });

  it("el detalle técnico de un perfil no medido no publica la fecha del intento fallido (A9)", () => {
    const failed = model("single").technical[0];
    expect(failed.fields.map((field) => field.label)).not.toContain("Instante de la observación (UTC)");
    expect(failed.fields[2]).toEqual({ label: "Estado de la medición", value: "No medido" });
  });

  it("enlaces y botones: el verbo concuerda con el total (A7)", () => {
    const text = (id: "oneLink", index: number) => {
      const fact = model(id).profiles[index].facts[0];
      return fact.kind === "issue" ? fact.text : "";
    };
    expect(text("oneLink", 0)).toMatch(/^Se ha detectado 1 enlace y 0 botones cuyo /u);
    expect(text("oneLink", 1)).toMatch(/^Se ha detectado 0 enlaces y 1 botón cuyo /u);
  });
});

describe("causa de «No evaluada»", () => {
  it("un aviso que cubría la página se declara; sin causa queda el texto general", () => {
    const rows = ACCESSIBILITY_CASES.noeval();
    const covered = rows.map((row) => ({
      ...row,
      checks: row.checks.map((c) => c.state === "not_evaluated" ? { ...c, cause: "notice_covering_page" as const } : c),
    }));
    const facts = selectAccessibility(reportWithAccessibility(covered))?.profiles[0].facts ?? [];
    expect(facts[0]).toMatchObject({ kind: "not-evaluated", noticeCovering: true });
    expect(model("noeval").profiles[0].facts[0]).toMatchObject({ noticeCovering: false });
  });
});
