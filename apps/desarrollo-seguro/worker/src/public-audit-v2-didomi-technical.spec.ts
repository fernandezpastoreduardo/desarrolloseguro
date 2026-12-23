/**
 * Recorrido de las técnicas exentas condicionadas de Didomi (dictamen 21, L6 y L8; decidido por el abogado, sustituye
 * al dictamen 20). Solo un SDK operativo en la carga las reconoce. Una petición a `*.didomi.io` sola no basta: la cookie
 * queda desconocida y la etapa no concluye «no aplica».
 */
import { describe, expect, it } from "vitest";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";
import { adaptConsentStageObservation } from "./public-audit-v2-consent-stage-input-adapter.js";
import {
  cleanObservedLoad,
  cookie,
  FIXTURE_SITE,
  observationWith,
  observedBrowser,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { readConsentStageKeys } from "./public-audit-v2-consent-stage-key-reading.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import { bindPageContext } from "./privacy-tracker-page-context.js";
import { detectPageContext } from "./privacy-page-signal-detector.js";
import type { DidomiSdkObservation } from "./privacy-didomi-evidence.js";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";

const OPERATIVE_SDK: DidomiSdkObservation = {
  host: "didomi_default_domain",
  apiInitialized: true,
  configurationObserved: true,
  codeAttribution: false,
  storageStructureDocumented: false,
  consentManagementPurpose: true,
};

const DIDOMI_SCRIPT: PublicAuditV2BrowserThirdPartyRequest = {
  hostname: "sdk.didomi.io",
  resourceType: "script",
  statusCode: 200,
  outcome: "completed",
  hasIdentifierParam: false,
};

const DIDOMI_TOKEN = cookie("didomi_token", FIXTURE_SITE);
const POLICY_DISABLED = { state: "disabled" } as const;

/** Recognizer ligado al contexto de página que produce el SDK observado (o ninguno). */
const recognizerWith = (sdk: DidomiSdkObservation | null) =>
  bindPageContext(INTEGRATED_TRACKER_COOKIE_RECOGNIZER, detectPageContext(sdk));

const loadWith = (thirdPartyRequests: PublicAuditV2BrowserThirdPartyRequest[]) =>
  cleanObservedLoad({ browser: observedBrowser({ cookies: [DIDOMI_TOKEN], thirdPartyRequests }) });

describe("lectura de claves con didomi_token", () => {
  it("con SDK operativo la cookie no cuenta como desconocida ni como no exenta", () => {
    const reading = readConsentStageKeys(
      observedBrowser({ cookies: [DIDOMI_TOKEN] }),
      POLICY_DISABLED,
      recognizerWith(OPERATIVE_SDK),
    );
    expect(reading.unrecognizedKeys).toEqual([]);
    expect(reading.nonExempt.total).toBe(0);
  });

  it("solo la petición a *.didomi.io no basta: la cookie sigue desconocida", () => {
    const reading = readConsentStageKeys(
      observedBrowser({ cookies: [DIDOMI_TOKEN], thirdPartyRequests: [DIDOMI_SCRIPT] }),
      POLICY_DISABLED,
      recognizerWith(null),
    );
    expect(reading.unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
  });

  it("un SDK no acreditado o no inicializado no activa la técnica", () => {
    const notAccredited = readConsentStageKeys(
      observedBrowser({ cookies: [DIDOMI_TOKEN] }),
      POLICY_DISABLED,
      recognizerWith({ ...OPERATIVE_SDK, host: "not_accredited" }),
    );
    expect(notAccredited.unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
    const notInitialized = readConsentStageKeys(
      observedBrowser({ cookies: [DIDOMI_TOKEN] }),
      POLICY_DISABLED,
      recognizerWith({ ...OPERATIVE_SDK, apiInitialized: false }),
    );
    expect(notInitialized.unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
  });

  it("otra cookie desconocida sigue desconocida aunque el SDK sea operativo", () => {
    const reading = readConsentStageKeys(
      observedBrowser({ cookies: [cookie("zz_probe_otra", FIXTURE_SITE)] }),
      POLICY_DISABLED,
      recognizerWith(OPERATIVE_SDK),
    );
    expect(reading.unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
  });
});

describe("recorrido completo de la etapa con didomi_token", () => {
  it("con SDK operativo en ambas cargas: no aplica", () => {
    const observation = observationWith(POLICY_DISABLED, [loadWith([]), loadWith([])]);
    const decision = decideConsentStage(adaptConsentStageObservation(observation, recognizerWith(OPERATIVE_SDK)));
    expect(decision).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
  });

  it("solo petición a *.didomi.io: indeterminado, sin «no aplica»", () => {
    const observation = observationWith(POLICY_DISABLED, [loadWith([DIDOMI_SCRIPT]), loadWith([DIDOMI_SCRIPT])]);
    const decision = decideConsentStage(adaptConsentStageObservation(observation, recognizerWith(null)));
    expect(decision).toEqual({ status: "indeterminate", motive: "unrecognized_undeclared", detail: null });
  });

  it("sin SDK observado: indeterminado por cookie desconocida, sin «no aplica»", () => {
    const observation = observationWith(POLICY_DISABLED, [loadWith([]), loadWith([])]);
    const decision = decideConsentStage(adaptConsentStageObservation(observation, recognizerWith(null)));
    expect(decision).toEqual({ status: "indeterminate", motive: "unrecognized_undeclared", detail: null });
  });
});
