import { describe, expect, it } from "vitest";
import type { ConsentStageCookiePolicyObservation, ConsentStageKeyRef } from "./public-audit-v2-consent-stage-observation-types.js";
import { readConsentStageKeys } from "./public-audit-v2-consent-stage-key-reading.js";
import { cookie, FIXTURE_SITE, observedBrowser } from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import { consentStageCookiePolicyOf } from "./public-audit-v2-consent-stage-cookie-policy.js";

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

  it("D10 desde la lectura pasiva: una clave declarada solo técnica o necesaria entra como declared_technical", () => {
    const policy = consentStageCookiePolicyOf({
      status: "read",
      source: { priority: 1, cmpId: null, tieBreak: false, otherCandidatesCount: 0 },
      declarations: [],
      technicalNames: ["zz_clave_probe"],
      declaredCount: 0,
      textSha256: "b".repeat(64),
    });
    const browser = observedBrowser({
      webStorage: [{ storageKind: "indexed_db", keyName: "zz_clave_probe", hostname: FIXTURE_SITE }],
    });
    expect(readKeys(browser, policy).unrecognizedKeys).toEqual([{ declaration: "declared_technical" }]);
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

  it("sin cookies ni claves, no hay recuento ni declaraciones", () => {
    const reading = readKeys(observedBrowser(), { state: "located_unread" });
    expect(reading.nonExempt.total).toBe(0);
    expect(reading.unrecognizedKeys).toEqual([]);
  });
});
