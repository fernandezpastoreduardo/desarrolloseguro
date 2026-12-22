/**
 * Fuente única del catálogo en la etapa de consentimiento (Q19, `public-audit-v2-mvp-integration.md`, sección 13).
 * Un catálogo inyectado distinto del integrado debe gobernar la clasificación de cookies y claves de la etapa.
 */
import { describe, expect, it } from "vitest";
import type { PrivacyTrackerCookieClassification, TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import { adaptConsentStageLoad } from "./public-audit-v2-consent-stage-load-adapter.js";
import { readConsentStageKeys } from "./public-audit-v2-consent-stage-key-reading.js";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";
import {
  cleanObservedLoad,
  cookie,
  FIXTURE_SITE,
  observedBrowser,
  observationWith,
  POLICY_READ_UNDECLARED_ONLY,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { publicationInputOf } from "./public-audit-v2-consent-stage-publication-fixtures.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

/** Catálogo sintético: reconoce solo `zz_injected_cookie` como analítica de primera parte. */
const INJECTED_NAME = "zz_injected_cookie";
const INJECTED: TrackerCookieRecognizer = {
  classifyTrackerCookie: (name: unknown): PrivacyTrackerCookieClassification =>
    name === INJECTED_NAME
      ? { recognized: true, providerId: "synthetic-injected", provider: "Sintético", category: "analytics", basis: "provider_domain" }
      : { recognized: false, providerId: null, provider: null, category: null, basis: null },
};

const injectedCookieBrowser = () => observedBrowser({ cookies: [cookie(INJECTED_NAME)] });
const withInjectedCookie = () => cleanObservedLoad({ browser: injectedCookieBrowser() });

describe("etapa de consentimiento con catálogo inyectado (Q19)", () => {
  it("la lectura de claves clasifica con el catálogo inyectado, no con el integrado", () => {
    const withInjected = readConsentStageKeys(injectedCookieBrowser(), POLICY_READ_UNDECLARED_ONLY, INJECTED);
    const withIntegrated = readConsentStageKeys(injectedCookieBrowser(), POLICY_READ_UNDECLARED_ONLY, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
    expect(withInjected.nonExempt.total).toBe(1);
    expect(withInjected.unrecognizedKeys).toHaveLength(0);
    expect(withIntegrated.nonExempt.total).toBe(0);
    expect(withIntegrated.unrecognizedKeys).toHaveLength(1);
  });

  it("el adaptador de carga traslada el recuento del catálogo inyectado", () => {
    const input = adaptConsentStageLoad(withInjectedCookie(), POLICY_READ_UNDECLARED_ONLY, INJECTED);
    expect(input.nonExempt.total).toBe(1);
    expect(input.nonExempt.byCategory.analytics).toBe(1);
    expect(input.unrecognizedKeys).toHaveLength(0);
  });

  it("la publicación decide con el catálogo inyectado: cookie no exenta y señal de ausencia", () => {
    const observation = observationWith(POLICY_READ_UNDECLARED_ONLY, [withInjectedCookie(), withInjectedCookie()]);
    const injected = publishConsentStage(publicationInputOf(observation), INJECTED);
    const integrated = publishConsentStage(publicationInputOf(observation), INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
    expect(injected.consentStage).toEqual({ status: "applicable", motive: "unexempt_cookies_normal_flow" });
    expect(injected.nonExemptCookiesBeforeChoice).toBe(true);
    expect(integrated.consentStage).toEqual({ status: "indeterminate", motive: "unrecognized_undeclared" });
    expect(integrated.nonExemptCookiesBeforeChoice).toBe(false);
  });

  it("con el catálogo por defecto, la publicación es idéntica a la del catálogo integrado", () => {
    const defaultRecognizer = createDefaultPublicAuditTrackerCatalogV2().classifier;
    const cases = [
      observationWith(POLICY_READ_UNDECLARED_ONLY),
      observationWith(POLICY_READ_UNDECLARED_ONLY, [
        cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie("_ga", FIXTURE_SITE)] }) }),
        cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie("_ga", FIXTURE_SITE)] }) }),
      ]),
    ];
    for (const observation of cases) {
      expect(publishConsentStage(publicationInputOf(observation), defaultRecognizer))
        .toEqual(publishConsentStage(publicationInputOf(observation), INTEGRATED_TRACKER_COOKIE_RECOGNIZER));
    }
  });
});
