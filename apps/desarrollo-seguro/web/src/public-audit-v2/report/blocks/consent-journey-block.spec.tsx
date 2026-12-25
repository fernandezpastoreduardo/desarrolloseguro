import { cleanup, render, screen, within } from "@testing-library/react";
import { buildConsentJourneyModel } from "./consent-journey-presenter.js";
import { CONSENT_JOURNEY_COPY } from "../../copy/consent-journey-copy.js";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { ConsentJourneyBlock } from "./consent-journey-block.js";

type Fixture = ReturnType<typeof publicAuditReportV2Fixture>;
type PhaseState = Fixture["consentStates"]["rejected"];

/** La fixture solo trae observaciones en «Antes de elegir»; «Tras rechazar» queda sin ellas, o con una copia si se pide. */
function withRejected(state: PhaseState, withObservation: boolean): Fixture {
  const report = publicAuditReportV2Fixture();
  const observations = withObservation ? [...report.observations, { ...report.observations[0]!, phase: "rejected" as const }] : report.observations;
  return { ...report, consentStates: { ...report.consentStates, rejected: state }, observations };
}

function rejectedItem(report: Fixture): HTMLElement {
  render(<ConsentJourneyBlock report={report} />);
  const list = screen.getByRole("list", { name: "Cuatro fases del consentimiento" });
  const item = list.querySelector<HTMLElement>('[data-phase="rejected"]');
  if (item === null) throw new Error("fase ausente");
  return item;
}

describe("ConsentJourneyBlock", () => {
  it.each([
    ["applicable", "cookie_policy_not_located", [], true],
    ["indeterminate", "unrecognized_undeclared", [], true],
    ["not_applicable", "no_unexempt_cookies_two_loads", [], false],
    ["applicable", "cookie_policy_not_located", [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: "capture_observation_incomplete" }], false],
  ] as const)("INC56: states that no reject control was located (%s, %s)", (status, motive, unobserved, shown) => {
    const base = withRejected("unavailable", false);
    const report = { ...base, consentStage: { status, motive }, coverage: { ...base.coverage, unobserved } } as unknown as Fixture;
    const note = buildConsentJourneyModel(report).find(({ phase }) => phase === "rejected")?.note;

    expect(note === CONSENT_JOURNEY_COPY.rejectControlNotLocated).toBe(shown);
  });

  afterEach(cleanup);

  it("renders four phases in a semantic ordered list under the approved heading", () => {
    render(<ConsentJourneyBlock report={publicAuditReportV2Fixture()} />);
    const section = screen.getByRole("region", { name: "Qué pasó antes y después de elegir" });
    expect(section).toHaveAttribute("id", "consent-journey");
    expect(within(section).getByText(/Probamos la web en cuatro momentos/u)).toBeInTheDocument();
    const list = within(section).getByRole("list", { name: "Cuatro fases del consentimiento" });
    expect(list.tagName).toBe("OL");
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(within(list).getByRole("heading", { name: "1. Antes de elegir" })).toBeInTheDocument();
    expect(section.innerHTML).not.toContain('href="#');
  });

  it("observed phase with observations is Medido without the no-results sentence", () => {
    const item = rejectedItem(withRejected("observed", true));
    expect(within(item).getByText("Medido")).toBeInTheDocument();
    expect(item).not.toHaveTextContent("no hay resultados que podamos publicar");
  });

  it("observed phase without observations is Medido with the approved sentence", () => {
    const item = rejectedItem(withRejected("observed", false));
    expect(within(item).getByText("Medido")).toBeInTheDocument();
    expect(within(item).getByText("Probamos esta fase, pero no hay resultados que podamos publicar.")).toBeInTheDocument();
  });

  it.each(["unavailable", "blocked"] as const)("%s phase is No medido with the approved sentence", (state) => {
    const item = rejectedItem(withRejected(state, false));
    expect(within(item).getByText("No medido")).toBeInTheDocument();
    expect(within(item).getByText("No pudimos probar esta fase esta vez. No cuenta ni a favor ni en contra.")).toBeInTheDocument();
  });

  it("failed phase is No se completó", () => {
    const item = rejectedItem(withRejected("failed", false));
    expect(within(item).getByText("No se completó")).toBeInTheDocument();
    expect(within(item).getByText("Este paso se interrumpió; el motivo se indica.")).toBeInTheDocument();
  });

  it("keeps per-observation detail inside a closed technical disclosure", () => {
    const { container } = render(<ConsentJourneyBlock report={publicAuditReportV2Fixture()} />);
    const details = container.querySelector("details");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    expect(within(details as HTMLElement).getByText(/Detalle técnico: observaciones por fase/u)).toBeInTheDocument();
    expect(within(details as HTMLElement).getAllByText(/Observación con perjuicio · Observada/u).length).toBeGreaterThan(0);
    expect(within(details as HTMLElement).getAllByText("No hay observaciones publicadas para esta fase.").length).toBeGreaterThan(0);
  });

  it("paints the six approved texts literally", () => {
    const report = publicAuditReportV2Fixture();
    const { container } = render(<ConsentJourneyBlock report={{ ...report, observations: [], consentStates: { before_consent: "observed", rejected: "unavailable", accepted: "blocked", withdrawn: "observed" } }} />);
    const text = container.textContent ?? "";
    for (const approved of [
      "Entramos sin tocar nada.",
      "Pulsamos «Rechazar» y miramos qué sigue activo.",
      "Pulsamos «Aceptar».",
      "Retiramos el consentimiento ya dado.",
      "Probamos esta fase, pero no hay resultados que podamos publicar.",
      "No pudimos probar esta fase esta vez. No cuenta ni a favor ni en contra.",
    ]) expect(text).toContain(approved);
  });
});
