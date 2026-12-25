import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PERFORMANCE_PARTIAL_COPY } from "../../copy/performance-copy.js";
import { getEvidenceSubjectLabel } from "../public-audit-report-copy.js";
import { PERFORMANCE_CASES } from "./performance-fixtures.js";
import { reportWithPerformance } from "./performance-report-fixture.js";
import { PerformanceBlock } from "./performance-block.js";
import { selectPerformance } from "./performance-presenter.js";

describe("bloque de rendimiento con un perfil parcial", () => {
  afterEach(cleanup);

  function renderPartial() {
    const model = selectPerformance(reportWithPerformance(PERFORMANCE_CASES.partial()));
    if (model === null) throw new Error("model_expected");
    return render(<PerformanceBlock model={model} />);
  }

  it("marca Incompleto, explica el corte y pone «al menos» solo en las cotas", () => {
    const { container } = renderPartial();
    const mobile = screen.getByRole("article", { name: "Móvil de prueba" });
    expect(within(mobile).getByText("Incompleto")).toBeInTheDocument();
    expect(mobile).toHaveTextContent(PERFORMANCE_PARTIAL_COPY.cause);
    expect(mobile).not.toHaveTextContent("No pudimos comprobarlo esta vez");
    const tile = (label: string) => within(mobile).getByText(label).closest(".ds-metric-tile") as HTMLElement;
    expect(tile("Contenido principal (LCP)")).toHaveTextContent("al menos39,2s");
    expect(tile("Saltos de diseño (CLS)")).toHaveTextContent("al menos0,03");
    expect(tile("Bloqueo (TBT)")).toHaveTextContent("al menos676ms");
    expect(tile("Primer contenido (FCP)")).not.toHaveTextContent("al menos");
    expect(tile("Tiempo hasta recibir el primer byte (TTFB)")).not.toHaveTextContent("al menos");
    expect(tile("Peso transferido")).toHaveTextContent("Sin dato");
    expect(container.querySelector(".ds-performance__comparison")).toBeNull();
  });

  it("en el detalle técnico las cotas van marcadas y no hay nombres del contrato", () => {
    const { container } = renderPartial();
    const details = container.querySelector("details") as HTMLElement;
    expect(within(details).getByText("al menos 39200")).toBeInTheDocument();
    expect(within(details).getByText("2140")).toBeInTheDocument();
    expect(details).not.toHaveTextContent("measured_partial");
  });

  it("la evidencia publicada dice que la medición es parcial", () => {
    expect(getEvidenceSubjectLabel({
      evidenceRef: "c0000000-0000-4000-8000-000000000020", type: "performance_measurement",
      profile: "mobile", status: "measured_partial",
    } as unknown as Parameters<typeof getEvidenceSubjectLabel>[0])).toBe("Móvil: medición parcial: se agotó el tiempo");
  });
});
