import { describe, expect, it } from "vitest";
import * as copy from "../../copy/transparency-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { REPORT_BLOCKS } from "../report-block-registry.js";
import { TRANSPARENCY_CASES } from "./transparency-fixtures.js";
import { selectTransparency } from "./transparency-presenter.js";

const report = (transparencyMeasurement?: unknown) =>
  ({ policyVersion: "public-audit-published-report-v2", transparencyMeasurement }) as unknown as PublicAuditReport;

describe("presentador de Transparencia (spec TR1)", () => {
  it("sin el campo no hay bloque, y el bloque está registrado", () => {
    expect(selectTransparency(report())).toBeNull();
    expect(REPORT_BLOCKS.map(({ id }) => id)).toContain("transparency");
  });

  it("presenta nota propia, cobertura, señales y categorías con recuentos", () => {
    const model = selectTransparency(report(TRANSPARENCY_CASES.full()))!;

    // A3 10 + aviso y socios (B 40 + C 25, techo conjunto 45).
    expect(model).toMatchObject({
      score: "45 de 100", provisional: true, state: "incomplete", coverage: "10 de 14 comprobaciones resueltas.",
      partnerLines: ["Socios en el panel del aviso: 812.", "Socios en la señal TCF del sitio: 790."],
      notes: ["La lista puede estar incompleta: no tenemos información de 3 de 812 socios."],
      source: expect.stringContaining("aviso de consentimiento de este sitio"),
    });
    expect(model.signals.map(({ code }) => code)).toEqual(["TR-A3", "TR-B1", "TR-B2", "TR-C1", "TR-C2"]);
    expect(model.signals[1]!.text).toBe("Aceptar: 1 clic. Rechazar: 3 clics.");
    expect(model.data[0]).toMatchObject({ label: "Tu dirección IP", declared: "2 de 812 socios lo declaran" });
    expect(model.data.at(-1)!.label).toBe("Categoría no reconocida (número 99)");
    expect(model.actions).toHaveLength(5);
  });

  it("sin número de clics de rechazo dice dónde no está, sin inventarlo", () => {
    const measurement = TRANSPARENCY_CASES.clean();
    measurement.signals = measurement.signals.map((signal) => signal.code === "TR-B1"
      ? { code: "TR-B1", state: "detected", clicks: { accept: 1, reject: null, rejectOnFirstLayer: false } }
      : signal);
    expect(selectTransparency(report(measurement))!.signals[0]!.text).toBe("Aceptar: 1 clic. Rechazar no está en la primera capa.");
  });

  it("sin lista no afirma categorías; sin ninguna señal observada no hay nota", () => {
    expect(selectTransparency(report(TRANSPARENCY_CASES.clean()))).toMatchObject({
      score: "100 de 100", data: [], partnerLines: ["Socios en el panel del aviso: 3."],
      notes: ["Este aviso no presenta una lista de socios en lo que hemos examinado."],
    });
    expect(selectTransparency(report(TRANSPARENCY_CASES.none()))).toMatchObject({
      score: "Sin nota", provisional: false, state: "not-measured", source: null,
    });
  });

  it("ningún texto usa términos prohibidos ni cuantías, ni cita la lista oficial", () => {
    const texts = JSON.stringify([
      copy, Object.values(TRANSPARENCY_CASES).map((build) => selectTransparency(report(build()))),
      copy.TRANSPARENCY_SIGNAL_TEXTS["TR-B1"](1, 3), copy.TRANSPARENCY_SIGNAL_TEXTS["TR-B2"](2), copy.TRANSPARENCY_SIGNAL_TEXTS["TR-C2"](2),
    ]);
    expect(texts).not.toMatch(/ilegal|vende datos|abusiv|engañ|dark pattern|cumpl|sanci|€|GVL|proveedores TCF/iu);
  });
});

describe("presentador de Transparencia: socios y pago", () => {
  it("dice cuántos socios declara y que rechazar es de pago, sin hablar de límites legales ni de medias", () => {
    const measurement = TRANSPARENCY_CASES.clean();
    measurement.signals = measurement.signals.map((signal) => signal.code === "TR-C1"
      ? { code: "TR-C1", state: "detected", count: 889 }
      : signal.code === "TR-B4" ? { code: "TR-B4", state: "detected" } : signal);
    const texts = selectTransparency(report(measurement))!.signals.map(({ text }) => text);
    expect(texts).toEqual([
      "En el primer paso del aviso, rechazar es de pago y no hemos visto una opción gratuita.",
      "Socios declarados: 889. Restamos a partir de 251; es un criterio interno de nuestro método.",
    ]);
    expect(texts.join(" ")).not.toMatch(/legal|máximo|límite|media|permitid/iu);
  });
});

describe("presentador de Transparencia: procedencia de la cifra de socios", () => {
  it.each([
    [{ panel: 812, tcfString: 790 }, ["Socios en el panel del aviso: 812.", "Socios en la señal TCF del sitio: 790."]],
    [{ panel: null, tcfString: 790 }, ["Socios en la señal TCF del sitio: 790."]],
    [{ panel: 812, tcfString: null }, ["Socios en el panel del aviso: 812."]],
  ])("%j dice de dónde sale cada cifra", (partnerCounts, lines) => {
    const measurement = TRANSPARENCY_CASES.full();
    measurement.declaration = { ...measurement.declaration!, partnerCounts };
    expect(selectTransparency(report(measurement))!.partnerLines).toEqual(lines);
  });
});

describe("presentador de Transparencia: qué restó, qué no se midió y «no aplica»", () => {
  it("cada señal dice cuánto resta y lo no medido aparece como «No medido» sin restar", () => {
    const model = selectTransparency(report(TRANSPARENCY_CASES.full()))!;

    expect(model.signals.find(({ code }) => code === "TR-C1")!.points).toBe("Resta 20 puntos.");
    expect(model.signals.find(({ code }) => code === "TR-C2")!.points).toBe("Resta 5 puntos.");
    expect(model.capNote).toBe("Las señales suman 75 puntos; por los máximos de cada grupo se restan 55.");
    expect(model.unmeasured).toEqual([
      "No se ofrece un rechazo claro", "Publicidad o seguimiento tras elegir solo lo funcional",
      "Identificación del responsable en el aviso", "Para qué se usan los datos",
    ]);
  });

  it("sin aviso ni socios dice «No aplica», sin cifra", () => {
    const measurement = TRANSPARENCY_CASES.clean();
    measurement.signals = measurement.signals.map(({ code, state }) => /^TR-(A3|A4|B|C)/u.test(code)
      ? { code, state: "not_applicable" } : { code, state });
    measurement.declaration = null;
    expect(selectTransparency(report(measurement))).toMatchObject({ score: "No aplica", state: "not-applicable" });
  });
});
