import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { VISITOR_ADVICE_COPY } from "../../copy/visitor-advice-copy.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import type { PublicAuditReport } from "../report-block.js";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { VisitorAdviceBlock } from "./visitor-advice-block.js";
import { selectVisitorAdvice } from "./visitor-advice-presenter.js";

const finding = (findingCode: string, status = "accredited") => ({ findingCode, status, classification: "legal", evidenceRefs: [] });
const report = (findings: object[], options?: string[]): PublicAuditReport => ({
  ...publicAuditReportV2Fixture("complete"),
  findings,
  ...(options === undefined ? {} : { consentNotice: { options } }),
}) as unknown as PublicAuditReport;
const paywall = ["accept", "configure", "pay"];

describe("«Qué puedes hacer» (RD-7)", () => {
  afterEach(cleanup);

  it.each(["tracking_storage_before_choice", "tracking_identifier_before_choice", "tracking_storage_persists_after_reject",
    "tracking_storage_appears_after_reject", "tracking_identifier_after_reject", "no_notice_unexempt_cookies_before_choice"])(
    "con %s acreditado, solo reclamar ante la AEPD", (code) => {
      const model = selectVisitorAdvice(report([finding(code)], paywall))!;
      expect(model).toEqual({ advice: "complaint", trigger: "accredited-tracking-finding" });
      const { container } = render(<VisitorAdviceBlock model={model} />);
      expect(container.textContent).toBe("Qué puedes hacerPuedes reclamar ante la Agencia Española de Protección de Datos (AEPD).");
      const link = screen.getByRole("link");
      expect(link.getAttribute("href")).toBe("https://sedeaepd.gob.es/");
      expect(link.getAttribute("rel")).toBe("noreferrer noopener");
    });

  it("sin hallazgo acreditado, con aceptar, pagar y «Configurar»: dice que no se probó", () => {
    const model = selectVisitorAdvice(report([finding("tracking_storage_before_choice", "indicated")], paywall))!;
    expect(model.advice).toBe("configure-not-tried");
    const { container } = render(<VisitorAdviceBlock model={model} />);
    expect(container.textContent).toContain(VISITOR_ADVICE_COPY.configureNotTried);
    expect(screen.queryByRole("link")).toBeNull();
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it.each([[["accept", "reject", "configure"]], [["accept", "pay"]], [["accept", "configure"]], [undefined]])(
    "sin la observación que lo activa (%j) no hay bloque", (options) => {
      expect(selectVisitorAdvice(report([], options))).toBeNull();
    });

  it("sin aviso y sin acreditar, no hay reclamación", () => {
    expect(selectVisitorAdvice(report([finding("no_notice_unexempt_cookies_before_choice", "indicated")]))).toBeNull();
  });

  it("un hallazgo legal que no es de seguimiento no activa la reclamación", () => {
    expect(selectVisitorAdvice(report([finding("https_redirect_missing")]))).toBeNull();
  });
});
