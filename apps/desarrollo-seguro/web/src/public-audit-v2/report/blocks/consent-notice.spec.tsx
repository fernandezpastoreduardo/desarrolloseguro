import { cleanup, render, screen } from "@testing-library/react";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core";
import { afterEach, describe, expect, it } from "vitest";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { ConsentJourneyBlock } from "./consent-journey-block.js";
import { buildConsentNoticeModel } from "./consent-notice-presenter.js";

import { getLimitationLabel, getReportLimitationLabel } from "../public-audit-report-copy.js";
type Notice = Record<string, unknown>;
const base: Notice = {
  version: 1, visible: "yes", appearedAfterMs: 1200, observedMs: 6000, visibleWithoutScrolling: true,
  options: ["accept", "reject", "configure"], trackingOrder: "tracking_after_notice", loadsAgree: true,
};
function reportWith(consentNotice: Notice) {
  return parsePublicAuditPublicReportV2({ ...publicAuditReportV2Fixture("complete"), consentNotice });
}

describe("aviso de consentimiento visible al entrar (frases llanas)", () => {
  afterEach(cleanup);

  it("sin consentNotice no se pinta nada y el informe queda como antes", () => {
    const report = publicAuditReportV2Fixture("complete");
    expect(buildConsentNoticeModel(report)).toBeNull();
    const { container } = render(<ConsentJourneyBlock report={report} />);
    expect(container.querySelector(".ds-consent-notice")).toBeNull();
  });

  it("aviso visible: opciones, instante, sin desplazarse y orden de las cookies", () => {
    expect(buildConsentNoticeModel(reportWith(base))!.sentences).toEqual([
      "Al entrar se veía un aviso con las opciones aceptar, rechazar y configurar. Apareció a los 1,2 segundos y se veía sin desplazarse.",
      "Las cookies de seguimiento aparecieron después de que el aviso fuera visible.",
    ]);
  });

  it("aviso que obliga a desplazarse, sin opciones reconocibles y con cookies antes", () => {
    const model = buildConsentNoticeModel(reportWith({
      ...base, options: [], visibleWithoutScrolling: false, appearedAfterMs: 3000, trackingOrder: "tracking_before_notice",
    }))!;
    expect(model.sentences[0]).toBe("Al entrar se veía un aviso de cookies, sin opciones que pudiéramos reconocer. Apareció a los 3 segundos y hacía falta desplazarse para verlo.");
    expect(model.sentences[1]).toBe("Las cookies de seguimiento aparecieron antes de que el aviso fuera visible.");
  });

  it("sin opciones y etapa «No aplica»: aviso solo informativo, sin «opciones que pudiéramos reconocer»", () => {
    const stage = { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" };
    const report = parsePublicAuditPublicReportV2({ ...publicAuditReportV2Fixture("complete"), consentStage: stage, consentNotice: { ...base, options: [] } });
    expect(buildConsentNoticeModel(report)!.sentences[0]).toBe("Al entrar se veía un aviso informativo sobre cookies, sin botones para elegir. Apareció a los 1,2 segundos y se veía sin desplazarse.");
  });

  it("sin aviso: «No se observó ningún aviso durante los primeros N segundos de esta carga»", () => {
    const model = buildConsentNoticeModel(reportWith({
      ...base, visible: "no", appearedAfterMs: null, visibleWithoutScrolling: null, options: [], trackingOrder: "tracking_without_notice",
    }))!;
    expect(model.sentences[0]).toBe("No se observó ningún aviso durante los primeros 6 segundos de esta carga.");
  });

  it("no determinado, con y sin discordancia de cargas, sin frase de orden", () => {
    const undetermined = { ...base, visible: "undetermined", appearedAfterMs: null, visibleWithoutScrolling: null, options: [], trackingOrder: "undetermined" };
    expect(buildConsentNoticeModel(reportWith(undetermined))!.sentences).toEqual(["No pudimos determinar si había un aviso al entrar."]);
    expect(buildConsentNoticeModel(reportWith({ ...undetermined, loadsAgree: false }))!.sentences)
      .toEqual(["No pudimos determinar si había un aviso al entrar: las dos cargas no coincidieron."]);
  });

  it("se pinta en el bloque del consentimiento y no usa vocabulario jurídico prohibido", () => {
    const { container } = render(<ConsentJourneyBlock report={reportWith(base)} />);
    expect(screen.getByLabelText("Aviso al entrar")).toBeInTheDocument();
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("oferta del primer paso: botones literales, socios y pago para rechazar, sin calificar", () => {
    const model = buildConsentNoticeModel(reportWith({
      ...base, options: ["accept", "configure", "pay"], trackingOrder: "no_tracking_cookies",
      buttons: [{ option: "pay", label: "Pagar y rechazar" }, { option: "accept", label: "Aceptar todas" }, { option: "configure", label: "Configurar" }],
      declaredPartners: 889,
    }))!;
    expect(model.sentences).toEqual([
      expect.stringContaining("Al entrar se veía un aviso con las opciones aceptar, configurar y pagar."),
      "Los botones del primer paso decían: «Pagar y rechazar», «Aceptar todas», «Configurar».",
      "El aviso o gestor de consentimiento declaraba 889 socios.",
      "En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.",
      "No vimos cookies de seguimiento al entrar.",
    ]);
    const { container } = render(<ConsentJourneyBlock report={reportWith({ ...base, options: ["accept", "configure", "pay"], buttons: [{ option: "pay", label: "Pagar y rechazar" }, { option: "accept", label: "Aceptar todas" }, { option: "configure", label: "Configurar" }], declaredPartners: 889 })} />);
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("«Se puede rechazar finalidad por finalidad» solo cuando se vio; sin pago no hay frase de pago", () => {
    const withReject = buildConsentNoticeModel(reportWith({ ...base, purposeRejectInConfigure: true }))!;
    expect(withReject.sentences).toContain("Se puede rechazar finalidad por finalidad dentro de Configurar.");
    expect(withReject.sentences.join(" ")).not.toContain("alternativa de pago");
    const unseen = buildConsentNoticeModel(reportWith({ ...base, options: ["accept", "configure", "pay"] }))!;
    expect(unseen.sentences.join(" ")).not.toContain("finalidad por finalidad");
    expect(unseen.sentences).toContain("En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.");
  });
});

describe("rechazar solo pagando", () => {
  it("dice que no se probó el rechazo por exigir pago, no que faltara la opción", () => {
    const code = "consent_reject_option_not_located";
    const paid = { ...publicAuditReportV2Fixture("complete"), consentNotice: { ...base, options: ["accept", "configure", "pay"] } };
    expect(getReportLimitationLabel(paid as never, code)).toBe("En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.");
    expect(getReportLimitationLabel(publicAuditReportV2Fixture("complete"), code)).toBe(getLimitationLabel(code));
  });
});
