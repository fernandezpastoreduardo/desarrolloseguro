import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { SCORE_V3_COPY, scoreCoverageSentence } from "../../copy/score-v3-copy.js";
import { selectVerdict } from "./verdict-presenter.js";
import { legalCapReportWithScoreV3 } from "./verdict-legal-cap-fixtures.js";
import { technicalCapReportWithScoreV3 } from "./verdict-technical-cap-fixtures.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

function mockMotionPreference(reduce: boolean): void {
  vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: reduce }));
}

describe("Cobertura D1 en el veredicto (T6-1c)", () => {
  afterEach(cleanup);

  it("provisional: «Provisional» seguido de «N de M comprobaciones resueltas.» y antes del texto breve", () => {
    const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 70, provisional: true })} />);
    const row = container.querySelector(".ds-verdict__score-chips") as HTMLElement;
    expect(row.textContent).toBe("Provisional17 de 20 comprobaciones resueltas.");
    expect(row.querySelector(".ds-verdict__coverage")?.textContent).toBe("17 de 20 comprobaciones resueltas.");
    const text = container.querySelector(".ds-verdict__text")?.textContent ?? "";
    expect(text.indexOf("17 de 20 comprobaciones resueltas.")).toBeLessThan(text.indexOf(SCORE_V3_COPY.provisionalShort));
  });

  it("no provisional con scoreV3: solo la cobertura, sin etiqueta", () => {
    const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 81 })} />);
    expect(container.querySelector(".ds-verdict__score-chips")?.textContent).toBe("20 de 20 comprobaciones resueltas.");
    expect(container.querySelector(".ds-verdict__score-chips .ds-report-chip")).toBeNull();
  });

  it("«Sin nota» no muestra cobertura; nunca aparece un porcentaje", () => {
    const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: null, unavailableReason: "no_evaluable_dimensions" })} />);
    expect(container.querySelector(".ds-verdict__score-chips")?.textContent).toBe("Sin nota");
    expect(container.querySelector(".ds-verdict__coverage")).toBeNull();
    expect(selectVerdict(reportWithScoreV3({ score: null })).coverage).toBeNull();
  });

  it("informe sin scoreV3 no muestra cobertura", () => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportV2Fixture("complete")} />);
    expect(container.querySelector(".ds-verdict__coverage")).toBeNull();
    expect(container.querySelector(".ds-verdict__text")?.textContent ?? "").not.toMatch(/comprobaciones resueltas|\d\s*%/u);
  });

  it("el presentador entrega las cifras tal cual y la frase sale del literal D1", () => {
    expect(selectVerdict(reportWithScoreV3({ score: 70, provisional: true })).coverage).toEqual({ resolved: 17, total: 20 });
    expect(scoreCoverageSentence(14, 20)).toBe("14 de 20 comprobaciones resueltas.");
  });
});

describe("Frase del tope según el origen del hallazgo (dictamen 40, B3)", () => {
  afterEach(cleanup);

  it.each([
    ["jurídico 39", () => legalCapReportWithScoreV3(), "legal", "La evaluación global está limitada a un máximo de 39 sobre 100 por un hallazgo jurídico acreditado relacionado con la obtención del consentimiento previo, conforme a los criterios de evaluación de DesarrolloSeguro."],
    ["jurídico 50", () => legalCapReportWithScoreV3({ score: 50, appliedCap: 50 }), "legal", "La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado relacionado con la obtención del consentimiento previo para la instalación de tecnologías sujetas a consentimiento."],
    ["técnico 50", () => technicalCapReportWithScoreV3(), "technical", "La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro."],
  ] as const)("tope %s", (_name, report, origin, sentence) => {
    expect(selectVerdict(report()).capOrigin).toBe(origin);
    const { container } = render(<PublicAuditReportView report={report()} />);
    expect(container.querySelector(".ds-verdict__cap-sentence")?.textContent).toBe(sentence);
  });

  it("sin referencia al hallazgo no atribuye origen", () => {
    expect(selectVerdict(reportWithScoreV3({ score: 39, appliedCap: 39 })).capOrigin).toBeNull();
    expect(selectVerdict(publicAuditReportV2Fixture("critical-cap")).capOrigin).toBeNull();
  });
});

describe("Control del hallazgo del tope D3 (T6-1c)", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("se pinta bajo el literal del tope, como botón sin href ni anclas", () => {
    const { container } = render(<PublicAuditReportView report={legalCapReportWithScoreV3()} />);
    const caps = screen.getByRole("group", { name: "Límites de nota por severidad acreditada" });
    const button = within(caps).getByRole("button", { name: SCORE_V3_COPY.capFindingLink });
    expect(button.tagName).toBe("BUTTON");
    expect(button).not.toHaveAttribute("href");
    expect(caps.querySelector(".ds-verdict__cap-sentence")?.nextElementSibling).toContainElement(button);
    expect(container.querySelector("a[href^='#']")).toBeNull();
    expect(selectVerdict(legalCapReportWithScoreV3()).capFindingTarget).toEqual({ kind: "legal", cardId: expect.stringMatching(/^legal-finding-/u) });
  });

  it("al pulsarlo lleva el foco al título de la tarjeta, desplaza con animación y no cambia la URL", () => {
    mockMotionPreference(false);
    render(<PublicAuditReportView report={legalCapReportWithScoreV3()} />);
    const title = document.querySelector("h3[id^='legal-finding-']") as HTMLElement;
    title.scrollIntoView = vi.fn();
    const before = window.location.href;
    const historyLength = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: SCORE_V3_COPY.capFindingLink }));
    expect(document.activeElement).toBe(title);
    expect(title).toHaveAttribute("tabindex", "-1");
    expect(title.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    expect(window.location.href).toBe(before);
    expect(window.history.length).toBe(historyLength);
  });

  it("con prefers-reduced-motion usa desplazamiento sin animación", () => {
    mockMotionPreference(true);
    render(<PublicAuditReportView report={legalCapReportWithScoreV3()} />);
    const title = document.querySelector("h3[id^='legal-finding-']") as HTMLElement;
    title.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByRole("button", { name: SCORE_V3_COPY.capFindingLink }));
    expect(title.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
  });

  it("no se pinta sin tope ni sin referencia ni si el hallazgo no tiene tarjeta legal", () => {
    // Sin tope.
    expect(selectVerdict(reportWithScoreV3({ score: 81 })).capFindingTarget).toBeNull();
    // Tope sobre un hallazgo pendiente (candidato) o ausente: no es un hecho acreditado, no hay tarjeta a la que ir.
    // El parser real ya rechaza esas referencias; el presentador, además, no las acepta como destino por sí mismo.
    const base = reportWithScoreV3({ score: 39, appliedCap: 39, provisional: true });
    const pending = { ...base, findings: base.findings.map((finding) => ({ ...finding, status: "candidate" as const })) };
    expect(selectVerdict(pending as typeof base).capFindingTarget).toBeNull();
    expect(selectVerdict({ ...base, findings: [] } as typeof base).capFindingTarget).toBeNull();
  });

  it("informe V2 sin scoreV3 con tope no pinta el control", () => {
    expect(selectVerdict(publicAuditReportV2Fixture("critical-cap")).capFindingTarget).toBeNull();
  });
});

describe("Control del hallazgo del tope hacia un hecho técnico (T6-1d)", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("el presentador elige destino técnico con el id de la tarjeta técnica", () => {
    const report = technicalCapReportWithScoreV3();
    const ref = report.scoreV3?.appliedCapFindingRef;
    expect(selectVerdict(report).capFindingTarget).toEqual({ kind: "technical", cardId: `technical-finding-${ref}` });
  });

  it("se pinta, el plegable técnico está cerrado y al pulsar se abre y el foco va al título", () => {
    mockMotionPreference(false);
    const { container } = render(<PublicAuditReportView report={technicalCapReportWithScoreV3()} />);
    const title = document.querySelector("h3[id^='technical-finding-']") as HTMLElement;
    const details = title.closest("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    title.scrollIntoView = vi.fn();
    const before = window.location.href;
    const historyLength = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: SCORE_V3_COPY.capFindingLink }));
    expect(details.open).toBe(true);
    expect(document.activeElement).toBe(title);
    expect(title.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    expect(window.location.href).toBe(before);
    expect(window.history.length).toBe(historyLength);
    expect(container.querySelector("a[href^='#']")).toBeNull();
  });

  it("con prefers-reduced-motion usa desplazamiento sin animación", () => {
    mockMotionPreference(true);
    render(<PublicAuditReportView report={technicalCapReportWithScoreV3()} />);
    const title = document.querySelector("h3[id^='technical-finding-']") as HTMLElement;
    title.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByRole("button", { name: SCORE_V3_COPY.capFindingLink }));
    expect(title.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
  });
});
