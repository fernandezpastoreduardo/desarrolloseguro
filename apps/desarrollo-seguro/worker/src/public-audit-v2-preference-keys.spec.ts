import { describe, expect, it } from "vitest";
import { readConsentStageKeys } from "./public-audit-v2-consent-stage-key-reading.js";
import { cleanObservedLoad, cookie, FIXTURE_SITE, observedBrowser } from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";
import { publicationInputOf } from "./public-audit-v2-consent-stage-publication-fixtures.js";
import { consentStageCaptureIssues } from "./public-audit-v2-consent-stage-transport.js";
import { collectPreferenceKeys } from "./public-audit-v2-preference-keys-capture.js";
import {
  assessPreferenceKeys,
  type PreferenceKeyReading,
  type PreferenceVisibleState,
  type ThirdPartyPayloads,
} from "./public-audit-v2-preference-keys.js";

const darkPage: PreferenceVisibleState = { documentLanguage: "es-ES", themeMarkers: ["dark"], themeControl: true };
const nothingSent: ThirdPartyPayloads = { complete: true, payloads: [] };
const key = (extra: Partial<PreferenceKeyReading> = {}): PreferenceKeyReading =>
  ({ source: "cookie", name: "theme", domain: FIXTURE_SITE, value: "dark", lifetimeDays: null, ...extra });
const missing = (reading: PreferenceKeyReading, visible = darkPage, sent = nothingSent) =>
  assessPreferenceKeys([reading], visible, sent, FIXTURE_SITE)[0]?.missing;

describe("CLAVES: preferencias por nombre y contenido", () => {
  it.each([
    ["tema de sesión", key()],
    ["tema en sessionStorage", key({ source: "session_storage", name: "site-theme" })],
    ["idioma con caducidad de un año", key({ name: "lang", value: "es", lifetimeDays: 365 })],
    ["booleano de modo oscuro", key({ name: "darkMode", value: "true" })],
    ["etiqueta de balanceador", key({ name: "SERVERID", value: "web02" })],
  ])("cumple todo: %s", (_case, reading) => {
    expect(missing(reading)).toEqual([]);
  });

  it.each([
    ["un identificador disfrazado de tema", key({ value: "a81f3c9e-77d0-4c1a-9f2e-5b1d0c6a4e21" }), "value_not_preference"],
    ["dominio de un tercero", key({ domain: "tercero.test" }), "not_first_party"],
    ["almacenamiento local sin caducidad", key({ source: "local_storage" }), "duration_unlimited"],
    ["cookie de dos años", key({ lifetimeDays: 730 }), "duration_unlimited"],
    ["sin correspondencia visible", key({ value: "light" }), "no_visible_match"],
    ["un ServerID que es un identificador", key({ name: "ServerID", value: "c4ca4238a0b923820dcc509a6f75849b" }), "value_not_preference"],
  ])("sigue indeterminada y dice qué faltó: %s", (_case, reading, gap) => {
    expect(missing(reading)).toContain(gap);
  });

  it.each([
    ["como parámetro", { url: "https://tercero.test/c?theme=dark", body: null }],
    ["en el cuerpo", { url: "https://tercero.test/c", body: "lang=es&theme=dark" }],
  ])("enviada a un tercero %s: no se exime", (_case, payload) => {
    expect(missing(key(), darkPage, { complete: true, payloads: [payload] })).toContain("third_party_sharing_not_excluded");
  });

  it("si no se pudo contrastar con la red, no se exime", () => {
    expect(missing(key(), darkPage, { complete: false, payloads: [] })).toContain("third_party_sharing_not_excluded");
  });

  it("un nombre que no es de preferencia no se valora, aunque el valor lo parezca", () => {
    expect(assessPreferenceKeys([key({ name: "visitor" })], darkPage, nothingSent, FIXTURE_SITE)).toEqual([]);
  });

  it("el valor no sale de la captura ni del transporte", async () => {
    const secret = "valor-secreto-9f2e5b1d";
    const page = {
      evaluate: async (_fn: unknown, argument?: { names?: unknown }) =>
        argument?.names === undefined ? darkPage : [{ source: "local_storage", name: "theme", value: secret }],
      url: () => `https://${FIXTURE_SITE}/`,
    };
    const findings = await collectPreferenceKeys({
      page: page as never,
      cookies: [{ name: "lang", domain: FIXTURE_SITE, value: secret, expires: -1 }] as never,
      webStorage: [{ storageKind: "local_storage", keyName: "theme", hostname: FIXTURE_SITE }],
      sent: nothingSent,
      siteHostname: FIXTURE_SITE,
    });
    expect(findings).toHaveLength(2);
    expect(JSON.stringify(findings)).not.toContain(secret);
    const capture = { snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] }, controlNodes: [] };
    expect(consentStageCaptureIssues({ ...capture, preferenceKeys: findings })).toEqual([]);
    expect(consentStageCaptureIssues({ ...capture, preferenceKeys: [{ ...findings[0], value: secret }] }))
      .toEqual(["consent_stage_capture_invalid"]);
  });
});

describe("CLAVES: D10 con las preferencias valoradas", () => {
  const read = (name: string, gaps: string[], declaration: "undeclared" | "declared_tracking" = "undeclared") =>
    readConsentStageKeys(observedBrowser({
      cookies: [cookie(name)],
      consentStageCapture: {
        snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
        controlNodes: [],
        preferenceKeys: [{ source: "cookie", name, domain: FIXTURE_SITE, missing: gaps as never }],
      },
    }), { state: "read", declarationOf: () => declaration }, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

  it("la que cumple todo deja de ser «no reconocida»", () => {
    expect(read("theme", []).unrecognizedKeys).toEqual([]);
  });

  it("la que falla sigue indeterminada con su motivo", () => {
    const reading = read("theme", ["duration_unlimited"]);
    expect(reading.unrecognizedKeys).toHaveLength(1);
    expect(reading.gaps).toEqual(["duration_unlimited"]);
  });

  it("ni un rastreador ni una clave declarada de seguimiento se eximen por preferencia", () => {
    expect(read("_ga", []).nonExempt.total).toBe(1);
    expect(read("theme", [], "declared_tracking").unrecognizedKeys).toHaveLength(1);
  });
});

describe("CLAVES: la etapa publica qué faltó", () => {
  const publish = (gaps: string[]) => {
    const browser = observedBrowser({
      cookies: [cookie("theme")],
      consentStageCapture: {
        snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
        controlNodes: [],
        preferenceKeys: [{ source: "cookie", name: "theme", domain: FIXTURE_SITE, missing: gaps as never }],
      },
    });
    const load = cleanObservedLoad({ browser });
    return publishConsentStage(publicationInputOf({ loads: [load, load], cookiePolicy: { state: "not_located" } }),
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER).consentStage;
  };

  it("cuando cumple todo, no queda nada sin reconocer", () => {
    expect(publish([])).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });
  });

  it("cuando falla, sigue indeterminada y publica solo códigos cerrados", () => {
    expect(publish(["duration_unlimited", "no_visible_match"])).toEqual({
      status: "indeterminate",
      motive: "unrecognized_undeclared",
      notes: ["preference_duration_unlimited", "preference_no_visible_match"],
    });
  });
});
