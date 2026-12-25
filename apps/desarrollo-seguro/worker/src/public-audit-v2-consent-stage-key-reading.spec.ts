import { describe, expect, it } from "vitest";
import type { ConsentStageCookiePolicyObservation, ConsentStageKeyRef } from "./public-audit-v2-consent-stage-observation-types.js";
import { readConsentStageKeys } from "./public-audit-v2-consent-stage-key-reading.js";
import { cookie, FIXTURE_SITE, observedBrowser } from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const readKeys = (browser: Parameters<typeof readConsentStageKeys>[0], policy: Parameters<typeof readConsentStageKeys>[1]) =>
  readConsentStageKeys(browser, policy, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

describe("lectura de claves de la etapa de consentimiento (T2a)", () => {
  it("las claves de almacenamiento cuentan en D5 igual que las cookies", () => {
    const browser = observedBrowser({
      webStorage: [{ storageKind: "local_storage", keyName: "_ga", hostname: FIXTURE_SITE }],
    });
    const reading = readKeys(browser, { state: "disabled" });
    expect(reading.nonExempt.total).toBe(1);
  });

  it("las claves de almacenamiento no reconocidas entran en D10 con su declaración", () => {
    const browser = observedBrowser({
      webStorage: [{ storageKind: "indexed_db", keyName: "zz_clave_probe", hostname: FIXTURE_SITE }],
    });
    const reading = readKeys(browser, { state: "disabled" });
    expect(reading.unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
  });

  it("la lectura de la política recibe nombre y dominio de cada clave no reconocida, sin devolverlos", () => {
    const seen: ConsentStageKeyRef[] = [];
    const policy: ConsentStageCookiePolicyObservation = {
      state: "read",
      declarationOf: (key) => {
        seen.push(key);
        return "declared_tracking";
      },
    };
    const browser = observedBrowser({ cookies: [cookie("zz_cookie_probe", "tercero.test")] });
    const reading = readKeys(browser, policy);
    expect(seen).toEqual([{ name: "zz_cookie_probe", domain: "tercero.test" }]);
    expect(reading.unrecognizedKeys).toEqual([{ declaration: "declared_tracking" }]);
    expect(JSON.stringify(reading)).not.toContain("zz_cookie_probe");
  });

  it.each(["ASP.NET_SessionId", "__RequestVerificationToken"])(
    "INC56: la cookie técnica documentada %s del propio sitio no cuenta como sin catalogar", (name) => {
      const reading = readKeys(observedBrowser({ cookies: [cookie(name, `www.${FIXTURE_SITE}`)] }), { state: "disabled" });
      expect(reading.unrecognizedKeys).toEqual([]);
      expect(reading.nonExempt.total).toBe(0);
    });

  it.each([
    ["ServerID solo por el nombre", cookie("ServerID", FIXTURE_SITE)],
    ["el nombre documentado en un dominio ajeno", cookie("ASP.NET_SessionId", "tercero.test")],
  ])("INC56: sigue sin catalogar %s", (_case, observed) => {
    expect(readKeys(observedBrowser({ cookies: [observed] }), { state: "disabled" }).unrecognizedKeys)
      .toEqual([{ declaration: "undeclared" }]);
  });

  it("INC56: una clave de almacenamiento con ese nombre no es la cookie documentada", () => {
    const browser = observedBrowser({ webStorage: [{ storageKind: "local_storage", keyName: "ASP.NET_SessionId", hostname: FIXTURE_SITE }] });
    expect(readKeys(browser, { state: "disabled" }).unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
  });

  it("INC56: si el sitio la declara como seguimiento, la declaración prevalece", () => {
    const reading = readKeys(observedBrowser({ cookies: [cookie("ASP.NET_SessionId", FIXTURE_SITE)] }),
      { state: "read", declarationOf: () => "declared_tracking" });
    expect(reading.unrecognizedKeys).toEqual([{ declaration: "declared_tracking" }]);
  });

  it("sin cookies ni claves, no hay recuento ni declaraciones", () => {
    const reading = readKeys(observedBrowser(), { state: "located_unread" });
    expect(reading.nonExempt.total).toBe(0);
    expect(reading.unrecognizedKeys).toEqual([]);
  });
});
