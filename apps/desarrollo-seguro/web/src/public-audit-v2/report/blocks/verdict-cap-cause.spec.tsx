import { cleanup, render } from "@testing-library/react";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { CAP_TEXT_50_INFORMATIVE } from "@desarrolloseguro/core/public-audit-rubric-v4-copy";
import { TLS_CAP_TEXT_V1 } from "@desarrolloseguro/core/public-audit-security-dimension-v1";
import { afterEach, describe, expect, it } from "vitest";
import { legalPresentationReport } from "../../test-support/legal-report-fixture.js";
import { capSentence50For } from "./cap-sentence.js";
import { VerdictBlock } from "./verdict-block.js";
import { selectVerdict } from "./verdict-presenter.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";
import { technicalCapReportWithScoreV3 } from "./verdict-technical-cap-fixtures.js";

type Report = PublicAuditPublishedReportV2;

const GENERIC = "La metodología de DesarrolloSeguro limita esta nota a un máximo de 50 sobre 100 por un hallazgo acreditado que se detalla en este informe.";
const SCOPE = "Solo se ha analizado la página de inicio.";

const textOf = (report: Report): string => render(<VerdictBlock model={selectVerdict(report)} />).container.textContent ?? "";

afterEach(cleanup);

describe("el tope 50 dice su causa real", () => {
  it("con certificado caducado usa el literal TLS (dictamen 34 E3) y no menciona el rechazo", () => {
    const text = textOf(technicalCapReportWithScoreV3());
    expect(text).toContain(TLS_CAP_TEXT_V1);
    expect(text).not.toContain("después de seleccionar «Rechazar»");
  });

  it.each([
    ["tls_certificate_expired", undefined, TLS_CAP_TEXT_V1],
    [undefined, "tls_certificate_expired", TLS_CAP_TEXT_V1],
    ["informative_breach_accredited", "information_notice", CAP_TEXT_50_INFORMATIVE],
    ["non_exempt_installation_visible_or_indeterminate", "tracking_storage_before_choice", GENERIC],
    [undefined, "tracking_storage_before_choice", GENERIC],
    [undefined, undefined, GENERIC],
  ])("causa %s / hallazgo %s", (reason, findingCode, expected) => {
    expect(capSentence50For({ reason, findingCode, presenceOnly: false })).toBe(expected);
  });

  it.each([
    ["rejection_not_respected_accredited", "tracking_storage_before_choice"],
    [undefined, "tracking_storage_appears_after_reject"],
    [undefined, "tracking_identifier_after_reject"],
  ])("el rechazo (%s / %s) conserva el dictamen 44", (reason, findingCode) => {
    expect(capSentence50For({ reason, findingCode, presenceOnly: false })).toContain("después de seleccionar «Rechazar»");
  });
});

describe("«solo la portada» no sale si la portada no se observó", () => {
  const base = () => reportWithScoreV3({ score: 50 });
  const withCoverage = (coverage: Partial<Report["coverage"]>, extra: Partial<Report> = {}): Report => {
    const report = base();
    return { ...report, ...extra, coverage: { ...report.coverage, ...coverage } } as Report;
  };

  it("sale cuando se observó", () => {
    expect(textOf(legalPresentationReport())).toContain(SCOPE);
  });

  it("no sale con la observación esencial fallida", () => {
    expect(textOf(withCoverage({ essentialObservationStatus: "failed" }))).not.toContain(SCOPE);
  });

  it("no sale con la navegación sin observar", () => {
    const unobserved = [{ controlId: "DS-NAV-01", stage: "navigation", causeCode: "capture_navigation_failed" }] as unknown as Report["coverage"]["unobserved"];
    expect(textOf(withCoverage({ essentialObservationStatus: "incomplete", unobserved }))).not.toContain(SCOPE);
  });

  it("no sale con la etapa de navegación fallida", () => {
    const timeline = base().timeline.map((item) => item.stage === "navigation" ? { ...item, state: "failed" as const } : item);
    expect(timeline.some(({ stage, state }) => stage === "navigation" && state === "failed")).toBe(true);
    expect(textOf(withCoverage({}, { timeline }))).not.toContain(SCOPE);
  });
});
