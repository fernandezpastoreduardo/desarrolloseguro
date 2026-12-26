import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { SCORE_V3_COPY, scoreCapSentence } from "../../copy/score-v3-copy.js";
import { selectVerdict } from "./verdict-presenter.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

describe("Nota V3 en el veredicto (dictamen 16)", () => {
  afterEach(cleanup);

  it("V3 completa sin tope: nota V3 bajo «Evaluación global», sin etiquetas ni límites", () => {
    const report = reportWithScoreV3({ score: 81 });
    expect(report.score.value).not.toBe(81);
    const { container } = render(<PublicAuditReportView report={report} />);
    expect(screen.getByRole("heading", { level: 2, name: "Evaluación global: 81 de 100" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Evaluación global: 81 de 100" })).toBeInTheDocument();
    const text = container.textContent ?? "";
    for (const forbidden of [SCORE_V3_COPY.provisionalLabel, SCORE_V3_COPY.previousMethodologyLabel, SCORE_V3_COPY.previousMethodologyText, SCORE_V3_COPY.capSentence39, SCORE_V3_COPY.capSentence50, "Verificación pendiente"]) {
      expect(text).not.toContain(forbidden);
    }
    expect(screen.queryByRole("group", { name: "Límites de nota por severidad acreditada" })).not.toBeInTheDocument();
  });

  it("V3 provisional con tope 39: chip, texto breve, plegable cerrado con los dos párrafos D6 y literal D3", () => {
    const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 39, appliedCap: 39, provisional: true })} />);
    expect(screen.getByRole("heading", { level: 2, name: "Evaluación global: 39 de 100" })).toBeInTheDocument();
    expect(container.querySelector(".ds-verdict__score-chips .ds-report-chip")?.textContent).toBe("Provisional");
    expect(screen.getByText(SCORE_V3_COPY.provisionalShort)).toBeInTheDocument();
    const details = screen.getByText(SCORE_V3_COPY.provisionalSummary).closest("details");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    expect(within(details as HTMLElement).getByText(SCORE_V3_COPY.provisionalExtended)).toBeInTheDocument();
    expect(within(details as HTMLElement).getByText(SCORE_V3_COPY.provisionalWithCap)).toBeInTheDocument();
    const caps = screen.getByRole("group", { name: "Límites de nota por severidad acreditada" });
    expect(within(caps).getByText(scoreCapSentence(39))).toBeInTheDocument();
    expect(container.querySelector(".ds-verdict__caps li")).toBeNull();
  });

  it("V3 provisional sin tope: sin segundo párrafo D6 ni límites", () => {
    render(<PublicAuditReportView report={reportWithScoreV3({ score: 70, provisional: true })} />);
    const details = screen.getByText(SCORE_V3_COPY.provisionalSummary).closest("details") as HTMLElement;
    expect(within(details).getByText(SCORE_V3_COPY.provisionalExtended)).toBeInTheDocument();
    expect(within(details).queryByText(SCORE_V3_COPY.provisionalWithCap)).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Límites de nota por severidad acreditada" })).not.toBeInTheDocument();
  });

  it("V3 con tope 50 completa: literal D3 de 50 y sin «Provisional»", () => {
    render(<PublicAuditReportView report={reportWithScoreV3({ score: 50, appliedCap: 50 })} />);
    // El hallazgo del tope es una instalación previa: no se nombra un rechazo que no consta.
    expect(screen.getByText(SCORE_V3_COPY.capSentence50Generic)).toBeInTheDocument();
    expect(screen.queryByText(SCORE_V3_COPY.provisionalLabel)).not.toBeInTheDocument();
  });

  it("V3 sin nota por observación esencial incompleta: «Sin nota» y causa ya aprobada", () => {
    const report = reportWithScoreV3({ score: null, unavailableReason: "essential_observation_incomplete" }, "incomplete");
    const { container } = render(<PublicAuditReportView report={report} />);
    expect(container.querySelector(".ds-verdict__score-chips .ds-report-chip")?.textContent).toBe("Sin nota");
    expect(screen.getByRole("heading", { level: 2, name: "Nota no disponible con la evidencia actual" })).toBeInTheDocument();
    expect(screen.getAllByText(/Faltan observaciones esenciales/u).length).toBeGreaterThan(0);
    expect(screen.queryByText(SCORE_V3_COPY.noScoreFallback)).not.toBeInTheDocument();
  });

  it("V3 sin nota por `no_evaluable_dimensions`: respaldo D5 literal", () => {
    render(<PublicAuditReportView report={reportWithScoreV3({ score: null, unavailableReason: "no_evaluable_dimensions" })} />);
    expect(document.querySelector(".ds-verdict__score-chips")?.textContent).toBe("Sin nota");
    expect(screen.getAllByText(SCORE_V3_COPY.noScoreFallback).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\d+ de 100/u)).not.toBeInTheDocument();
  });

  it("V2 antiguo sin tope: «Metodología anterior» junto a la nota V2 y texto D4", () => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportV2Fixture("complete")} />);
    expect(container.querySelector(".ds-verdict__score-chips .ds-report-chip")?.textContent).toBe("Metodología anterior");
    expect(container.querySelector(".ds-verdict__score-chips .ds-report-chip--na .ds-report-chip__icon")).not.toBeNull();
    expect(screen.getByText(SCORE_V3_COPY.previousMethodologyText)).toBeInTheDocument();
    expect(screen.queryByText(SCORE_V3_COPY.provisionalLabel)).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Límites de nota por severidad acreditada" })).not.toBeInTheDocument();
  });

  it.each([["grave-cap", 50], ["critical-cap", 39]] as const)("V2 antiguo con tope «%s»: literal D3 de %i y no la frase anterior", (mode, cap) => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportV2Fixture(mode)} />);
    const caps = screen.getByRole("group", { name: "Límites de nota por severidad acreditada" });
    const sentence = cap === 50 ? SCORE_V3_COPY.capSentence50Generic : scoreCapSentence(cap);
    expect(within(caps).getByText(sentence)).toBeInTheDocument();
    expect(caps.querySelectorAll("li").length).toBeGreaterThan(0);
    expect(container.textContent ?? "").not.toContain("Hay un incumplimiento legal acreditado, y eso limita");
    expect(screen.getByText(SCORE_V3_COPY.previousMethodologyText)).toBeInTheDocument();
  });

  it("informe V1 con nota: también «Metodología anterior»", () => {
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(screen.getByText(SCORE_V3_COPY.previousMethodologyText)).toBeInTheDocument();
  });

  it("no muestra porcentaje de cobertura ni completitud ni anclas del veredicto, y sin «incumplimiento legal acreditado» junto a la nota", () => {
    const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 39, appliedCap: 39, provisional: true })} />);
    const text = container.querySelector(".ds-verdict__text")?.textContent ?? "";
    expect(text).not.toMatch(/85\s*%|completitud/iu);
    expect(text).not.toMatch(/incumplimiento legal acreditado/iu);
    expect(container.querySelector(".ds-verdict a")).toBeNull();
  });

  it("presentador: modelo según scoreV3 y V2", () => {
    const v3 = selectVerdict(reportWithScoreV3({ score: 39, appliedCap: 39, provisional: true }));
    expect(v3.score).toEqual({ kind: "scored", value: 39, methodology: "current", provisional: true });
    expect(v3.capValue).toBe(39);
    expect(v3.caps).toEqual([]);
    const old = selectVerdict(publicAuditReportV2Fixture("grave-cap"));
    expect(old.score).toMatchObject({ kind: "scored", methodology: "previous", provisional: false });
    expect(old.capValue).toBe(50);
    expect(old.caps.length).toBeGreaterThan(0);
    expect(selectVerdict(publicAuditReportV2Fixture("complete")).capValue).toBeNull();
  });
});

describe("distintivo de estado con nota provisional (informe real talentoypersonas)", () => {
  afterEach(cleanup);

  it("un informe completo con nota provisional no dice solo «Completo»", () => {
    render(<PublicAuditReportView report={reportWithScoreV3({ score: 50, provisional: true })} />);
    expect(screen.getByText("Observación completa; nota provisional")).toBeInTheDocument();
    expect(screen.queryByText("Completo")).not.toBeInTheDocument();
  });

  it("un informe completo con nota definitiva sigue diciendo «Completo»", () => {
    render(<PublicAuditReportView report={reportWithScoreV3({ score: 90 })} />);
    expect(screen.getByText("Completo")).toBeInTheDocument();
  });
});
