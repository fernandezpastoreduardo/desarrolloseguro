import { describe, expect, it } from "vitest";
import {
  classifyDidomiCookieState,
  didomiPageSignals,
  isDidomiSdkOperative,
  type DidomiSdkObservation,
} from "./privacy-didomi-evidence.js";

const OPERATIVE: DidomiSdkObservation = {
  host: "didomi_default_domain",
  apiInitialized: true,
  configurationObserved: true,
  codeAttribution: false,
  storageStructureDocumented: false,
  consentManagementPurpose: true,
};
const SCRIPT_ONLY = { scriptRequestToDidomiHost: true, trackingUseObserved: false } as const;
const NO_SCRIPT = { scriptRequestToDidomiHost: false, trackingUseObserved: false } as const;

describe("criterio mínimo de SDK operativo (dictamen 21, L8)", () => {
  it("es operativo con API inicializada, origen acreditado, corroboración y finalidad", () => {
    expect(isDidomiSdkOperative(OPERATIVE)).toBe(true);
    expect(isDidomiSdkOperative({ ...OPERATIVE, host: "custom_domain_accredited" })).toBe(true);
    expect(isDidomiSdkOperative({ ...OPERATIVE, configurationObserved: false, codeAttribution: true })).toBe(true);
    expect(isDidomiSdkOperative({ ...OPERATIVE, configurationObserved: false, storageStructureDocumented: true })).toBe(true);
  });

  it("no es operativo sin API inicializada, sin origen acreditado, sin corroboración o sin finalidad", () => {
    expect(isDidomiSdkOperative(null)).toBe(false);
    expect(isDidomiSdkOperative({ ...OPERATIVE, apiInitialized: false })).toBe(false);
    expect(isDidomiSdkOperative({ ...OPERATIVE, host: "not_accredited" })).toBe(false);
    expect(isDidomiSdkOperative({ ...OPERATIVE, configurationObserved: false })).toBe(false);
    expect(isDidomiSdkOperative({ ...OPERATIVE, consentManagementPurpose: false })).toBe(false);
  });

  it("solo emite la señal de página cuando es operativo", () => {
    expect(didomiPageSignals(OPERATIVE)).toEqual(["didomi_sdk_operative"]);
    expect(didomiPageSignals(null)).toEqual([]);
    expect(didomiPageSignals({ ...OPERATIVE, apiInitialized: false })).toEqual([]);
  });
});

describe("matriz de estados de cookies técnicas de Didomi (dictamen 21, L8)", () => {
  it("cookie reconocida + SDK operativo + finalidad => técnica exenta condicionada", () => {
    expect(classifyDidomiCookieState("didomi_token", OPERATIVE, NO_SCRIPT)).toBe("exempt_conditioned");
    expect(classifyDidomiCookieState("euconsent-v2", OPERATIVE, SCRIPT_ONLY)).toBe("exempt_conditioned");
  });

  it("SDK desde dominio personalizado acreditado con finalidad => exenta", () => {
    expect(classifyDidomiCookieState("didomi_dcs", { ...OPERATIVE, host: "custom_domain_accredited" }, NO_SCRIPT)).toBe("exempt_conditioned");
  });

  it("solo petición a *.didomi.io, sin SDK capturado => atribución pendiente", () => {
    expect(classifyDidomiCookieState("didomi_token", null, SCRIPT_ONLY)).toBe("attribution_pending");
  });

  it("cookie reconocida sin corroboración del CMP => finalidad indeterminada", () => {
    expect(classifyDidomiCookieState("didomi_token", null, NO_SCRIPT)).toBe("purpose_indeterminate");
    expect(classifyDidomiCookieState("didomi_token", { ...OPERATIVE, host: "not_accredited" }, SCRIPT_ONLY)).toBe("purpose_indeterminate");
  });

  it("evidencia de uso para seguimiento => no exenta", () => {
    expect(classifyDidomiCookieState("didomi_token", OPERATIVE, { scriptRequestToDidomiHost: true, trackingUseObserved: true })).toBe(
      "tracking_use_observed",
    );
  });

  it("cookies que no son de Didomi no reciben estado de Didomi", () => {
    expect(classifyDidomiCookieState("_ga", OPERATIVE, SCRIPT_ONLY)).toBe("not_didomi_cookie");
    expect(classifyDidomiCookieState(undefined, OPERATIVE, SCRIPT_ONLY)).toBe("not_didomi_cookie");
  });
});
