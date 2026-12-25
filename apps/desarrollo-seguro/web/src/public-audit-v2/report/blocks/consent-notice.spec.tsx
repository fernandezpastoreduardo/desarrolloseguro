import { cleanup, render, screen } from "@testing-library/react";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core";
import { afterEach, describe, expect, it } from "vitest";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { ConsentJourneyBlock } from "./consent-journey-block.js";
import { buildConsentNoticeModel } from "./consent-notice-presenter.js";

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

  it("sin aviso: «No vimos ningún aviso en N segundos»", () => {
    const model = buildConsentNoticeModel(reportWith({
      ...base, visible: "no", appearedAfterMs: null, visibleWithoutScrolling: null, options: [], trackingOrder: "tracking_without_notice",
    }))!;
    expect(model.sentences[0]).toBe("No vimos ningún aviso en 6 segundos.");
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
});
