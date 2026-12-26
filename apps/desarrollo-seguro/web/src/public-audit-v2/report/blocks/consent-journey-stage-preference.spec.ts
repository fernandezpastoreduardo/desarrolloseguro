import { describe, expect, it } from "vitest";
import type { PublishedConsentStageNoteV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { CONSENT_STAGE_MOTIVE_COPY, CONSENT_STAGE_NOTE_COPY } from "../../copy/consent-stage-copy.js";
import { reportForConsentMotive } from "./consent-journey-stage-fixtures.js";
import { buildConsentStageModel } from "./consent-journey-stage-presenter.js";

const paragraphs = (notes: PublishedConsentStageNoteV2[]) => {
  const report = reportForConsentMotive("no_unexempt_cookies_two_loads");
  return buildConsentStageModel({ ...report, consentStage: { ...report.consentStage!, notes } })!.paragraphs.join(" ");
};
// Literales del dictamen n.º 43, tal como llegaron de la central.
const notice = "Durante las dos cargas independientes realizadas no se identificaron tecnologías sujetas a consentimiento. La web muestra un aviso informativo, sin opciones para elegir. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.";
const only = "Solo se observó una preferencia de interfaz de la web. En las observaciones realizadas no se observó que identificara directamente al usuario ni que se enviara a terceros.";

describe("CLAVES: texto de «no aplica» según lo visto", () => {
  it("el literal A1 solo sin aviso ni preferencia", () => {
    const [original] = CONSENT_STAGE_MOTIVE_COPY.no_unexempt_cookies_two_loads.paragraphs;
    expect(paragraphs([])).toBe(original);
  });

  it("con aviso informativo, el literal exacto", () => {
    expect(paragraphs(["informational_notice_observed"])).toBe(notice);
  });

  it("con aviso y preferencia no dice «solo»", () => {
    const text = paragraphs(["web_preference_observed", "web_preference_is_only_key", "informational_notice_observed"]);
    expect(text.startsWith(notice)).toBe(true);
    expect(text).not.toContain(only);
  });

  it("la preferencia como único hallazgo, literal", () => {
    const text = paragraphs(["web_preference_observed", "web_preference_is_only_key"]);
    expect(text.startsWith(only)).toBe(true);
    expect(text.split(only)).toHaveLength(2);
    expect(text).not.toMatch(/mecanismos/u);
  });

  it("con otros indicios de aviso no dice «sin opciones para elegir»", () => {
    const text = paragraphs(["consent_notice_signals_observed"]);
    expect(text).not.toMatch(/mecanismos|sin opciones/u);
    expect(text).toContain("indicios de un aviso");
  });

  it("con otras claves no dice «solo»", () => {
    const text = paragraphs(["web_preference_observed", "web_preference_cookie_sent_to_own_site"]);
    expect(text).not.toMatch(/mecanismos|Solo se observó/u);
    expect(text).toContain("Observamos una preferencia de la web");
  });

  it("reCAPTCHA: literal de exención, con el nombre en la nota", () => {
    const literal = "Tecnología reconocida; no se ha podido determinar su exención con la información observada.";
    expect(CONSENT_STAGE_MOTIVE_COPY.recognized_exemption_undetermined.paragraphs).toEqual([literal]);
    const report = reportForConsentMotive("unrecognized_undeclared");
    const other = buildConsentStageModel({
      ...report, consentStage: { ...report.consentStage!, notes: ["recaptcha_exemption_undetermined"] },
    })!.paragraphs.join(" ");
    expect(other.split(literal)).toHaveLength(2);
    expect(other).toContain("reCAPTCHA");
  });

  it("reCAPTCHA se nombra sin acusar", () => {
    const text = CONSENT_STAGE_NOTE_COPY.recaptcha_exemption_undetermined;
    expect(text).toMatch(/reCAPTCHA.*Google.*según la documentación del proveedor.*abusos/u);
    expect(text).not.toMatch(/incumpl|infrac|sin permiso|rastre|seguimiento/iu);
  });
});
