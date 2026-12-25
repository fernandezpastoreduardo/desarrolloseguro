import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { selectVerdict } from "./verdict-presenter.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

/** Literal aprobado en el dictamen 39, apartado 7 (agentic-guidelines/desarrollo-seguro, lote 2). Sin recalcular. */
const RUBRIC_NOTICE =
  "Rúbrica anterior. Este informe se calculó con una versión de la metodología que no incorporaba la dimensión Seguridad. La nota no debe interpretarse como una evaluación completa de los controles de Seguridad ni compararse directamente con informes calculados con la metodología actual.";

vi.mock("./current-rubric.js", () => ({ CURRENT_PUBLIC_AUDIT_RUBRIC_VERSION: "public-audit-rubric-v3" }));

describe("Aviso de rúbrica sin Seguridad en el veredicto (dictamen 39, p. 7)", () => {
  afterEach(cleanup);

  it("V3 sin dimensión Seguridad muestra el aviso literal y no cambia la nota publicada", () => {
    const report = reportWithScoreV3({ score: 81 });
    expect(selectVerdict(report).rubricNotice).toBe(RUBRIC_NOTICE);
    render(<PublicAuditReportView report={report} />);
    expect(screen.getByRole("heading", { level: 2, name: "Evaluación global: 81 de 100" })).toBeInTheDocument();
    expect(screen.getByText(RUBRIC_NOTICE)).toBeInTheDocument();
  });

  it("V3 sin nota numérica también muestra el aviso", () => {
    const report = reportWithScoreV3({ score: null });
    expect(selectVerdict(report).rubricNotice).toBe(RUBRIC_NOTICE);
    render(<PublicAuditReportView report={report} />);
    expect(screen.getByText(RUBRIC_NOTICE)).toBeInTheDocument();
  });

  it("V2 sin scoreV3 no muestra el aviso", () => {
    const report = publicAuditReportV2Fixture("complete");
    expect(selectVerdict(report).rubricNotice).toBeNull();
    render(<PublicAuditReportView report={report} />);
    expect(screen.queryByText(RUBRIC_NOTICE)).not.toBeInTheDocument();
  });

  it("V3 escrito con la rúbrica vigente no muestra el aviso", () => {
    const base = reportWithScoreV3({ score: 81 });
    const report = {
      ...base,
      rubricVersion: "public-audit-rubric-v3",
      scoreV3: {
        ...base.scoreV3!,
        dimensions: {
          privacy: { status: "scored", score: 80 },
          legal: { status: "not_applicable" },
          performance: { status: "not_evaluated" },
          security: { status: "scored", score: 70 },
        },
      },
    } as unknown as typeof base;
    expect(selectVerdict(report).rubricNotice).toBeNull();
    render(<PublicAuditReportView report={report} />);
    expect(screen.queryByText(RUBRIC_NOTICE)).not.toBeInTheDocument();
  });

  it("informe con rúbrica V3 (nota con Seguridad, tres dimensiones publicadas) no muestra el aviso", () => {
    const base = reportWithScoreV3({ score: 81 });
    const report = {
      ...base,
      rubricVersion: "public-audit-rubric-v3",
      scoreV3: { ...base.scoreV3!, totalChecks: 4, dimensions: { privacy: { status: "scored", score: 80 }, legal: { status: "scored", score: 90 }, performance: { status: "scored", score: 70 } } },
    } as unknown as typeof base;
    expect(selectVerdict(report).rubricNotice).toBeNull();
  });
});
