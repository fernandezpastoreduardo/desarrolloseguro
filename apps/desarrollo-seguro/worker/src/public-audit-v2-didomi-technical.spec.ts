/**
 * Recorrido de didomi_token como técnica exenta (dictamen 20, sección 2; decisión del desarrollador 2026-12-23).
 * «Didomi detectado» = petición de tercero de tipo `script` a `*.didomi.io`, completada en la carga. Sin esa señal
 * la cookie sigue desconocida y la etapa no concluye «no aplica».
 */
import { describe, expect, it } from "vitest";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";
import { adaptConsentStageObservation } from "./public-audit-v2-consent-stage-input-adapter.js";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import {
  cleanObservedLoad,
  cookie,
  FIXTURE_SITE,
  observationWith,
  observedBrowser,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { readConsentStageKeys } from "./public-audit-v2-consent-stage-key-reading.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import { detectPageContext } from "./privacy-page-signal-detector.js";

const DIDOMI_SCRIPT: PublicAuditV2BrowserThirdPartyRequest = {
  hostname: "sdk.didomi.io",
  resourceType: "script",
  statusCode: 200,
  outcome: "completed",
  hasIdentifierParam: false,
};

const DIDOMI_TOKEN = cookie("didomi_token", FIXTURE_SITE);
const POLICY_DISABLED = { state: "disabled" } as const;

/** Carga limpia con el token de Didomi y, opcionalmente, con la petición del SDK. */
const loadWith = (thirdPartyRequests: PublicAuditV2BrowserThirdPartyRequest[]) =>
  cleanObservedLoad({ browser: observedBrowser({ cookies: [DIDOMI_TOKEN], thirdPartyRequests }) });

describe("detección de la señal Didomi en la carga", () => {
  it("un script completado a un host *.didomi.io es señal Didomi", () => {
    expect(detectPageContext([DIDOMI_SCRIPT]).signals).toEqual(["didomi_script"]);
  });

  it("no hay señal si el script está bloqueado, no es de tipo script o el host no es Didomi", () => {
    expect(detectPageContext([{ ...DIDOMI_SCRIPT, outcome: "blocked" }]).signals).toEqual([]);
    expect(detectPageContext([{ ...DIDOMI_SCRIPT, resourceType: "xhr" }]).signals).toEqual([]);
    expect(detectPageContext([{ ...DIDOMI_SCRIPT, hostname: "didomi.io.example.test" }]).signals).toEqual([]);
    expect(detectPageContext([]).signals).toEqual([]);
  });
});

describe("lectura de claves con didomi_token", () => {
  it("con señal Didomi la cookie no cuenta como desconocida ni como no exenta", () => {
    const reading = readConsentStageKeys(
      observedBrowser({ cookies: [DIDOMI_TOKEN], thirdPartyRequests: [DIDOMI_SCRIPT] }),
      POLICY_DISABLED,
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER,
    );
    expect(reading.unrecognizedKeys).toEqual([]);
    expect(reading.nonExempt.total).toBe(0);
  });

  it("sin señal Didomi la cookie sigue desconocida: comportamiento anterior", () => {
    const reading = readConsentStageKeys(observedBrowser({ cookies: [DIDOMI_TOKEN] }), POLICY_DISABLED, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
    expect(reading.unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
  });

  it("otra cookie desconocida sigue desconocida aunque haya señal Didomi", () => {
    const reading = readConsentStageKeys(
      observedBrowser({ cookies: [cookie("zz_probe_otra", FIXTURE_SITE)], thirdPartyRequests: [DIDOMI_SCRIPT] }),
      POLICY_DISABLED,
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER,
    );
    expect(reading.unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
  });
});

describe("recorrido completo de la etapa con didomi_token", () => {
  it("con Didomi detectado en ambas cargas: no aplica", () => {
    const observation = observationWith(POLICY_DISABLED, [loadWith([DIDOMI_SCRIPT]), loadWith([DIDOMI_SCRIPT])]);
    const decision = decideConsentStage(adaptConsentStageObservation(observation, INTEGRATED_TRACKER_COOKIE_RECOGNIZER));
    expect(decision).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
  });

  it("sin Didomi detectado: indeterminado por cookie desconocida, sin «no aplica»", () => {
    const observation = observationWith(POLICY_DISABLED, [loadWith([]), loadWith([])]);
    const decision = decideConsentStage(adaptConsentStageObservation(observation, INTEGRATED_TRACKER_COOKIE_RECOGNIZER));
    expect(decision).toEqual({ status: "indeterminate", motive: "unrecognized_undeclared", detail: null });
  });
});
