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
      score: "45 de 100", provisional: true, state: "incomplete", coverage: "10 de 14 comprobaciones aplicables medidas.",
      partnerLines: ["Socios en el panel del aviso: 812.", "Socios en la señal TCF del sitio: 790.",
        "El aviso y la lista técnica dan cifras distintas. Contamos la que el aviso enseña a quien visita la web."],
      notes: ["La lista puede estar incompleta: no tenemos información de 3 de 812 socios."],
      source: expect.stringContaining("copia de la lista de proveedores"),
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
      copy.TRANSPARENCY_SIGNAL_TEXTS["TR-B6"]("Solo cookies técnicas"),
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
      "Para rechazar en la primera capa se ofrece una alternativa de pago. Este informe no determina por sí solo si la elección resultante es jurídicamente válida.",
      "Resta a partir de 251 socios declarados: es un criterio interno de transparencia.",
    ]);
    expect(texts.join(" ")).not.toMatch(/legal|máximo|límite|media|permitid/iu);
  });
});

describe("presentador de Transparencia: procedencia de la cifra de socios", () => {
  it.each([
    [{ panel: 812, tcfString: 790 }, ["Socios en el panel del aviso: 812.", "Socios en la señal TCF del sitio: 790.",
      "El aviso y la lista técnica dan cifras distintas. Contamos la que el aviso enseña a quien visita la web."]],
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

    expect(model.signals.find(({ code }) => code === "TR-C1")!.points).toBe("Resta 30 puntos.");
    expect(model.signals.find(({ code }) => code === "TR-C2")!.points).toBe("Resta 5 puntos.");
    expect(model.capNote).toBe("Las señales suman 85 puntos; por los máximos de cada grupo se restan 55.");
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
    expect(selectTransparency(report(measurement))).toMatchObject({ score: "No aplica", state: "not-applicable", notes: [] });
  });

  it("sin declaración y con comprobaciones aplicables sigue diciendo que no se pudo leer", () => {
    const measurement = TRANSPARENCY_CASES.clean();
    measurement.declaration = null;
    expect(selectTransparency(report(measurement))!.notes).toEqual(["No hemos podido leer la declaración de socios de este sitio."]);
  });
});

describe("presentador de Transparencia: literales de los dictámenes 43 y 46", () => {
  const statement = (count: number) => `El sitio declara ${count} socios en su gestor de consentimiento. No conocemos un número máximo fijado por la normativa. Cuantos más destinatarios se incluyen, más difícil puede resultar comprender de forma específica a quiénes alcanza la elección del usuario. Esta observación es informativa y no determina por sí sola la validez del consentimiento.`;

  it("§8: con la cifra declarada, reste o no (la del aviso si difieren)", () => {
    expect(selectTransparency(report(TRANSPARENCY_CASES.clean()))!.partnerStatement).toBe(statement(3));
    expect(selectTransparency(report(TRANSPARENCY_CASES.full()))!.partnerStatement).toBe(statement(812));
    expect(selectTransparency(report(TRANSPARENCY_CASES.none()))!.partnerStatement).toBeNull();
  });

  it("§10: la fuente de la lista, con la fecha, solo cuando la lista se leyó", () => {
    const { source, disclaimer } = selectTransparency(report(TRANSPARENCY_CASES.full()))!;
    expect(source).toMatch(/^Fuente: copia de la lista de proveedores cargada por el gestor de consentimiento del sitio durante la observación \(.+\)\. La información describe declaraciones del CMP y no acredita por sí sola que todos los proveedores hayan recibido datos\.$/u);
    expect(disclaimer).toBeNull();
    expect(selectTransparency(report(TRANSPARENCY_CASES.clean()))!.source).toMatch(/^Fuente: aviso de consentimiento de este sitio/u);
  });

  it("#46: TR-B5 es el literal de «Rechazar» ausente", () => {
    expect(copy.TRANSPARENCY_SIGNAL_TEXTS["TR-B5"]).toBe("El aviso no ofrecía una opción denominada «Rechazar».");
  });

  it("#46: TR-B6 cita el rótulo del botón que se pulsó, sea cual sea", () => {
    const measurement = TRANSPARENCY_CASES.clean();
    measurement.signals = measurement.signals.map((signal) => signal.code === "TR-B6" ? { code: "TR-B6", state: "detected" } : signal);
    for (const buttonLabel of ["Solo cookies técnicas", "Aceptar necesarias"]) {
      const model = selectTransparency({ ...report(measurement), consentChoice: { buttonLabel } } as unknown as PublicAuditReport)!;
      expect(model.signals.find(({ code }) => code === "TR-B6")!.text).toBe(`Después de seleccionar «${buttonLabel}», se observaron tecnologías de seguimiento o publicidad que continuaron instalándose o transmitiéndose. Este resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa.`);
    }
    expect(() => selectTransparency(report(measurement))).toThrow("transparency_tr_b6_without_button_label");
  });
});

describe("presentador de Transparencia: sin cobertura suficiente", () => {
  it("«Sin nota», con el hecho y lo que restaría, lo medido y lo que falta", () => {
    const measurement = TRANSPARENCY_CASES.none();
    measurement.signals = measurement.signals.map((signal) => signal.code === "TR-B4"
      ? { code: "TR-B4", state: "detected" }
      : signal.code === "TR-A1" ? { code: "TR-A1", state: "not_detected" } : signal);
    const model = selectTransparency(report(measurement))!;

    expect(model).toMatchObject({ score: "Sin nota", capNote: null, coverage: "2 de 14 comprobaciones aplicables medidas." });
    expect(model.signals.map(({ points }) => points)).toEqual(["Restaría 25 puntos."]);
    expect(model.measured).toEqual(["Enlace a la política de privacidad"]);
    expect(model.unmeasured).toHaveLength(12);
  });
});

describe("presentador de Transparencia: política no localizada (dictamen 52)", () => {
  it("los dos literales, según se leyeran o no los textos legales", () => {
    expect(copy.TRANSPARENCY_SIGNAL_TEXTS["TR-A1"](false)).toBe("No hemos encontrado en la portada un enlace a una política de privacidad durante la observación.");
    expect(copy.TRANSPARENCY_SIGNAL_TEXTS["TR-A1"](true)).toBe("Los textos legales enlazados desde la portada no incluyen un apartado de privacidad que hayamos podido reconocer durante el análisis.");
    });
  });

describe("presentador de Transparencia: datos que el sitio declara compartir al aceptar", () => {
  const model = (declaredData?: unknown) =>
    selectTransparency(report({ ...TRANSPARENCY_CASES.clean(), ...(declaredData === undefined ? {} : { declaredData }) }))!;

  it("los lista en lenguaje llano, con la frase del sitio atribuida y dónde la dice", () => {
    expect(model({ sourcesRead: ["notice", "panel", "linked_text"], items: [
      { code: "ip_address", sources: ["notice", "linked_text"], quote: { source: "notice", text: "Tratamos su IP." } },
      { code: "browsing_data", sources: ["panel"], quote: null },
      { code: "email", sources: ["linked_text"], quote: null },
    ] }).declaredData).toEqual({
      items: [
        { code: "ip_address", label: "Tu dirección IP", source: "Lo dice el aviso y un texto de cookies enlazado desde él.",
          quote: { intro: "El sitio lo dice así en el aviso:", text: "Tratamos su IP." } },
        { code: "browsing_data", label: "Tu navegación por la web (lo que visitas)", source: "Lo dice el panel del aviso.", quote: null },
        { code: "email", label: "Tu correo electrónico", source: "Lo dice un texto de cookies enlazado desde el aviso.", quote: null },
      ],
      notes: ["Hemos leído: el aviso, el panel del aviso y un texto de cookies enlazado desde él.",
        "Es lo que declara el propio sitio. No hemos pulsado «Aceptar» ni comprobado que se compartan. Puede haber datos que no hayamos reconocido."],
    });
  });

  it("sin nada reconocido lo dice, y un informe anterior no muestra el apartado", () => {
    expect(model({ sourcesRead: ["notice"], items: [] }).declaredData).toEqual({
      items: [], notes: ["Hemos leído: el aviso.",
        "En los textos que hemos leído no hemos reconocido qué datos declara el sitio que se comparten al aceptar."],
    });
    expect(model().declaredData).toBeNull();
  });
});
