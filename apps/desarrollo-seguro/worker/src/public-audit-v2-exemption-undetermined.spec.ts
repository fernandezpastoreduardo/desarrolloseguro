import { describe, expect, it } from "vitest";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";
import {
  cleanObservedLoad, cookie, FIXTURE_SITE, observedBrowser,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { publicationInputOf } from "./public-audit-v2-consent-stage-publication-fixtures.js";
import { readConsentStageKeys } from "./public-audit-v2-consent-stage-key-reading.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import type { PublicAuditV2BrowserCookie, PublicAuditV2BrowserWebStorageEntry } from "./public-audit-v2-browser-observation-types.js";

const stored = (keyName: string, storageKind: "local_storage" | "session_storage" = "local_storage", hostname = FIXTURE_SITE):
  PublicAuditV2BrowserWebStorageEntry => ({ storageKind, keyName, hostname });
const loadWith = (cookies: PublicAuditV2BrowserCookie[], webStorage: PublicAuditV2BrowserWebStorageEntry[] = []) =>
  cleanObservedLoad({ browser: observedBrowser({ cookies, webStorage }) });
type Load = ReturnType<typeof loadWith>;
const publish = (first: Load, second = first) =>
  publishConsentStage(publicationInputOf({ loads: [first, second], cookiePolicy: { state: "not_located" } }),
    INTEGRATED_TRACKER_COOKIE_RECOGNIZER).consentStage;
const undetermined = {
  status: "indeterminate", motive: "recognized_exemption_undetermined", notes: ["recaptcha_exemption_undetermined"],
};

describe("CLAVES: reCAPTCHA es reconocida con exención no determinada", () => {
  it.each([
    ["_GRECAPTCHA propia", loadWith([cookie("_GRECAPTCHA", FIXTURE_SITE)])],
    ["_GRECAPTCHA de google.com", loadWith([cookie("_GRECAPTCHA", "www.google.com")])],
    ["_grecaptcha", loadWith([], [stored("_grecaptcha")])],
  ])("%s: se nombra y por sí sola no permite «no aplica»", (_case, load) => {
    expect(publish(load)).toEqual(undetermined);
  });

  it("basta una carga, sin volver discordantes las dos", () => {
    expect(publish(loadWith([], [stored("_grecaptcha")]), loadWith([]))).toEqual(undetermined);
    expect(publish(loadWith([]), loadWith([], [stored("_grecaptcha")]))).toEqual(undetermined);
  });

  it("junto a una desconocida manda la desconocida, y se sigue nombrando", () => {
    expect(publish(loadWith([cookie("clave_rara", FIXTURE_SITE)], [stored("_grecaptcha")]))).toEqual({
      status: "indeterminate", motive: "unrecognized_undeclared", notes: ["recaptcha_exemption_undetermined"],
    });
  });

  it.each([["rc::a", "local_storage"], ["rc::c", "session_storage"]] as const)(
    "%s no consta en documentación oficial: sigue «no reconocida» y no se nombra", (name, kind) => {
      expect(publish(loadWith([], [stored(name, kind)]))).toEqual({ status: "indeterminate", motive: "unrecognized_undeclared" });
    });

  it("no cuenta como sin catalogar ni como no exenta; en un dominio ajeno sigue sin catalogar", () => {
    const own = readConsentStageKeys(loadWith([cookie("_GRECAPTCHA", FIXTURE_SITE)]).browser, { state: "disabled" },
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
    expect([own.nonExempt.total, own.unrecognizedKeys.length]).toEqual([0, 0]);
    const foreign = readConsentStageKeys(loadWith([cookie("_GRECAPTCHA", "tercero.test")]).browser, { state: "disabled" },
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
    expect(foreign.unrecognizedKeys).toHaveLength(1);
  });
});
