import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectDimensionGrouping } from "./dimension-grouping-presenter.js";
import { DimensionSummaryBlock } from "./dimension-summary-block.js";

const scored = (score: number) => ({ status: "scored", score });
const unscored = { status: "not_evaluated" };

/** Nota única sintética: solo interesan sus `dimensions`. */
const single = (transparency: object): PublicAuditReport => ({
  ...publicAuditReportV2Fixture("complete"),
  score: { methodology: "public-audit-single-score", dimensions: {
    privacy: scored(90), legal: scored(80), performance: scored(70), security: scored(60), accessibility: unscored, transparency,
  } },
}) as unknown as PublicAuditReport;

describe("selectDimensionGrouping", () => {
  afterEach(cleanup);

  it("separa las partes con peso de las que no lo tienen", () => {
    expect([...selectDimensionGrouping(single(unscored))!.scoring]).toEqual(["privacy", "legal-compliance", "performance", "security"]);
  });

  it("una parte que ya puntúa pasa al primer grupo con su cifra, sin tocar el componente", () => {
    const grouping = selectDimensionGrouping(single(scored(55)))!;
    expect(grouping.scoring.has("transparency")).toBe(true);
    render(<DimensionSummaryBlock dimensions={{ privacy: scored(90), legal: scored(80), performance: scored(70) } as never}
      transparency="measured" grouping={grouping} />);
    const rest = screen.getByRole("list", { name: "Aún no puntúan: no cambian la nota" });
    expect(within(rest).queryByText("Transparencia")).toBeNull();
    const row = screen.getByText("Transparencia").closest("li")!;
    expect(row.textContent).toBe("Transparencia: 55 de 100");
    expect(row.querySelector("svg")).not.toBeNull();
  });

  it("sin notas por parte publicadas no agrupa", () => {
    expect(selectDimensionGrouping(publicAuditReportV2Fixture("complete"))).toBeNull();
  });
});
