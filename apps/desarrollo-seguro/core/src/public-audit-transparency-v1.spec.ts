import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1,
  PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1,
  calculatePublicAuditTransparencyV1,
  parsePublicAuditTransparencyMeasurementV1,
  type PublicAuditTransparencySignalCodeV1,
  type PublicAuditTransparencySignalV1,
} from "./public-audit-transparency-v1.js";

type Overrides = Partial<Record<PublicAuditTransparencySignalCodeV1, PublicAuditTransparencySignalV1>>;

const signals = (overrides: Overrides = {}, state: "not_detected" | "not_measured" | "not_applicable" = "not_detected") =>
  PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => overrides[code] ??
    // Las señales que el motor aún no expone solo pueden estar sin medir o no aplicar.
    ({ code, state: state === "not_detected" && (code === "TR-B5" || code === "TR-B6") ? "not_measured" as const : state }));
const hit = (code: PublicAuditTransparencySignalCodeV1): PublicAuditTransparencySignalV1 => {
  if (code === "TR-B1") return { code, state: "detected", clicks: { accept: 1, reject: 3, rejectOnFirstLayer: false } };
  if (code === "TR-B2" || code === "TR-C2") return { code, state: "detected", count: 2 };
  if (code === "TR-C1") return { code, state: "detected", count: 900 };
  return { code, state: "detected" };
};
const only = (...codes: PublicAuditTransparencySignalCodeV1[]) =>
  signals(Object.fromEntries(codes.map((code) => [code, hit(code)])) as Overrides);

describe("cálculo de Transparencia (spec TR1)", () => {
  it.each([
    ["TR-A1", 20], ["TR-A2", 15], ["TR-A3", 10], ["TR-A4", 5], ["TR-B1", 25], ["TR-B2", 15],
    ["TR-B3", 10], ["TR-B4", 25], ["TR-C2", 5], ["TR-D1", 10], ["TR-D2", 5],
  ] as const)("%s resta %i", (code, points) => {
    expect(calculatePublicAuditTransparencyV1(only(code)).score).toBe(100 - points);
  });

  it("la nota mínima es 15: los techos suman 85 (A 25, aviso y socios 45, D 15)", () => {
    expect(calculatePublicAuditTransparencyV1(only("TR-A1", "TR-A3", "TR-A4")).score).toBe(75);
    expect(calculatePublicAuditTransparencyV1(only("TR-B2", "TR-B3", "TR-B4")).score).toBe(60);
    expect(calculatePublicAuditTransparencyV1(PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map(hit)).score).toBe(15);
  });

  it("los socios suman a las prácticas del aviso hasta el techo conjunto de 45", () => {
    expect(calculatePublicAuditTransparencyV1(only("TR-C1", "TR-C2")).score).toBe(65);
    expect(calculatePublicAuditTransparencyV1(only("TR-B2", "TR-C1")).score).toBe(55);
    expect(calculatePublicAuditTransparencyV1(only("TR-B3", "TR-C1")).score).toBe(60);
    expect(calculatePublicAuditTransparencyV1(only("TR-B2", "TR-B4", "TR-C1", "TR-C2")).score).toBe(55);
  });

  it("un mismo hecho resta una vez", () => {
    expect(calculatePublicAuditTransparencyV1(only("TR-A1", "TR-A2")).applied).toEqual(["TR-A1"]);
    expect(calculatePublicAuditTransparencyV1(only("TR-B1", "TR-B4")).applied).toEqual(["TR-B4"]);
    expect(calculatePublicAuditTransparencyV1(only("TR-B1", "TR-B3")).applied).toEqual(["TR-B1"]);
    const sameLayer = signals({
      "TR-B1": { code: "TR-B1", state: "detected", clicks: { accept: 1, reject: 3, rejectOnFirstLayer: true } },
      "TR-B3": hit("TR-B3"),
    });
    expect(calculatePublicAuditTransparencyV1(sameLayer).applied).toEqual(["TR-B1", "TR-B3"]);
  });

  it("una señal no medida no resta, baja la cobertura y marca provisional", () => {
    const result = calculatePublicAuditTransparencyV1(signals({
      "TR-D1": { code: "TR-D1", state: "not_measured" }, "TR-D2": { code: "TR-D2", state: "not_measured" },
    }));
    expect(result).toMatchObject({ score: 100, provisional: true, coverage: { resolved: 10, total: 14 } });
  });

  it("no aplica cuenta como resuelta; sin ninguna señal observada no hay nota", () => {
    expect(calculatePublicAuditTransparencyV1(signals())).toMatchObject({ provisional: true, coverage: { resolved: 12, total: 14 } });
    expect(calculatePublicAuditTransparencyV1(signals({}, "not_measured")).score).toBeNull();
    expect(calculatePublicAuditTransparencyV1(signals({}, "not_applicable")).score).toBeNull();
  });
});

const measurement = (extra: Record<string, unknown> = {}) => ({
  measurementVersion: "public-audit-transparency-v1",
  observedAt: "2026-12-25T10:00:00.000Z",
  signals: signals(),
  declaration: {
    partnerCounts: { panel: 3, tcfString: null },
    listStatus: "read",
    list: { total: 3, withoutInformation: 1, incomplete: false, categories: [{ group: "data", id: 1, partners: 2 }] },
  },
  ...extra,
});

describe("contrato publicado de Transparencia", () => {
  it("admite la forma cerrada y la declaración ausente", () => {
    expect(parsePublicAuditTransparencyMeasurementV1(measurement())).toEqual(measurement());
    expect(parsePublicAuditTransparencyMeasurementV1(measurement({ declaration: null })).declaration).toBeNull();
  });

  it("admite un rechazo que no está en la primera capa sin número de clics conocido", () => {
    const input = measurement({ signals: signals({ "TR-B1": {
      code: "TR-B1", state: "detected", clicks: { accept: 1, reject: null, rejectOnFirstLayer: false },
    } }) });
    expect(parsePublicAuditTransparencyMeasurementV1(input)).toEqual(input);
  });

  it("los socios restan por la señal, no por la declaración", () => {
    const score = (partners: number) => calculatePublicAuditTransparencyV1(parsePublicAuditTransparencyMeasurementV1(measurement({
      declaration: { partnerCounts: { panel: partners, tcfString: null }, listStatus: "not_presented", list: null },
    })).signals).score;
    expect(score(1)).toBe(score(1000));
  });

  it.each([
    ["clave extra", measurement({ partnerNames: ["Ejemplo"] })],
    ["nombre dentro de una categoría", measurement({ declaration: { partnerCounts: { panel: 1, tcfString: null }, listStatus: "read",
      list: { total: 1, withoutInformation: 0, incomplete: false, categories: [{ group: "data", id: 1, partners: 1, names: ["x"] }] } } })],
    ["categoría sin socios", measurement({ declaration: { partnerCounts: { panel: 1, tcfString: null }, listStatus: "read",
      list: { total: 1, withoutInformation: 0, incomplete: false, categories: [{ group: "data", id: 1, partners: 0 }] } } })],
    ["más socios que el total", measurement({ declaration: { partnerCounts: { panel: 1, tcfString: null }, listStatus: "read",
      list: { total: 1, withoutInformation: 0, incomplete: false, categories: [{ group: "data", id: 1, partners: 2 }] } } })],
    ["lista sin lectura", measurement({ declaration: { partnerCounts: { panel: 1, tcfString: null }, listStatus: "unreadable",
      list: { total: 1, withoutInformation: 0, incomplete: false, categories: [] } } })],
    ["falta una señal", measurement({ signals: signals().slice(1) })],
    ["detectada sin su recuento", measurement({ signals: signals({ "TR-B2": { code: "TR-B2", state: "detected" } }) })],
    ["fecha no canónica", measurement({ observedAt: "2026-12-25" })],
  ])("rechaza %s", (_name, input) => {
    expect(() => parsePublicAuditTransparencyMeasurementV1(input)).toThrow("invalid_public_audit_transparency_v1");
  });
});

describe("socios declarados (decisión del 2026-12-25)", () => {
  const partners = (count: number) => signals({ "TR-C1": { code: "TR-C1", state: "detected", count } });

  it.each([[251, 90], [500, 90], [501, 80], [800, 80], [801, 70], [2000, 70]])("con %i socios la nota es %i", (count, score) => {
    expect(calculatePublicAuditTransparencyV1(partners(count)).score).toBe(score);
  });

  it("hasta 250 no se detecta: el contrato no admite esa señal con 250", () => {
    expect(() => parsePublicAuditTransparencyMeasurementV1(measurement({ signals: partners(250) }))).toThrow();
    expect(parsePublicAuditTransparencyMeasurementV1(measurement({ signals: partners(251) }))).toBeTruthy();
  });
});

describe("sin nada que medir y señales sin exponer (lote 11)", () => {
  const withoutMechanism = (privacy: PublicAuditTransparencySignalV1) => PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1
    .map((code) => code === "TR-A1" ? privacy : /^TR-(A3|A4|B|C)/u.test(code)
      ? { code, state: "not_applicable" as const } : { code, state: "not_measured" as const });

  it("sin aviso ni socios no hay un 100: «no aplica»; lo que sí falla se puntúa", () => {
    expect(calculatePublicAuditTransparencyV1(withoutMechanism({ code: "TR-A1", state: "not_detected" })))
      .toMatchObject({ score: null, notApplicable: true });
    const measured = withoutMechanism({ code: "TR-A1", state: "detected" })
      .map((signal) => signal.code === "TR-A2" ? { code: signal.code, state: "not_detected" as const } : signal);
    expect(calculatePublicAuditTransparencyV1(measured)).toMatchObject({ score: 80, notApplicable: false });
  });

  it("con el aviso y los socios sin medir tampoco hay un 100", () => {
    const unread = signals({ "TR-A1": { code: "TR-A1", state: "not_detected" } }, "not_measured");
    expect(calculatePublicAuditTransparencyV1(unread)).toMatchObject({ score: null, notApplicable: false });
  });

  it.each(["TR-B6"] as const)("%s solo admite «no medida» o «no aplica» mientras el motor no lo exponga", (code) => {
    const input = (state: "detected" | "not_detected" | "not_measured") =>
      measurement({ signals: signals({ [code]: { code, state } }) });
    expect(() => parsePublicAuditTransparencyMeasurementV1(input("not_measured"))).not.toThrow();
    expect(() => parsePublicAuditTransparencyMeasurementV1(input("detected"))).toThrow();
    expect(() => parsePublicAuditTransparencyMeasurementV1(input("not_detected"))).toThrow();
  });
});

describe("nota solo con la mitad de lo aplicable medido (decisión del 2026-12-25)", () => {
  const codes = PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1;
  const withMeasured = (count: number, na = 0) => codes.map((code, index) => index < na
    ? { code, state: "not_applicable" as const }
    : { code, state: index < na + count ? "not_detected" as const : "not_measured" as const });

  it("7 de 14 da nota y 6 de 14 no; lo que no aplica sale del total", () => {
    const enough = (count: number, na: number) => calculatePublicAuditTransparencyV1(withMeasured(count, na));
    // Las señales del aviso son de B y C: a partir de la quinta hay alguna medida.
    expect(enough(7, 0)).toMatchObject({ score: 100, coverage: { resolved: 7, total: 14 } });
    expect(enough(6, 0)).toMatchObject({ score: null, coverage: { resolved: 6, total: 14 } });
    expect(enough(5, 4)).toMatchObject({ score: 100, coverage: { resolved: 5, total: 10 } });
  });

  it("una resta acreditada con menos cobertura se conserva sin cifra", () => {
    const result = calculatePublicAuditTransparencyV1(signals({ "TR-B4": hit("TR-B4") }, "not_measured"));
    expect(result).toMatchObject({ score: null, applied: ["TR-B4"] });
  });
});

describe("TR-B5 medida cuando hay un rechazo claro", () => {
  it("admite «no detectada», pero no «detectada» mientras no tenga puntos", () => {
    const input = (state: "detected" | "not_detected") => measurement({ signals: signals({ "TR-B5": { code: "TR-B5", state } }) });
    expect(() => parsePublicAuditTransparencyMeasurementV1(input("not_detected"))).not.toThrow();
    expect(() => parsePublicAuditTransparencyMeasurementV1(input("detected"))).toThrow();
  });
});

describe("TR-A1: textos legales leídos", () => {
  const withA1 = (signal: Record<string, unknown>) => ({
    measurementVersion: "public-audit-transparency-v1", observedAt: "2026-12-25T10:00:00.000Z", declaration: null,
    signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => code === "TR-A1" ? signal : { code, state: "not_measured" }),
  });

  it("admite la marca solo en la detectada y sigue admitiendo su ausencia", () => {
    for (const signal of [{ code: "TR-A1", state: "detected", legalTextsRead: true }, { code: "TR-A1", state: "detected" }]) {
      expect(parsePublicAuditTransparencyMeasurementV1(withA1(signal)).signals[0]).toEqual(signal);
    }
    for (const signal of [{ code: "TR-A1", state: "not_detected", legalTextsRead: true },
      { code: "TR-A1", state: "detected", legalTextsRead: false }]) {
      expect(() => parsePublicAuditTransparencyMeasurementV1(withA1(signal))).toThrow("invalid_public_audit_transparency_v1");
    }
  });
});

describe("datos que el sitio declara recabar si aceptas", () => {
  const item = { code: "location", recipients: ["partners"], sources: ["notice"] };
  const declared = { status: "declared", reason: null, sourcesRead: ["notice"],
    sourcesNotRead: [{ source: "panel", reason: "time_limit" }], items: [item] };
  const empty = { sourcesRead: [], sourcesNotRead: [], items: [] };
  const parse = (declaredData: unknown) => parsePublicAuditTransparencyMeasurementV1(measurement({ declaredData }));

  it.each([
    declared,
    // La web puede decir solo que recoge ella: sin destinatarios.
    { ...declared, items: [{ ...item, recipients: [] }] },
    { ...declared, status: "none_recognized", items: [] },
    { status: "unreadable", reason: "notice_unread", ...empty },
    { status: "unreadable", reason: "time_limit", ...empty },
    { status: "not_applicable", reason: "no_notice", ...empty },
    { status: "not_applicable", reason: "no_accept_option", ...empty },
  ])("admite %j", (value) => {
    expect(parse(value).declaredData).toEqual(value);
  });

  it("sigue abriendo las mediciones sin el campo", () => {
    expect(parsePublicAuditTransparencyMeasurementV1(measurement())).not.toHaveProperty("declaredData");
  });

  it("publica primero la ubicación precisa, la ubicación, la navegación y los identificadores", () => {
    expect(PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1.slice(0, 7)).toEqual(["precise_location", "location",
      "browsing_data", "ip_address", "cookie_identifiers", "unique_identifiers", "device_identifiers"]);
    expect(PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1).toEqual(expect.arrayContaining(["interactions", "devices_used"]));
  });

  it.each([
    { ...declared, items: [{ ...item, code: "shoe_size" }] },
    { ...declared, items: [{ ...item, recipients: ["Acme"] }] },
    { ...declared, items: [{ ...item, sources: ["panel"] }] },
    { ...declared, items: [{ ...item, sources: ["linked_text"] }] },
    { ...declared, items: [{ ...item, quote: "Frase del sitio." }] },
    { ...declared, items: [item, item] },
    { ...declared, items: [{ ...item, code: "browsing_data" }, item] },
    { ...declared, items: [] },
    { ...declared, status: "none_recognized" },
    { ...declared, reason: "read_error" },
    { ...declared, sourcesRead: ["panel"], sourcesNotRead: [], items: [{ ...item, sources: ["panel"] }] },
    { ...declared, sourcesNotRead: [{ source: "notice", reason: "read_error" }] },
    { ...declared, sourcesNotRead: [{ source: "panel", reason: "other" }] },
    { status: "unreadable", reason: "no_notice", ...empty },
    { status: "unreadable", reason: null, ...empty },
    { status: "not_applicable", reason: "time_limit", ...empty },
    { status: "not_applicable", reason: "no_notice", ...empty, sourcesRead: ["notice"] },
  ])("rechaza %j", (invalid) => {
    expect(() => parse(invalid)).toThrow("invalid_public_audit_transparency_v1");
  });
});
