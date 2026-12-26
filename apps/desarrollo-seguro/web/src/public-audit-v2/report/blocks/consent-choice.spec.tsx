import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { buildConsentNoticeModel } from "./consent-notice-presenter.js";

const choice = {
  version: 1, choice: "technical_only", buttonLabel: "Solo cookies técnicas", exclusionsExplained: "yes",
  nonNecessaryExcluded: false, excludedScope: "unknown", loads: ["tracking_continued", "not_exercised"], trackingObserved: true, secondLoad: "not_read",
};
const sentences = (consentChoice: Record<string, unknown>) =>
  buildConsentNoticeModel(parsePublicAuditPublicReportV2({ ...publicAuditReportV2Fixture("complete"), consentChoice }))?.sentences;

const LITERAL = "El aviso no ofrecía una opción denominada «Rechazar». Después de seleccionar «Solo cookies técnicas», se " +
  "observaron tecnologías de seguimiento o publicidad que continuaron instalándose o transmitiéndose. Este resultado " +
  "describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa.";

describe("REJ2: botón sustituto de «Rechazar» en el informe", () => {
  it("publica el literal con «solo técnicas»", () => {
    expect(sentences(choice)).toEqual([LITERAL]);
  });

  it("con otro botón cita su rótulo y, si es de funcionales, añade la frase de las categorías", () => {
    expect(sentences({ ...choice, choice: "functional_only", buttonLabel: "Solo funcionales" })).toEqual([
      LITERAL.replace("Solo cookies técnicas", "Solo funcionales"),
      "No se ha podido determinar qué categorías quedaban excluidas por la opción seleccionada.",
    ]);
  });

  it("sin rastreo observado, o si la elección fue rechazar, no añade texto", () => {
    expect(sentences({ ...choice, trackingObserved: false, loads: ["nothing_remained", "not_exercised"], secondLoad: "not_run" })).toBeUndefined();
    expect(sentences({ ...choice, choice: "reject", buttonLabel: null, exclusionsExplained: null, nonNecessaryExcluded: null,
      excludedScope: null, loads: null, secondLoad: "reproduced" })).toBeUndefined();
  });
});
