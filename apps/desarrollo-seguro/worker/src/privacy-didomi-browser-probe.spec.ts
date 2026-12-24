import { describe, expect, it } from "vitest";
import {
  classifyDidomiResponseUrl,
  cookieSignalsCreatedAfterInit,
  interpretDidomiProbe,
  sanitizeUrlForEvidence,
} from "./privacy-didomi-browser-probe.js";
import { detectDidomi } from "./privacy-didomi-detection.js";

describe("interpretDidomiProbe", () => {
  it("convierte la lectura de la página en señales de tipo distinto", () => {
    expect(interpretDidomiProbe({ sdkGlobal: true, configObject: true, sdkEventFired: true })).toEqual([
      { kind: "sdk_global" },
      { kind: "sdk_event" },
      { kind: "config_object" },
    ]);
  });

  it("sin SDK no produce señales", () => {
    expect(interpretDidomiProbe({ sdkGlobal: false, configObject: false, sdkEventFired: false })).toEqual([]);
  });

  it("sdk_event sin SDK global no se emite", () => {
    expect(interpretDidomiProbe({ sdkGlobal: false, configObject: false, sdkEventFired: true })).toEqual([]);
  });
});

describe("cookieSignalsCreatedAfterInit", () => {
  it("una cookie del catálogo nueva tras init cuenta con su nombre exacto", () => {
    expect(
      cookieSignalsCreatedAfterInit({ baselineNames: ["_ga"], currentNames: ["_ga", "didomi_token"], sdkInitAtBaseline: false }),
    ).toEqual([{ kind: "cookie_created_after_init", afterSdkInit: true, cookieName: "didomi_token" }]);
  });

  it("una cookie ya presente en la base no cuenta como creada", () => {
    expect(
      cookieSignalsCreatedAfterInit({ baselineNames: ["didomi_token"], currentNames: ["didomi_token"], sdkInitAtBaseline: false }),
    ).toEqual([]);
  });

  it("si el SDK ya estaba inicializado en la base, la cookie aparece con afterSdkInit false y no cuenta", () => {
    const signals = cookieSignalsCreatedAfterInit({
      baselineNames: [],
      currentNames: ["didomi_dcs"],
      sdkInitAtBaseline: true,
    });
    expect(signals).toEqual([{ kind: "cookie_created_after_init", afterSdkInit: false, cookieName: "didomi_dcs" }]);
    expect(detectDidomi([{ kind: "sdk_global" }, ...signals]).status).toBe("indeterminate");
  });

  it("nombres cercanos o ajenos no producen señal", () => {
    expect(
      cookieSignalsCreatedAfterInit({
        baselineNames: [],
        currentNames: ["didomi_token2", "Didomi_DCS", "euconsent-v3", "_ga"],
        sdkInitAtBaseline: false,
      }),
    ).toEqual([]);
  });

  it("una cookie repetida en la lectura se cuenta una sola vez", () => {
    expect(
      cookieSignalsCreatedAfterInit({ baselineNames: [], currentNames: ["didomi_token", "didomi_token"], sdkInitAtBaseline: false }),
    ).toHaveLength(1);
  });
});

describe("sanitizeUrlForEvidence", () => {
  it("conserva solo origen y ruta: sin query, fragmento ni credenciales", () => {
    const secret = "uid=usuario-42&email=persona%40ejemplo.es&token=abc123";
    const sanitized = sanitizeUrlForEvidence(`https://user:clave-secreta@consent.ejemplo.es/didomi/loader.js?${secret}#frag-token`);
    expect(sanitized).toBe("https://consent.ejemplo.es/didomi/loader.js");
    expect(sanitized).not.toMatch(/[?#@]|usuario-42|persona|abc123|clave-secreta|frag-token/u);
  });

  it("una URL sin query ni fragmento queda igual", () => {
    expect(sanitizeUrlForEvidence("http://127.0.0.1:8080/")).toBe("http://127.0.0.1:8080/");
  });

  it("un esquema que no es http(s) o una URL inválida no produce URL", () => {
    expect(sanitizeUrlForEvidence("about:blank")).toBeNull();
    expect(sanitizeUrlForEvidence("data:text/plain,hola")).toBeNull();
    expect(sanitizeUrlForEvidence("no es una url")).toBeNull();
  });
});

describe("classifyDidomiResponseUrl", () => {
  it("una petición a un host de Didomi es candidata", () => {
    expect(classifyDidomiResponseUrl("https://sdk.didomi.io/loader.js", "www.ejemplo.es")).toBe("didomi_host");
  });

  it("un dominio propio con 'didomi' en la ruta es candidato", () => {
    expect(classifyDidomiResponseUrl("https://www.ejemplo.es/didomi/loader.js", "www.ejemplo.es")).toBe(
      "first_party_custom_domain",
    );
  });

  it("un dominio propio sin 'didomi' en la ruta no es candidato", () => {
    expect(classifyDidomiResponseUrl("https://www.ejemplo.es/app.js", "www.ejemplo.es")).toBeNull();
  });

  it("un tercero no es candidato aunque tenga 'didomi' en la ruta", () => {
    expect(classifyDidomiResponseUrl("https://cdn.tercero.com/didomi/loader.js", "www.ejemplo.es")).toBeNull();
  });

  it("una URL no válida no es candidata", () => {
    expect(classifyDidomiResponseUrl("no es una url", "www.ejemplo.es")).toBeNull();
  });
});
