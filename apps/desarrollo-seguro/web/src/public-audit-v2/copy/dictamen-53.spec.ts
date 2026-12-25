/** Literales del dictamen 53 (spec legal-dictamen-53-2026-12-25.md). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CONSENT_NOTICE_OFFER_COPY } from "./consent-notice-copy.js";
import { DIMENSION_MISSING_COPY } from "./dimension-missing-copy.js";
import { DIMENSION_SUMMARY_COPY } from "./dimension-summary-copy.js";
import { KEY_POINT_BY_FINDING_CODE, KEY_POINTS_COPY } from "./key-points-copy.js";
import { scoreCoverageSentence, scoringCoverageSentence } from "./score-v3-copy.js";
import { SECURITY_HEADER_STATE_COPY } from "./security-header-state-copy.js";
import {
  TRANSPARENCY_CHECK_NAMES, TRANSPARENCY_DECLARED_DATA_COPY, TRANSPARENCY_SIGNAL_TEXTS, TRANSPARENCY_SIGNAL_TITLES,
} from "./transparency-copy.js";

const PAY_TITLE = "Alternativa de pago para rechazar en el primer paso";
const PAY_TEXT = "En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.";
const PARTNERS_TITLE = "Número elevado de socios declarados";

describe("dictamen 53", () => {
  it("12: alternativa de pago, sin «exige pagar» ni «hay que pagar»", () => {
    expect([KEY_POINTS_COPY.paidRejectTitle, TRANSPARENCY_SIGNAL_TITLES["TR-B4"], TRANSPARENCY_CHECK_NAMES["TR-B4"]])
      .toEqual([PAY_TITLE, PAY_TITLE, PAY_TITLE]);
    expect([CONSENT_NOTICE_OFFER_COPY.payToReject, TRANSPARENCY_SIGNAL_TEXTS["TR-B4"]]).toEqual([PAY_TEXT, PAY_TEXT]);
    expect(DIMENSION_MISSING_COPY.paidReject).toBe(`${PAY_TEXT} No se pudo comprobar`);
  });
  it("14: encabezado y descargo de los datos declarados", () => {
    expect(TRANSPARENCY_DECLARED_DATA_COPY.title).toBe("Datos que el sitio declara compartir al pulsar «Aceptar»");
    expect(TRANSPARENCY_DECLARED_DATA_COPY.note).toBe(
      "Es una declaración del propio sitio. No hemos pulsado «Aceptar» ni comprobado que esos datos se compartan efectivamente.");
  });
  it("15: cabecera presente que no alcanza el criterio publicado, con la tabla publicada en la metodología", () => {
    expect(SECURITY_HEADER_STATE_COPY.hsts.description).toBe(
      "La respuesta HTTPS incluye Strict-Transport-Security, pero su valor no alcanza el criterio publicado de este análisis.");
    expect(SECURITY_HEADER_STATE_COPY.referrerPolicy.description).toBe(
      "La respuesta HTTPS incluye Referrer-Policy, pero su valor no alcanza el criterio publicado de este análisis.");
    const methodology = readFileSync(resolve(process.cwd(), "../../../desarrollo-seguro/metodologia.html"), "utf8");
    for (const value of ["15768000", "no-referrer", "same-origin", "strict-origin", "strict-origin-when-cross-origin"]) {
      expect(methodology).toContain(`<code>${value}</code>`);
    }
  });
  it("16, 17 y 18: accesibilidad pública, cálculo por partes y cobertura que puntúa", () => {
    expect(KEY_POINT_BY_FINDING_CODE.dns_no_public_address!.title).toBe("No se pudo confirmar la accesibilidad pública de la web");
    expect(DIMENSION_SUMMARY_COPY.published.sentence).toBe(
      "Cada parte se calcula por separado. Una parte «No evaluada» no se ha podido medir en este informe; la evaluación global se calcula solo con las partes disponibles y se muestra como provisional cuando falta una parte que puntúa.");
    expect(scoringCoverageSentence(17, 20)).toBe("17 de 20 comprobaciones que puntúan resueltas.");
    // Seguridad no puntúa en la nota global: su tarjeta no lo afirma.
    expect(scoreCoverageSentence(3, 6)).toBe("3 de 6 comprobaciones resueltas.");
  });
  it("20: socios declarados y nombre del control de la primera capa", () => {
    expect([KEY_POINTS_COPY.partnersTitle, TRANSPARENCY_SIGNAL_TITLES["TR-C1"]]).toEqual([PARTNERS_TITLE, PARTNERS_TITLE]);
    expect(DIMENSION_MISSING_COPY.checks.L4).toBe("cómo rechazar en el primer paso");
  });
});
