import { cleanup, render, screen, within } from "@testing-library/react";
import { PUBLISHED_CONSENT_STAGE_MOTIVES_V2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { afterEach, describe, expect, it } from "vitest";
import {
  CONSENT_STAGE_INDETERMINATE_COMMON,
  CONSENT_STAGE_MOTIVE_COPY,
  CONSENT_STAGE_STATUS_LABELS,
} from "../../copy/consent-stage-copy.js";
import { FORBIDDEN_PUBLISHED_PHRASES } from "../../test-support/published-vocabulary.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { ConsentJourneyBlock } from "./consent-journey-block.js";
import { reportForConsentMotive } from "./consent-journey-stage-fixtures.js";

const FORBIDDEN_STAGE_WORDS = ["sin aviso", "sin banner", "cumple", "infracción", "incumplimiento", "riesgo", "sanción"] as const;
const LIST_NAME = "Cuatro fases del consentimiento";

describe("ConsentJourneyBlock con la etapa de consentimiento (T6-2)", () => {
  afterEach(cleanup);

  it("sin consentStage el bloque queda como antes: sin cabecera, con recorrido y frase llana", () => {
    const { container } = render(<ConsentJourneyBlock report={publicAuditReportV2Fixture()} />);
    expect(container.querySelector(".ds-consent-stage")).toBeNull();
    expect(screen.getByRole("list", { name: LIST_NAME })).toBeInTheDocument();
    expect(screen.getByText(/Probamos la web en cuatro momentos/u)).toBeInTheDocument();
  });

  it("no aplica: la cabecera y el texto A1 sustituyen al recorrido y a la frase de cuatro momentos", () => {
    const { container } = render(<ConsentJourneyBlock report={reportForConsentMotive("no_unexempt_cookies_two_loads")} />);
    const section = screen.getByRole("region", { name: "Qué pasó antes y después de elegir" });
    expect(within(section).getByText("No aplica")).toBeInTheDocument();
    expect(within(section).getByText(CONSENT_STAGE_MOTIVE_COPY.no_unexempt_cookies_two_loads.paragraphs[0]!)).toBeInTheDocument();
    expect(within(section).queryByRole("list", { name: LIST_NAME })).toBeNull();
    expect(container.textContent).not.toContain("Probamos la web en cuatro momentos");
  });

  it("no aplica con observaciones en el informe conserva el plegable de observaciones", () => {
    const report = reportForConsentMotive("no_unexempt_cookies_two_loads");
    expect(report.observations.length).toBeGreaterThan(0);
    const { container } = render(<ConsentJourneyBlock report={report} />);
    expect(container.textContent).toContain("Detalle técnico: observaciones por fase");
  });

  it("no aplica sin observaciones solo deja el plegable del motivo", () => {
    const { container } = render(<ConsentJourneyBlock report={{ ...reportForConsentMotive("no_unexempt_cookies_two_loads"), observations: [] }} />);
    expect(container.querySelectorAll("details")).toHaveLength(1);
    expect(container.textContent).not.toContain("Detalle técnico: observaciones por fase");
  });

  it("evaluada (B2): cabecera con sus dos párrafos encima del recorrido de siempre", () => {
    const { container } = render(<ConsentJourneyBlock report={reportForConsentMotive("unexempt_cookies_normal_flow")} />);
    const stage = container.querySelector<HTMLElement>(".ds-consent-stage");
    expect(stage).not.toBeNull();
    expect(within(stage as HTMLElement).getByText("Evaluada")).toBeInTheDocument();
    expect(stage?.querySelectorAll("p")).toHaveLength(2);
    const list = screen.getByRole("list", { name: LIST_NAME });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(stage?.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("no concluyente (C8): texto común y después la frase específica, sobre el recorrido", () => {
    const { container } = render(<ConsentJourneyBlock report={reportForConsentMotive("loads_discordant")} />);
    const stage = container.querySelector<HTMLElement>(".ds-consent-stage") as HTMLElement;
    expect(within(stage).getByText("No concluyente")).toBeInTheDocument();
    const texts = [...stage.querySelectorAll("p")].map((p) => p.textContent);
    expect(texts).toEqual([CONSENT_STAGE_INDETERMINATE_COMMON, ...CONSENT_STAGE_MOTIVE_COPY.loads_discordant.paragraphs]);
    expect(screen.getByRole("list", { name: LIST_NAME })).toBeInTheDocument();
  });

  it("el código del motivo solo aparece dentro de un TechnicalDetails cerrado de la cabecera", () => {
    const { container } = render(<ConsentJourneyBlock report={reportForConsentMotive("loads_discordant")} />);
    const stage = container.querySelector<HTMLElement>(".ds-consent-stage") as HTMLElement;
    const details = stage.querySelector("details") as HTMLElement;
    expect(details).not.toHaveAttribute("open");
    expect(details.textContent).toContain("loads_discordant");
    const visibleOutside = (container.textContent ?? "").replace(details.textContent ?? "", "");
    expect(visibleOutside).not.toContain("loads_discordant");
    expect(visibleOutside).not.toContain("indeterminate");
  });

  it.each(PUBLISHED_CONSENT_STAGE_MOTIVES_V2)("%s: etiqueta y textos literales, sin anclas ni vocabulario prohibido", (motive) => {
    const copy = CONSENT_STAGE_MOTIVE_COPY[motive];
    const { container } = render(<ConsentJourneyBlock report={reportForConsentMotive(motive)} />);
    const stage = container.querySelector<HTMLElement>(".ds-consent-stage") as HTMLElement;
    expect(stage.querySelector(".ds-report-chip")?.textContent).toBe(copy.label ?? CONSENT_STAGE_STATUS_LABELS[copy.status]);
    for (const paragraph of copy.paragraphs) expect(stage.textContent).toContain(paragraph);
    expect(container.innerHTML).not.toContain('href="#');
    const lowered = (container.textContent ?? "").toLocaleLowerCase("es");
    for (const word of [...FORBIDDEN_STAGE_WORDS, ...FORBIDDEN_PUBLISHED_PHRASES]) expect(lowered).not.toContain(word);
  });
});
