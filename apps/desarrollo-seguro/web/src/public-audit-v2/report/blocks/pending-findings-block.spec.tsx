import { PENDING_FINDINGS_COPY } from "../../copy/legal-findings-copy.js";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { PendingFindingsBlock } from "./pending-findings-block.js";
import { selectPendingFindings } from "./pending-findings-presenter.js";

function reportWithHint() {
  const report = publicAuditReportV2Fixture();
  report.modelAdvisories = [{
    advisoryRef: "123e4567-e89b-42d3-a456-426614174206",
    category: "tracking_after_rejection",
    summaryCode: "external_request_after_rejection",
    evidenceRefs: ["123e4567-e89b-42d3-a456-426614174202"],
    sourceRefs: ["auditor-measurement"],
  }];
  return report;
}

describe("selectPendingFindings", () => {
  it("no devuelve modelo sin candidatos ni pistas", () => {
    expect(selectPendingFindings(publicAuditReportV2Fixture("complete"))).toBeNull();
  });

  it("incluye las pistas de Luna con su copy aprobado y sus fuentes por título", () => {
    const model = selectPendingFindings(reportWithHint());
    expect(model?.hints).toEqual([expect.objectContaining({
      title: "Solicitud de red tras el rechazo",
      description: "Luna señaló actividad de red que conviene revisar. Esta pista no acredita seguimiento ni una infracción y no afecta a la nota.",
      sourceTitles: ["Registro de observación de red"],
    })]);
  });
});

describe("PendingFindingsBlock", () => {
  afterEach(cleanup);

  it("pinta la pista como «Pista de revisión», sin rojo ni enlaces, con el texto exacto", () => {
    const model = selectPendingFindings(reportWithHint())!;
    const { container } = render(<PendingFindingsBlock model={model} />);
    const region = screen.getByRole("region", { name: "Pendiente de confirmar y pistas de revisión" });
    expect(within(region).getByText("Pista de revisión")).toBeInTheDocument();
    expect(within(region).getByText(/Qué significa\./u)).toBeInTheDocument();
    expect(container.querySelector(".ds-report-chip--fail")).toBeNull();
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.textContent).not.toContain("€");
  });
});

describe("Texto de los pendientes (dictamen 40, B2)", () => {
  it("usa las dos frases aprobadas y nunca «no cuentan como infracción»", () => {
    expect(PENDING_FINDINGS_COPY.meaning).toBe(
      "No se ha observado un incumplimiento en las comprobaciones realizadas. Este resultado queda pendiente y no se publica como hallazgo jurídico acreditado.",
    );
  });
});
