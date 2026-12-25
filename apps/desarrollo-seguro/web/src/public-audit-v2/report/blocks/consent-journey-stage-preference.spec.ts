import { describe, expect, it } from "vitest";
import type { PublishedConsentStageNoteV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { CONSENT_STAGE_MOTIVE_COPY, CONSENT_STAGE_NOTE_COPY } from "../../copy/consent-stage-copy.js";
import { reportForConsentMotive } from "./consent-journey-stage-fixtures.js";
import { buildConsentStageModel } from "./consent-journey-stage-presenter.js";

const paragraphs = (notes: PublishedConsentStageNoteV2[]) => {
  const report = reportForConsentMotive("no_unexempt_cookies_two_loads");
  return buildConsentStageModel({ ...report, consentStage: { ...report.consentStage!, notes } })!.paragraphs.join(" ");
};
const notice = "Se muestra un aviso informativo, sin opciones para elegir.";
const only = "Solo observamos una preferencia de la web, que no identifica a nadie y no se observó su envío en ninguna petición.";

describe("CLAVES: texto de «no aplica» según lo visto", () => {
  it("el literal del dictamen solo sin aviso ni preferencia", () => {
    const [original] = CONSENT_STAGE_MOTIVE_COPY.no_unexempt_cookies_two_loads.paragraphs;
    expect(paragraphs([])).toBe(original);
  });

  it("con aviso informativo lo dice y no afirma que no haya mecanismos", () => {
    const text = paragraphs(["informational_notice_observed"]);
    expect(text.split(notice)).toHaveLength(2);
    expect(text).not.toMatch(/mecanismos/u);
    expect(text).toContain("No se han identificado tecnologías sujetas a consentimiento.");
    expect(text).toContain("no resulta aplicable");
  });

  it("con otros indicios de aviso no dice «sin opciones para elegir»", () => {
    const text = paragraphs(["consent_notice_signals_observed"]);
    expect(text).not.toMatch(/mecanismos|sin opciones/u);
    expect(text).toContain("indicios de un aviso");
  });

  it("aviso y preferencia como único dato guardado", () => {
    const text = paragraphs(["web_preference_observed", "web_preference_is_only_key", "informational_notice_observed"]);
    expect(text).toContain(notice);
    expect(text.split(only)).toHaveLength(2);
    expect(text).not.toMatch(/mecanismos|ningún sitio/u);
  });

  it("con otras claves o en una cookie no dice «solo» ni lo del envío", () => {
    const text = paragraphs(["web_preference_observed", "web_preference_cookie_sent_to_own_site"]);
    expect(text).not.toMatch(/mecanismos|Solo observamos|ninguna petición/u);
    expect(text).toContain("Observamos una preferencia de la web");
  });

  it("reCAPTCHA se nombra sin acusar", () => {
    const text = CONSENT_STAGE_NOTE_COPY.recaptcha_exemption_undetermined;
    expect(text).toMatch(/reCAPTCHA.*Google.*según su proveedor.*abusos/u);
    expect(text).not.toMatch(/incumpl|infrac|sin permiso|rastre|seguimiento/iu);
  });
});
