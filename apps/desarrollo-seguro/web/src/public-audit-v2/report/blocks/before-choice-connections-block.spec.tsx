import { describe, expect, it } from "vitest";
import * as copy from "../../copy/before-choice-connections-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectBeforeChoiceConnections } from "./before-choice-connections-block.js";

const row = (hostname: string, providerId: string | null, purpose: string | null, identifiers: string[]) => ({
  hostname, party: "third", method: "POST", resourceType: "ping", outcome: "blocked", identifiers, data: ["page_url"],
  contentStatus: "decoded", requests: 1, providerId, provider: providerId === null ? null : "Google Analytics", purpose,
});
const report = (loads: unknown[]) => ({
  policyVersion: "public-audit-published-report-v2", score: {}, beforeChoiceConnections: { version: 1, loads },
}) as unknown as PublicAuditReport;

describe("bloque de comunicaciones anteriores a la elección", () => {
  it("redacta el intento bloqueado con su literal y pliega lo que no es hallazgo", () => {
    const model = selectBeforeChoiceConnections(report([{ stored: [], rows: [
      row("www.google-analytics.com", "google-analytics", "analytics", ["user"]),
      row("x.example.net", null, null, ["user"]),
    ] }]));

    expect(model?.findings).toEqual([copy.blockedAttempt("Google Analytics",
      "un identificador de usuario y la dirección de la página")]);
    expect(model?.observed).toEqual([`x.example.net: ${copy.OBSERVED.purpose_undetermined}`]);
    expect(model?.unstored).toBe(false);
  });

  it("reCAPTCHA sin nada que proteger usa el texto de la corrección cuando guarda un identificador", () => {
    const load = { rows: [], stored: [], recaptcha: { persistentCookie: true, protectedAction: "absent" } };
    const model = selectBeforeChoiceConnections(report([load, load]));

    expect(model?.findings).toEqual([
      "Antes de cualquier interacción, se cargó reCAPTCHA y se observó una cookie persistente. En la vista analizada no había ningún formulario ni campo de entrada que requiriera esa protección.",
    ]);
  });

  it("un envío sin datos de navegación no los afirma", () => {
    const model = selectBeforeChoiceConnections(report([{ stored: [], rows: [
      { ...row("www.google-analytics.com", "google-analytics", "analytics", ["user"]), outcome: "completed", data: [] },
      { ...row("x.example.net", null, null, ["user"]), data: [] },
    ] }]));

    expect([...model!.findings, ...model!.observed].join(" ")).not.toContain("datos de navegación");
  });

  it("reCAPTCHA sin mirar en una de las dos cargas no afirma que no hubiera nada que proteger", () => {
    const load = (protectedAction: string) => ({ rows: [], stored: [], recaptcha: { persistentCookie: false, protectedAction } });
    const model = selectBeforeChoiceConnections(report([load("absent"), load("unknown")]));

    expect(model?.findings).toEqual([]);
  });

  it("un informe anterior no lleva el bloque", () => {
    expect(selectBeforeChoiceConnections({ policyVersion: "public-audit-published-report-v2" } as PublicAuditReport)).toBeNull();
  });
});

describe("lo que el bloque no puede afirmar", () => {
  const recaptcha = (persistentCookie: boolean, protectedAction: string) =>
    ({ rows: [], stored: [], recaptcha: { persistentCookie, protectedAction } });
  const texts = (loads: unknown[]) => {
    const model = selectBeforeChoiceConnections(report(loads))!;
    return [...model.findings, ...model.observed].join(" ");
  };

  it.each([
    ["una sola carga", [recaptcha(true, "absent")]],
    ["absent y unknown", [recaptcha(true, "absent"), recaptcha(true, "unknown")]],
    ["la cookie solo en la otra carga", [recaptcha(false, "absent"), recaptcha(true, "unknown")]],
  ])("con un identificador observado no dice que no se observara (%s)", (_name, loads) => {
    expect(texts(loads)).not.toContain("No se observó que guardara ni enviara un identificador");
  });

  it("sin identificador en ninguna carga sí lo dice", () => {
    expect(texts([recaptcha(false, "absent")])).toContain(copy.RECAPTCHA_WITHOUT_IDENTIFIER);
  });

  it("no llama «no identificado» a un proveedor del catálogo sin finalidad no necesaria", () => {
    const text = texts([{ stored: [], rows: [row("www.youtube.com", "youtube-embed", null, ["user"])] }]);

    expect(text).not.toContain("no identificado por nuestro catálogo");
  });

  it("a un tercero que no está en el catálogo sí", () => {
    expect(texts([{ stored: [], rows: [row("x.example.net", null, null, ["user"])] }])).toContain("no identificado por nuestro catálogo");
  });
});

describe("reCAPTCHA y los botones sin formulario", () => {
  it("ningún texto habla de una acción: la regla solo mira formularios y campos", () => {
    const texts = [copy.recaptchaUnprotected(true), copy.RECAPTCHA_PROTECTED, copy.RECAPTCHA_UNKNOWN, copy.RECAPTCHA_NOT_CONFIRMED];

    expect(texts.join(" ")).not.toMatch(/(?<!inter)acción/u);
  });
});

describe("sin cookies y con identificador no persistente", () => {
  const ga = (extra: object) => ({ ...row("www.google-analytics.com", "google-analytics", "analytics", ["user"]), ...extra });
  const texts = (first: object, second: object = first) => selectBeforeChoiceConnections(report([
    { stored: [], rows: [ga(first)] }, { stored: [], rows: [ga(second)] },
  ]))!.findings.slice(1);

  it("lo explica solo si se observó en las dos cargas", () => {
    expect(texts({ cookieless: true, notPersisted: true })).toEqual([
      "Google Analytics: en las dos cargas analizadas, el envío se intentó sin cookies del proveedor y con un identificador no persistente (distinto en cada carga y no encontrado guardado en el navegador).",
    ]);
  });

  it("afirma solo lo observado", () => {
    expect(texts({ cookieless: true })).toEqual([
      "Google Analytics: en las dos cargas analizadas, el envío se intentó sin cookies del proveedor.",
    ]);
    expect(texts({ notPersisted: true, outcome: "completed" })).toEqual([
      "Google Analytics: en las dos cargas analizadas, el envío se hizo con un identificador no persistente (distinto en cada carga y no encontrado guardado en el navegador).",
    ]);
    expect(texts({})).toEqual([]);
    expect(texts({ cookieless: true, notPersisted: true }, {})).toEqual([]);
  });
});
