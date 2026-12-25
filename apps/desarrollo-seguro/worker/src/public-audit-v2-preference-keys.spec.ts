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
  type SentPayloads,
} from "./public-audit-v2-preference-keys.js";

const darkPage: PreferenceVisibleState = { documentLanguage: "es-ES", themeMarkers: ["dark"], themeControl: true };
const nothingSent: SentPayloads = { complete: true, payloads: [] };
const request = (extra: Partial<SentPayloads["payloads"][number]>): SentPayloads => ({
  complete: true,
  payloads: [{ url: "https://tercero.test/c", body: null, cookieHeader: null, headerNames: [], firstParty: false, ...extra }],
});
const key = (extra: Partial<PreferenceKeyReading> = {}): PreferenceKeyReading =>
  ({ source: "cookie", name: "theme", domain: FIXTURE_SITE, value: "dark", lifetimeDays: null, ...extra });
const missing = (reading: PreferenceKeyReading, visible = darkPage, sent = nothingSent) =>
  assessPreferenceKeys([reading], visible, sent, FIXTURE_SITE)[0]?.missing;

describe("CLAVES: preferencias por nombre y contenido", () => {
  it.each([
    ["tema de sesión", key()],
    ["tema en sessionStorage", key({ source: "session_storage", name: "site-theme" })],
    ["idioma con caducidad de un año", key({ name: "lang", value: "es", lifetimeDays: 365 })],
    ["almacenamiento local, sin caducidad", key({ source: "local_storage" })],
    ["cookie de dos años", key({ lifetimeDays: 730 })],
    ["booleano de modo oscuro", key({ name: "darkMode", value: "true" })],
    ["etiqueta de balanceador", key({ name: "SERVERID", value: "web02" })],
  ])("cumple todo: %s", (_case, reading) => {
    expect(missing(reading)).toEqual([]);
  });

  it.each([
    ["un identificador disfrazado de tema", key({ value: "a81f3c9e-77d0-4c1a-9f2e-5b1d0c6a4e21" }), "value_not_preference"],
    ["dominio de un tercero", key({ domain: "tercero.test" }), "not_first_party"],
    ["sin correspondencia visible", key({ value: "light" }), "no_visible_match"],
    ["un ServerID que es un identificador", key({ name: "ServerID", value: "c4ca4238a0b923820dcc509a6f75849b" }), "value_not_preference"],
  ])("sigue indeterminada y dice qué faltó: %s", (_case, reading, gap) => {
    expect(missing(reading)).toContain(gap);
  });

  it.each([
    ["como parámetro", request({ url: "https://tercero.test/c?theme=dark" })],
    ["en el cuerpo", request({ body: "lang=es&theme=dark" })],
    ["en la cabecera Cookie a un tercero", request({ cookieHeader: "theme=dark" })],
  ])("cookie enviada a un tercero %s: no pasa", (_case, sent) => {
    expect(missing(key(), darkPage, sent)).toContain("sent_in_request");
  });

  it.each([
    ["en la cabecera Cookie", request({ cookieHeader: "a=1; theme=dark", firstParty: true })],
    ["como parámetro", request({ url: `https://${FIXTURE_SITE}/a?theme=dark`, firstParty: true })],
  ])("una cookie se envía al propio sitio como todas: %s no impide pasar", (_case, sent) => {
    expect(missing(key(), darkPage, sent)).toEqual([]);
  });

  it.each([
    ["como parámetro", request({ url: "https://tercero.test/c?theme=dark" })],
    ["en el cuerpo", request({ body: "lang=es&theme=dark" })],
    ["en un parámetro a la primera parte", request({ url: `https://${FIXTURE_SITE}/a?theme=dark`, firstParty: true })],
    ["en la cabecera Cookie a la primera parte", request({ cookieHeader: "a=1; theme=dark", firstParty: true })],
    ["en el nombre de una cabecera", request({ headerNames: ["x-theme"], firstParty: true })],
  ])("almacenamiento local enviado %s: no pasa", (_case, sent) => {
    expect(missing(key({ source: "local_storage" }), darkPage, sent)).toContain("sent_in_request");
  });

  it("si no se pudo contrastar con la red, no pasa", () => {
    expect(missing(key(), darkPage, { complete: false, payloads: [] })).toContain("sent_in_request");
  });

  it("un balanceador se envía a su propio sitio: solo se contrasta con terceros", () => {
    const reading = key({ name: "SERVERID", value: "web02" });
    expect(missing(reading, darkPage, request({ cookieHeader: "SERVERID=web02", firstParty: true }))).toEqual([]);
    expect(missing(reading, darkPage, request({ url: "https://tercero.test/c?serverid=web02" }))).toContain("sent_in_request");
    expect(assessPreferenceKeys([key({ name: "SERVERID", value: "web02", lifetimeDays: 30 })], darkPage, nothingSent, FIXTURE_SITE))
      .toEqual([]);
  });

  it.each([
    ["local_storage", null, "none"], ["session_storage", null, "session"], ["cookie", null, "session"],
    ["cookie", 366, "up_to_year"], ["cookie", 731, "over_year"],
  ] as const)("la duración de %s (%s días) se informa como %s", (source, lifetimeDays, persistence) => {
    expect(assessPreferenceKeys([key({ source, lifetimeDays })], darkPage, nothingSent, FIXTURE_SITE)[0])
      .toMatchObject({ persistence, category: "dark" });
  });

  it("un valor fuera de la lista no deja categoría", () => {
    const [finding] = assessPreferenceKeys([key({ value: "u-123456" })], darkPage, nothingSent, FIXTURE_SITE);
    expect(finding.category).toBeNull();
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
    for (const extra of [{ value: secret }, { category: secret }]) {
      expect(consentStageCaptureIssues({ ...capture, preferenceKeys: [{ ...findings[0], ...extra }] }))
        .toEqual(["consent_stage_capture_invalid"]);
    }
  });
});

const finding = (name: string, gaps: string[], extra: object = {}) =>
  ({ source: "cookie" as "cookie" | "local_storage", name, domain: FIXTURE_SITE, missing: gaps as never, category: "dark" as const,
    persistence: "session" as const, ...extra });

describe("CLAVES: D10 con las preferencias valoradas", () => {
  const read = (name: string, gaps: string[], declaration: "undeclared" | "declared_tracking" = "undeclared") =>
    readConsentStageKeys(observedBrowser({
      cookies: [cookie(name)],
      consentStageCapture: {
        snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
        controlNodes: [],
        preferenceKeys: [finding(name, gaps)],
      },
    }), { state: "read", declarationOf: () => declaration }, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

  it("la que cumple todo deja de ser «no reconocida»", () => {
    expect(read("theme", []).unrecognizedKeys).toEqual([]);
  });

  it("la que falla sigue indeterminada con su motivo", () => {
    const reading = read("theme", ["no_visible_match"]);
    expect(reading.unrecognizedKeys).toHaveLength(1);
    expect(reading.gaps).toEqual(["no_visible_match"]);
  });

  it("ni un rastreador ni una clave declarada de seguimiento se eximen por preferencia", () => {
    expect(read("_ga", []).nonExempt.total).toBe(1);
    expect(read("theme", [], "declared_tracking").unrecognizedKeys).toHaveLength(1);
  });
});

describe("CLAVES: la etapa publica lo comprobado y qué faltó", () => {
  const loadWith = (findings: ReturnType<typeof finding>[]) => cleanObservedLoad({
    browser: observedBrowser({
      cookies: [cookie("theme")],
      consentStageCapture: {
        snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
        controlNodes: [],
        preferenceKeys: findings,
      },
    }),
  });
  const publish = (first: ReturnType<typeof finding>[], second = first) =>
    publishConsentStage(publicationInputOf({ loads: [loadWith(first), loadWith(second)], cookiePolicy: { state: "not_located" } }),
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER).consentStage;

  it.each([
    ["session", "web_preference_session"], ["none", "web_preference_no_expiry"],
    ["up_to_year", "web_preference_expires_within_year"], ["over_year", "web_preference_expires_over_year"],
  ] as const)("cuando todo consta, es preferencia de la web y la duración (%s) es un dato", (persistence, note) => {
    expect(publish([finding("theme", [], { persistence })])).toEqual({
      status: "not_applicable", motive: "no_unexempt_cookies_two_loads",
      notes: ["web_preference_observed", "web_preference_cookie_sent_to_own_site", note, "web_preference_is_only_key"],
    });
  });

  it("en almacenamiento se dice que no apareció en ninguna petición", () => {
    const load = cleanObservedLoad({
      browser: observedBrowser({
        webStorage: [{ storageKind: "local_storage", keyName: "theme", hostname: FIXTURE_SITE }],
        consentStageCapture: {
          snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
          controlNodes: [],
          preferenceKeys: [finding("theme", [], { source: "local_storage", persistence: "none" })],
        },
      }),
    });
    expect(publishConsentStage(publicationInputOf({ loads: [load, load], cookiePolicy: { state: "not_located" } }),
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER).consentStage.notes)
      .toEqual(["web_preference_observed", "web_preference_storage_not_sent", "web_preference_no_expiry", "web_preference_is_only_key"]);
  });

  it("«solo una preferencia» no se dice si en una de las cargas hay además otra clave", () => {
    const load = (extra: readonly string[], own = ["theme"]) =>
      cleanObservedLoad({
        browser: observedBrowser({
          webStorage: [...own, ...extra].map((keyName) => ({ storageKind: "local_storage" as const, keyName, hostname: FIXTURE_SITE })),
          consentStageCapture: {
            snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
            controlNodes: [], preferenceKeys: own.map((name) => finding(name, [], { source: "local_storage", persistence: "none" })),
          },
        }),
      });
    const second = load(["mage-cache-storage"]);
    const stage = publishConsentStage(publicationInputOf({ loads: [load([]), second], cookiePolicy: { state: "not_located" } }),
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER).consentStage;
    expect(stage.notes).toContain("web_preference_observed");
    expect(stage.notes).not.toContain("web_preference_is_only_key");
  });

  it("cuando falla, sigue indeterminada y publica solo códigos cerrados", () => {
    expect(publish([finding("theme", ["sent_in_request", "no_visible_match"])])).toEqual({
      status: "indeterminate",
      motive: "unrecognized_undeclared",
      notes: ["preference_sent_in_request", "preference_no_visible_match"],
    });
  });

  it.each([
    ["el valor cambia", [finding("theme", [], { category: "light" })]],
    ["no se pudo comprobar en la otra carga", []],
  ])("si %s entre cargas, sigue indeterminada", (_case, second) => {
    const stage = publish([finding("theme", [])], second);
    expect(stage.status).toBe("indeterminate");
    expect(stage.notes).toContain("preference_not_stable_between_loads");
    expect(stage.notes).not.toContain("web_preference_observed");
  });
});
