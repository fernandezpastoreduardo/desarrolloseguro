import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { SCORE_V3_COPY } from "../../copy/score-v3-copy.js";
import { selectScoreBasis } from "./score-basis-presenter.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";
import { reportWithScoreV4 } from "./verdict-score-v4-fixtures.js";

/** Bloque V4 provisional coherente con sus pesos (igual que en verdict-score-v4.spec.ts). */
const PROVISIONAL_V4 = {
  score: 77, provisional: true, resolvedChecks: 3, totalChecks: 4, coverage: 65,
  dimensions: {
    privacy: { status: "scored", score: 80 }, legal: { status: "not_evaluated" },
    performance: { status: "scored", score: 60 }, security: { status: "scored", score: 80 },
  },
} as const;

/** LOTE5: con el bloque V4 (DIC40D) el informe no puede mostrar dos notas ni dos avisos de provisional. */
describe("una sola nota y un solo aviso de provisional", () => {
  afterEach(cleanup);

  it("con scoreV3 y scoreV4 provisionales a la vez se pinta solo la nota V4 y un aviso", () => {
    const report = parsePublicAuditPublicReportV2({
      ...reportWithScoreV4(PROVISIONAL_V4, "incomplete"),
      scoreV3: reportWithScoreV3({ score: 81, provisional: true }).scoreV3,
    });
    const { container } = render(<PublicAuditReportView report={report} />);

    expect(screen.getAllByRole("heading", { name: /^Evaluación global:/u })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Evaluación global: 77 de 100" })).toBeInTheDocument();
    expect(screen.queryByText(/81 de 100/u)).not.toBeInTheDocument();
    expect(container.querySelectorAll(".ds-verdict__score-chips .ds-report-chip")).toHaveLength(1);
    expect(screen.getAllByText(SCORE_V3_COPY.provisionalShort)).toHaveLength(1);
    expect(screen.getAllByText(SCORE_V3_COPY.provisionalSummary)).toHaveLength(1);
  });

  it("con scoreV4 sin scoreV3 no se explica además la nota antigua", () => {
    expect(selectScoreBasis(reportWithScoreV4({ score: 78 }))).toBeNull();
  });
});
