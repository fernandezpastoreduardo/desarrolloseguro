import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { selectVerdict } from "./verdict-presenter.js";

// Informe real del laboratorio (2026-12-25, dominio sustituido): cookies antes de elegir, tope 50 y sin `consentNotice`.
const oldReport = (): Record<string, unknown> => JSON.parse(readFileSync(
  resolve(process.cwd(), "e2e/fixtures/real-reports/complete-provisional-violation.json"), "utf8",
)) as Record<string, unknown>;

const LITERAL = "Se observaron tecnologías sujetas a consentimiento antes de una elección, pero el análisis no incluyó la comprobación necesaria sobre la visibilidad del mecanismo de consentimiento. No se aplica el tope de 50.";
const BEFORE_HEADING = "Hallazgo jurídico acreditado: cookies de seguimiento antes de elegir";
const CAP_50 = /La evaluación global está limitada a un máximo de 50/u;

describe("informe antiguo con cookies antes de elegir y sin medición del aviso (dictamen 43 §2)", () => {
  afterEach(cleanup);

  it("el hallazgo sale «No concluyente», con «Metodología anterior» y el literal del abogado", () => {
    const { container } = render(<PublicAuditReportView report={oldReport()} />);
    const block = screen.getByRole("region", { name: "No concluyente" });
    expect(block).toHaveTextContent(LITERAL);
    expect(block).toHaveTextContent("Metodología anterior");
    expect(screen.queryByRole("heading", { name: BEFORE_HEADING })).toBeNull();
    // El hecho tras el rechazo es independiente y sigue acreditado.
    expect(container).toHaveTextContent("almacenamiento de seguimiento sin consentimiento que persiste tras el rechazo");
  });

  it("sin cifra global, sin tope y sin contar el hallazgo como acreditado", () => {
    const { container } = render(<PublicAuditReportView report={oldReport()} />);
    expect(screen.queryByRole("img", { name: /Evaluación global: \d+ de 100/u })).toBeNull();
    expect(screen.getByRole("img", { name: "Evaluación global: sin nota" })).toBeInTheDocument();
    expect(container.querySelector(".ds-verdict")).toHaveTextContent("Metodología anterior");
    expect(container).not.toHaveTextContent(CAP_50);
    expect(container.querySelector(".ds-verdict__caps")).toBeNull();
    expect(container).not.toHaveTextContent("comprobaciones resueltas.");
    const model = selectVerdict(parsePublicAuditPublicReportV2(oldReport()));
    expect(model.counts.legal).toBe(1);
    expect(model.rankingEligible).toBe(false);
    expect(model.dimensions?.legal).toEqual({ status: "not_evaluated" });
    expect(model.keyPoints?.points.map(({ title }) => title)).not.toContain("Guarda cookies de seguimiento antes de preguntar");
  });

  it("con `consentNotice` el informe no cambia: hallazgo acreditado, cifra y tope", () => {
    const report = { ...oldReport(), consentNotice: {
      version: 1, visible: "yes", appearedAfterMs: 1200, observedMs: 6000, visibleWithoutScrolling: true,
      options: ["accept", "reject"], trackingOrder: "tracking_after_notice", loadsAgree: true,
    } };
    const { container } = render(<PublicAuditReportView report={report} />);
    expect(screen.queryByRole("region", { name: "No concluyente" })).toBeNull();
    expect(screen.getByRole("heading", { name: BEFORE_HEADING })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Evaluación global: 50 de 100" })).toBeInTheDocument();
    expect(container).toHaveTextContent(CAP_50);
  });
});
