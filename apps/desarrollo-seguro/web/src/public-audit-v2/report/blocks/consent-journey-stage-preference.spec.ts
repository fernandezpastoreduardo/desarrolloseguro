import { describe, expect, it } from "vitest";
import type { PublishedConsentStageNoteV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { CONSENT_STAGE_MOTIVE_COPY, CONSENT_STAGE_NOTE_COPY } from "../../copy/consent-stage-copy.js";
import { reportForConsentMotive } from "./consent-journey-stage-fixtures.js";
import { buildConsentStageModel } from "./consent-journey-stage-presenter.js";

const paragraphs = (notes: PublishedConsentStageNoteV2[]) => {
  const report = reportForConsentMotive("no_unexempt_cookies_two_loads");
  return buildConsentStageModel({ ...report, consentStage: { ...report.consentStage!, notes } })!.paragraphs.join(" ");
};

describe("CLAVES: «no aplica» con una preferencia observada no afirma que no haya mecanismos", () => {
  it("si es lo único observado y está en almacenamiento, lo dice así y una sola vez", () => {
    const text = paragraphs(["web_preference_observed", "web_preference_storage_not_sent", "web_preference_is_only_key"]);
    const only = "Solo observamos una preferencia de la web, que no identifica a nadie ni se envió a ningún sitio.";
    expect(text.split(only)).toHaveLength(2);
    expect(text).not.toMatch(/mecanismos/u);
    expect(text).toContain("no resulta aplicable");
  });

  it("con otras claves o en una cookie no dice «solo» ni «ningún sitio»", () => {
    const text = paragraphs(["web_preference_observed", "web_preference_cookie_sent_to_own_site"]);
    expect(text).not.toMatch(/mecanismos|Solo observamos|ningún sitio/u);
    expect(text).toContain("Observamos una preferencia de la web");
  });

  it("sin preferencia queda el literal del dictamen", () => {
    const [original] = CONSENT_STAGE_MOTIVE_COPY.no_unexempt_cookies_two_loads.paragraphs;
    expect(paragraphs([])).toBe(original);
  });

  it("reCAPTCHA se nombra sin acusar", () => {
    const text = CONSENT_STAGE_NOTE_COPY.recaptcha_exemption_undetermined;
    expect(text).toMatch(/reCAPTCHA.*Google.*según su proveedor.*abusos/u);
    expect(text).not.toMatch(/incumpl|infrac|sin permiso|rastre|seguimiento/iu);
  });
});
