/**
 * Contradicciones vistas en el informe real de LAB-04 (V2 con `scoreV3`): la explicación de la nota, el recorrido del
 * consentimiento y la seguridad de la conexión deben corresponder a lo que el propio informe publica.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { ConsentJourneyBlock } from "./blocks/consent-journey-block.js";
import { buildConnectionSecurityModel } from "./blocks/connection-security-presenter.js";
import { reportWithScoreV3 } from "./blocks/verdict-score-v3-fixtures.js";

type Report = ReturnType<typeof publicAuditReportV2Fixture>;
type Measurements = Report["deterministicMeasurements"];
type Observation = Measurements["observations"][number];

afterEach(cleanup);

describe("«Cómo se formó la nota» corresponde a la cifra mostrada", () => {
  it.each([100, null])("con scoreV3 (score %s) no explica la nota con las penalizaciones de la rúbrica V2", (score) => {
    const { container } = render(<PublicAuditReportFindingsSection report={reportWithScoreV3({ score })} />);
    expect(screen.queryByText("Cómo se formó la nota")).toBeNull();
    expect(container).not.toHaveTextContent(/Penalización por consecuencia/u);
  });
});

describe("recorrido del consentimiento con evidencia de navegador publicada", () => {
  it("la fase observada con una clave guardada no dice que no hay resultados y la lista", () => {
    const base = publicAuditReportV2Fixture();
    const stored = {
      evidenceRef: "123e4567-e89b-42d3-a456-426614174299",
      type: "web_storage",
      phase: "rejected",
      observedAt: base.completedAt,
      hostname: "example.org",
      storageKind: "local_storage",
      keyName: "clave no reconocida #1",
      recognition: null,
    } as const;
    render(<ConsentJourneyBlock report={{ ...base, observations: [], evidence: [...base.evidence, stored] }} />);
    const list = screen.getByRole("list", { name: "Cuatro fases del consentimiento" });
    const rejected = list.querySelector<HTMLElement>('[data-phase="rejected"]')!;
    expect(rejected).not.toHaveTextContent("no hay resultados que podamos publicar");
    expect(within(rejected).getByText("Lo comprobamos y el resultado es el que ves.")).toBeInTheDocument();
    expect(screen.getByText("Almacenamiento local · clave no reconocida #1 · example.org")).toBeInTheDocument();
  });
});

describe("seguridad de la conexión medida en la carga inicial", () => {
  const template = publicAuditReportV2Fixture().deterministicMeasurements.observations[0]!;
  const notCaptured = (phase: Observation["phase"]): Observation => ({
    ...template,
    phase,
    status: "unknown",
    outcome: "inconclusive",
    causeCode: "capture_observation_incomplete",
    evidenceRefs: [],
  });
  const stateOf = (observations: Observation[]) => buildConnectionSecurityModel({
    ...publicAuditReportV2Fixture().deterministicMeasurements,
    observations,
  }).checks[0]!.state;

  it("las fases que el navegador no captura no convierten la comprobación en «Incompleto»", () => {
    expect(stateOf([template, notCaptured("rejected"), notCaptured("accepted"), notCaptured("withdrawn")])).toBe("measured");
  });

  it("un fallo real en otra fase sigue dejando la comprobación incompleta", () => {
    expect(stateOf([template, { ...notCaptured("rejected"), causeCode: "tls_validation_failed" }])).toBe("incomplete");
    expect(stateOf([template, { ...notCaptured("rejected"), status: "failed" }])).toBe("incomplete");
  });

  it("sin medición en la carga inicial no se presenta como medida", () => {
    expect(stateOf([notCaptured("before_consent"), notCaptured("rejected")])).toBe("not-evaluable");
  });
});
