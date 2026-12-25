import { describe, expect, it } from "vitest";
import { parsePublicAuditTransparencyMeasurementV1, type PublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
import {
  markPublicAuditV2TransparencyWithoutMechanism,
  publicAuditV2TransparencyControls,
  readPublicAuditV2Transparency,
  type PublicAuditV2TransparencyPageFacts,
} from "./public-audit-v2-transparency-reading.js";
import { readPublicAuditV2DeclaredData } from "./public-audit-v2-transparency-declared.js";
import {
  TRANSPARENCY_LIST_MARKERS,
  transparencyTestTcString,
  transparencyTestVendorList,
} from "./public-audit-v2-transparency-test-fixture.js";

const control = (text: string) => ({ role: "button", text, consentContainer: true });
const facts = (changes: Partial<PublicAuditV2TransparencyPageFacts> = {}): PublicAuditV2TransparencyPageFacts => ({
  observedAt: "2026-12-25T10:00:00.000Z",
  pageComplete: true,
  privacyLink: "link",
  privacyProbe: null,
  rejectWordingVisible: false,
  controlNodes: [control("Aceptar todo"), control("Configurar")],
  tcString: null,
  vendorList: null,
  privacyResponse: null,
  firstLayerToggles: null,
  rejectLessVisible: null,
  tcfPresent: null,
  partnersMentioned: null,
  noticeText: null,
  panelText: null,
  linkedTexts: [],
  ...changes,
});
const states = ({ signals }: PublicAuditTransparencyMeasurementV1) =>
  Object.fromEntries(signals.map(({ code, state }) => [code, state]));

describe("medición de Transparencia a partir de lo leído en la carga", () => {
  it("aceptar sin rechazar en la primera capa es TR-B1, sin inventar los clics de rechazo", () => {
    const result = readPublicAuditV2Transparency(facts());
    expect(result.signals.find(({ code }) => code === "TR-B1")).toEqual(
      { code: "TR-B1", state: "detected", clicks: { accept: 1, reject: null, rejectOnFirstLayer: false } },
    );
    expect(states(result)).toEqual({
      "TR-A1": "not_detected", "TR-A2": "not_measured", "TR-A3": "not_measured", "TR-A4": "not_measured",
      "TR-B1": "detected", "TR-B2": "not_measured", "TR-B3": "not_applicable", "TR-B4": "not_measured", "TR-B5": "not_measured", "TR-B6": "not_measured",
      "TR-C1": "not_measured", "TR-C2": "not_measured", "TR-D1": "not_measured", "TR-D2": "not_measured",
    });
    expect(parsePublicAuditTransparencyMeasurementV1(result)).toEqual(result);
  });

  it.each([
    ["aceptar y rechazar a la vista", { controlNodes: [control("Aceptar todo"), control("Rechazar todo")] }, "not_detected"],
    ["texto de rechazo sin botón reconocido", { rejectWordingVisible: true }, "not_measured"],
    ["carga incompleta", { pageComplete: false }, "not_measured"],
    ["sin captura de controles", { controlNodes: null }, "not_measured"],
    ["solo aceptar, sin configurar", { controlNodes: [control("Aceptar todo")] }, "not_measured"],
  ] as const)("TR-B1 con %s", (_name, changes, state) => {
    expect(states(readPublicAuditV2Transparency(facts(changes)))["TR-B1"]).toBe(state);
  });

  it.each([
    [{ privacyLink: "no_links", privacyProbe: { outcome: "absent", legalTextsRead: false } }, "detected"],
    [{ privacyLink: "legal_links", privacyProbe: { outcome: "absent", legalTextsRead: true } }, "detected"],
    [{ privacyLink: "no_links", pageComplete: false, privacyProbe: { outcome: "absent", legalTextsRead: false } }, "not_measured"],
    [{ privacyLink: "legal_links", privacyProbe: { outcome: "in_legal_text" } }, "not_detected"],
    [{ privacyLink: "no_links", privacyProbe: { outcome: "link" } }, "not_detected"],
    [{ privacyLink: "no_links", privacyProbe: { outcome: "unknown", cause: "clickable_control" } }, "not_measured"],
    [{ privacyLink: "no_links" }, "not_measured"],
    [{ privacyLink: null }, "not_measured"],
  ] as const)("TR-A1 con %j", (changes, state) => {
    expect(states(readPublicAuditV2Transparency(facts(changes)))["TR-A1"]).toBe(state);
  });

  it("las listas del aviso solo acreditan presencia", () => {
    const result = readPublicAuditV2Transparency(facts({
      controlNodes: [control("Ver nuestros 812 socios"), control("Lista de cookies")],
    }));
    expect(states(result)).toMatchObject({ "TR-A3": "not_detected", "TR-A4": "not_detected" });
  });

  it("cuenta lo declarado por los socios presentados sin dejar salir nada de la copia de la lista", () => {
    const result = readPublicAuditV2Transparency(facts({
      tcString: transparencyTestTcString([755, 756, 800]), vendorList: transparencyTestVendorList(),
    }));

    expect(result.declaration).toEqual({
      partnerCounts: { panel: null, tcfString: 3 },
      listStatus: "read",
      list: { total: 3, withoutInformation: 1, incomplete: false, categories: [
        { group: "data", id: 1, partners: 2 }, { group: "data", id: 6, partners: 1 },
        { group: "feature", id: 2, partners: 1 }, { group: "special_feature", id: 2, partners: 1 },
      ] },
    });
    expect(result.signals.find(({ code }) => code === "TR-C2")).toEqual({ code: "TR-C2", state: "detected", count: 1 });
    const serialized = JSON.stringify(result);
    for (const marker of TRANSPARENCY_LIST_MARKERS) expect(serialized).not.toContain(marker);
    expect(serialized).not.toMatch(/vendor|policyUrl|tcString|800/u);
  });

  it("sin copia legible cuenta los socios de la señal y no afirma categorías", () => {
    const result = readPublicAuditV2Transparency(facts({ tcString: transparencyTestTcString([755]), vendorList: { nope: 1 } }));
    expect(result.declaration).toEqual({ partnerCounts: { panel: null, tcfString: 1 }, listStatus: "unreadable", list: null });
    expect(states(result)["TR-C2"]).toBe("not_measured");
  });

  it("sin cadena TC válida no hay declaración, aunque haya lista", () => {
    for (const tcString of [null, "no-es-una-cadena"]) {
      expect(readPublicAuditV2Transparency(facts({ tcString, vendorList: transparencyTestVendorList() })).declaration).toBeNull();
    }
  });

  it("sin mecanismo ni cookies no necesarias, B, C2, A3 y A4 no aplican", () => {
    const marked = markPublicAuditV2TransparencyWithoutMechanism(readPublicAuditV2Transparency(facts()));
    expect(states(marked)).toMatchObject({
      "TR-A1": "not_detected", "TR-A3": "not_applicable", "TR-A4": "not_applicable", "TR-B1": "not_applicable",
      "TR-B4": "not_applicable", "TR-C2": "not_applicable", "TR-D1": "not_measured",
    });
    expect(marked.declaration).toBeNull();
    expect(parsePublicAuditTransparencyMeasurementV1(marked)).toEqual(marked);
  });
});

describe("medición de Transparencia: A2, B2, B3 y número del panel", () => {
  const signal = (changes: Partial<PublicAuditV2TransparencyPageFacts>, code: string) =>
    readPublicAuditV2Transparency(facts(changes)).signals.find((item) => item.code === code);
  const both = { controlNodes: [control("Aceptar todo"), control("Rechazar todo")] };

  it.each([
    [{ privacyResponse: "failed" }, "detected"],
    [{ privacyResponse: "ok" }, "not_detected"],
    [{ privacyResponse: null }, "not_measured"],
    [{ privacyLink: "no_links", privacyProbe: { outcome: "absent", legalTextsRead: false } }, "not_applicable"],
  ] as const)("TR-A2 con %j", (changes, state) => {
    expect(signal(changes, "TR-A2")!.state).toBe(state);
  });

  it("TR-B2 cuenta las finalidades no necesarias activadas en la primera capa", () => {
    expect(signal({ firstLayerToggles: { nonNecessary: 3, checked: 2 } }, "TR-B2"))
      .toEqual({ code: "TR-B2", state: "detected", count: 2 });
    expect(signal({ firstLayerToggles: { nonNecessary: 2, checked: 0 } }, "TR-B2")!.state).toBe("not_detected");
    // Con la primera capa leída y sin casillas opcionales no hay nada premarcado; sin leerla, no se sabe.
    expect(signal({ firstLayerToggles: { nonNecessary: 0, checked: 0 } }, "TR-B2")!.state).toBe("not_detected");
    expect(signal({ controlNodes: null, firstLayerToggles: { nonNecessary: 0, checked: 0 } }, "TR-B2")!.state).toBe("not_measured");
    expect(signal({}, "TR-B2")!.state).toBe("not_measured");
  });

  it("TR-B3 solo con rechazar en la primera capa", () => {
    expect(signal({ ...both, rejectLessVisible: true }, "TR-B3")!.state).toBe("detected");
    expect(signal({ ...both, rejectLessVisible: false }, "TR-B3")!.state).toBe("not_detected");
    expect(signal(both, "TR-B3")!.state).toBe("not_measured");
    expect(signal({ rejectLessVisible: true }, "TR-B3")!.state).toBe("not_applicable");
    for (const changes of [{ ...both, rejectLessVisible: true }, { ...both, rejectLessVisible: false }, { rejectLessVisible: true }]) {
      expect(signal({ ...changes, pageComplete: false }, "TR-B3")!.state).toBe("not_measured");
    }
  });

  it("toma el número de socios del aviso de la lectura de la primera capa (consentNotice)", () => {
    const notice = [...both.controlNodes, control("Ver nuestros 889 socios")];
    const result = readPublicAuditV2Transparency(facts({ controlNodes: notice }));
    expect(result.declaration).toEqual({ partnerCounts: { panel: 889, tcfString: null }, listStatus: "unreadable", list: null });
    expect(result.signals.find(({ code }) => code === "TR-C1")).toEqual({ code: "TR-C1", state: "detected", count: 889 });
    expect(parsePublicAuditTransparencyMeasurementV1(result)).toEqual(result);
  });

  it("TR-C1 usa la cifra que el aviso enseña; sin ella, la de la cadena TC", () => {
    const notice = [...both.controlNodes, control("Ver nuestros 889 socios")];
    const both889 = readPublicAuditV2Transparency(facts({ controlNodes: notice, tcString: transparencyTestTcString([755]) }));
    expect(both889.declaration!.partnerCounts).toEqual({ panel: 889, tcfString: 1 });
    expect(both889.signals.find(({ code }) => code === "TR-C1")).toEqual({ code: "TR-C1", state: "detected", count: 889 });
    expect(signal({ controlNodes: [...both.controlNodes, control("250 socios")] }, "TR-C1")!.state).toBe("not_detected");
    expect(signal(both, "TR-C1")!.state).toBe("not_measured");
  });

  it("TR-B4: rechazar en la primera capa es de pago", () => {
    const paid = { controlNodes: [control("Aceptar todas"), control("Pagar y rechazar"), control("Configurar")],
      rejectWordingVisible: true };
    expect(signal(paid, "TR-B4")!.state).toBe("detected");
    expect(signal(paid, "TR-B1")!.state).toBe("not_measured");
    expect(signal(paid, "TR-B3")!.state).toBe("not_applicable");
    expect(signal({ ...paid, pageComplete: false }, "TR-B4")!.state).toBe("not_measured");
    expect(signal(both, "TR-B4")!.state).toBe("not_detected");
  });
});

describe("conexión de lo ya observado: lo que no puede existir no aplica", () => {
  const notice = { controlNodes: [control("Aceptar todo"), control("Rechazar todo"), control("Configurar")],
    pageComplete: true, firstLayerToggles: { nonNecessary: 0, checked: 0 }, tcfPresent: false, partnersMentioned: false,
    tcString: null, vendorList: null };
  const states = (overrides: Parameters<typeof facts>[0]) => Object.fromEntries(
    readPublicAuditV2Transparency(facts(overrides)).signals.map(({ code, state }) => [code, state]));

  it("con rechazo en la primera capa: hay rechazo claro, sin premarcadas y sin TCF no hay socios", () => {
    expect(states(notice)).toMatchObject({
      "TR-B1": "not_detected", "TR-B2": "not_detected", "TR-B4": "not_detected", "TR-B5": "not_detected",
      "TR-B6": "not_applicable", "TR-C1": "not_applicable", "TR-C2": "not_applicable",
    });
  });

  it("no da por inexistente lo que no ha podido leer", () => {
    for (const unknown of [{ tcfPresent: true }, { tcfPresent: null }, { partnersMentioned: true }, { pageComplete: false }]) {
      expect(states({ ...notice, ...unknown })["TR-C1"]).toBe("not_measured");
    }
    const unread = states({ ...notice, controlNodes: null, firstLayerToggles: null });
    expect([unread["TR-B2"], unread["TR-B5"], unread["TR-B6"], unread["TR-C1"]]).toEqual(Array(4).fill("not_measured"));
  });

  it("dos gestores con los mismos botones se comparan como uno", () => {
    const twice = [control("Aceptar todo"), control("Rechazar todo"), control("Aceptar todo"), control("Rechazar todo")];
    expect(publicAuditV2TransparencyControls(twice)).toEqual({
      accept: { role: "button", text: "Aceptar todo" }, reject: { role: "button", text: "Rechazar todo" },
    });
  });
});

/* Texto sintético con la forma habitual de un muro de pago; no es el de ningún sitio. */
const LEAD = "Nosotros y nuestros socios hacemos el siguiente tratamiento de datos:";
const NOTICE = [
  "Con su acuerdo, nosotros y nuestros 889 socios usamos cookies para tratar datos personales como su visita a esta web, las direcciones IP y los identificadores de cookies.",
  LEAD,
  "• Almacenar o acceder a información en un dispositivo",
  "• Utilizar datos de localización geográfica precisa e identificación mediante las características del dispositivo",
  "Iniciar sesión con su número de teléfono",
  "Para suscribirse le pediremos su correo electrónico.",
  "Nosotros y nuestros socios no tratamos su número de teléfono.",
].join("\n");

describe("datos que el sitio declara que se comparten si se pulsa «Aceptar»", () => {
  // La extracción se prueba sola: la medición no la publica mientras esté apagada.
  const declared = ({ noticeText, panelText, linkedTexts }: Partial<PublicAuditV2TransparencyPageFacts>) =>
    readPublicAuditV2DeclaredData({
      notice: noticeText ? [noticeText] : [], panel: panelText ? [panelText] : [], linked_text: linkedTexts ?? [],
    });

  it("lista solo lo que el aviso dice junto a socios o terceros, sin negarlo, con la frase que lo respalda", () => {
    const result = { ...readPublicAuditV2Transparency(facts()), declaredData: declared({ noticeText: NOTICE }) };

    expect(result.declaredData?.sourcesRead).toEqual(["notice"]);
    expect(result.declaredData?.items.map(({ code, sources }) => [code, sources])).toEqual([
      "personal_data", "ip_address", "cookie_identifiers", "device_characteristics", "precise_location", "browsing_data",
    ].map((code) => [code, ["notice"]]));
    expect(result.declaredData?.items[1]!.quote).toEqual({ source: "notice", text: NOTICE.split("\n")[0] });
    // En una lista, la frase que nombra a los socios y el elemento, los dos literales.
    expect(result.declaredData?.items[4]!.quote!.text).toBe(`${LEAD} … ${NOTICE.split("\n")[3]!.slice(2)}`);
    expect(parsePublicAuditTransparencyMeasurementV1(result)).toEqual(result);
    expect(JSON.stringify(result)).not.toContain("suscribirse");
  });

  it("junta el panel y los textos de cookies enlazados, con su procedencia y sin repetir", () => {
    const result = declared({
      noticeText: "Nosotros y nuestros socios tratamos direcciones IP.",
      panelText: "Nuestros socios usan los datos de navegación.",
      linkedTexts: ["Las cookies de terceros recogen su dirección IP y el identificador del dispositivo.\nGuardamos su correo electrónico."],
    });

    expect(result?.sourcesRead).toEqual(["notice", "panel", "linked_text"]);
    expect(result?.items.map(({ code, sources }) => [code, sources])).toEqual([
      ["ip_address", ["notice", "linked_text"]],
      ["device_identifiers", ["linked_text"]],
      ["browsing_data", ["panel"]],
    ]);
  });

  it("acota la cita y la omite si lleva direcciones de correo o enlaces", () => {
    const long = `Nuestros socios ${"y sus filiales ".repeat(40)}reciben su dirección IP ${"para muchas cosas ".repeat(40)}hoy.`;
    const quote = declared({ noticeText: long })!.items[0]!.quote!.text;
    expect(quote.length).toBeLessThanOrEqual(300);
    expect(quote).toContain("dirección IP");

    expect(declared({ noticeText: "Nuestros socios reciben su dirección IP, escriba a dpo@sitio.example." })!.items)
      .toEqual([{ code: "ip_address", sources: ["notice"], quote: null }]);
  });

  it.each([
    "Tratamos su dirección IP.",
    "Si rechaza, nuestros socios no reciben su dirección IP.",
    "Usamos cookies propias y de terceros.",
    "Puede pedir a nuestros proveedores que borren sus datos personales.",
  ])("no atribuye nada con «%s»", (noticeText) => {
    expect(declared({ noticeText })).toEqual({ sourcesRead: ["notice"], items: [] });
  });

  it("sin mecanismo de consentimiento no se publica la lista", () => {
    const measured = { ...readPublicAuditV2Transparency(facts()), declaredData: declared({ noticeText: NOTICE }) };
    expect(markPublicAuditV2TransparencyWithoutMechanism(measured)).not.toHaveProperty("declaredData");
  });
});

describe("cita de una frase que puede nombrar a un socio (decisión 31)", () => {
  const quoteOf = (noticeText: string) =>
    readPublicAuditV2DeclaredData({ notice: [noticeText], panel: [], linked_text: [] })
      .items.find(({ code }) => code === "ip_address");

  it.each([
    "Nosotros y nuestros socios, entre ellos Criteo, tratamos su dirección IP.",
    "Criteo y otros socios reciben su dirección IP.",
    "Compartimos su dirección IP con terceros (criteo, taboola).",
    "Nuestros socios como criteo reciben su dirección IP.",
    "Nuestros proveedores (criteo.com) reciben su dirección IP.",
    "Nuestros socios de eBay reciben su dirección IP.",
    "Nuestros socios de 360yield reciben su dirección IP.",
    "Nosotros y nuestros socios de IAB Europe tratamos su dirección IP.",
  ])("deja la etiqueta sin cita: «%s»", (noticeText) => {
    expect(quoteOf(noticeText)).toEqual({ code: "ip_address", sources: ["notice"], quote: null });
  });

  it("cita la frase de otra fuente si esa no nombra a nadie", () => {
    const result = readPublicAuditV2DeclaredData({
      notice: ["Criteo y otros socios reciben su dirección IP."], panel: [],
      linked_text: ["Nuestros proveedores tratan su dirección IP."],
    });

    expect(result.items[0]!.quote).toEqual({ source: "linked_text", text: "Nuestros proveedores tratan su dirección IP." });
  });

  it.each([
    "Con su acuerdo, nosotros y nuestros 889 socios usamos cookies para tratar datos personales como las direcciones IP.",
    "We and our partners process your IP address.",
  ])("sigue citando una frase sin nombres: «%s»", (noticeText) => {
    expect(quoteOf(noticeText)!.quote).toEqual({ source: "notice", text: noticeText });
  });
});

describe("datos declarados: apagado en 12b, la medición no los publica", () => {
  it.each([
    "Si tiene preguntas sobre las cookies de terceros, puede escribirnos a nuestro correo electrónico.",
    "Si tiene dudas sobre las cookies de terceros, llámenos al teléfono 900 123 456.",
    "Los socios del club reciben las novedades en su correo electrónico.",
    "Nosotros y nuestros socios, entre los que está criteo, tratamos su dirección IP.",
    "Dejamos de compartir su dirección IP con terceros.",
    "Evitamos que terceros traten su dirección IP.",
    "No compartimos su dirección IP con terceros.",
    "Nosotros y nuestros 889 socios tratamos su dirección IP.",
  ])("no hay `declaredData` con «%s»", (noticeText) => {
    expect(readPublicAuditV2Transparency(facts({ noticeText }))).not.toHaveProperty("declaredData");
  });
});

describe("TR-B1 no afirma que falte el rechazo con un control sin clasificar", () => {
  it.each(["Disagree", "No, gracias", "No consentir", "Desactivar todas"])("«%s»", (text) => {
    const result = readPublicAuditV2Transparency(facts({
      controlNodes: [control("Aceptar todo"), control("Configurar"), control(text)],
    }));
    expect(states(result)["TR-B1"]).toBe("not_measured");
  });
});

describe("datos declarados: una negación no se lee como cesión (extracción, apagada)", () => {
  it.each([
    "En ningún caso cedemos datos personales a terceros.",
    "Ninguno de nuestros socios recibe su dirección IP.",
    "Jamás compartimos datos personales con terceros.",
    "Funcionamos sin ceder datos personales a terceros.",
    "We don't share your personal data with third parties.",
    "We don’t share your IP address with third parties.",
  ])("no atribuye nada con «%s»", (noticeText) => {
    expect(readPublicAuditV2DeclaredData({ notice: [noticeText], panel: [], linked_text: [] }).items).toEqual([]);
    expect(readPublicAuditV2Transparency(facts({ noticeText }))).not.toHaveProperty("declaredData");
  });
});
