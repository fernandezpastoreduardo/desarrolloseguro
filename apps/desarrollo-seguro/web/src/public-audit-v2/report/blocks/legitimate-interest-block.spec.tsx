import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import dictamen from "../../../../../../../agentic-guidelines/desarrollo-seguro/public-audit-v2-legitimate-interest-options.md?raw";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { LEGITIMATE_INTEREST_FIXTURE, publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { REPORT_BLOCKS, renderViewBlocks } from "../report-block-registry.js";
import { LegitimateInterestBlock } from "./legitimate-interest-block.js";
import { selectLegitimateInterestOptions } from "./legitimate-interest-presenter.js";

function approvedInitialFactText(): string {
  const section = dictamen.split("**Hecho inicial (pieza A):**")[1] ?? "";
  const line = section.split("\n").find((row: string) => row.startsWith("> "));
  if (!line) throw new Error("Texto aprobado de la pieza A no encontrado en la especificación.");
  return line.slice(2).trim();
}

describe("LegitimateInterestBlock", () => {
  afterEach(cleanup);

  it("paints the report title and text literally, the measured-fact level and the phase", () => {
    const report = publicAuditReportV2Fixture("legitimate-interest");
    const model = selectLegitimateInterestOptions(report);
    if (model === null) throw new Error("model expected");
    const { container } = render(<LegitimateInterestBlock model={model} />);
    const region = screen.getByRole("region", { name: model.blockTitle });
    expect(region).toHaveAttribute("id", "legitimate-interest");
    expect(within(region).getByRole("heading", { level: 2 }).textContent).toBe(model.blockTitle);
    expect(within(region).getByText("Opciones del aviso")).toBeInTheDocument();
    expect(within(region).getByText("Hecho medido")).toBeInTheDocument();
    expect(within(region).getByText("Estado inicial del aviso de cookies")).toBeInTheDocument();
    expect(within(region).getByText(model.text).textContent).toBe(model.text);
    expect(container.querySelector("details, a")).toBeNull();
  });

  it("matches the approved text of piece A of the lawyer's opinion #6 (literal)", () => {
    expect(LEGITIMATE_INTEREST_FIXTURE.text).toBe(approvedInitialFactText());
    expect(LEGITIMATE_INTEREST_FIXTURE.blockTitle).toBe("Opciones de interés legítimo activas tras rechazar el consentimiento");
  });

  it("adds no plain explanation, qualification, amount or precept and keeps the vocabulary clean", () => {
    const model = selectLegitimateInterestOptions(publicAuditReportV2Fixture("legitimate-interest"));
    if (model === null) throw new Error("model expected");
    const { container } = render(<LegitimateInterestBlock model={model} />);
    const text = container.textContent ?? "";
    expect(container.querySelector(".ds-plain-explainer, [data-plain-explainer]")).toBeNull();
    expect(findVocabularyViolations(text, { expectLegalConsequences: false })).toEqual([]);
    expect(text).not.toMatch(/€|artículo|LSSI|RGPD|incumpl|infracci/iu);
  });

  it("does not paint without the field and sits in the cookies view after consent and browser state", () => {
    expect(selectLegitimateInterestOptions(publicAuditReportV2Fixture("complete"))).toBeNull();
    const without = render(<>{renderViewBlocks(publicAuditReportV2Fixture("browser-state"), "cookies")}</>);
    expect(without.container.querySelector("#legitimate-interest")).toBeNull();
    without.unmount();

    const report = { ...publicAuditReportV2Fixture("browser-state"), legitimateInterestOptions: LEGITIMATE_INTEREST_FIXTURE };
    const { container } = render(<>{renderViewBlocks(report, "cookies")}</>);
    const ids = [...container.querySelectorAll("section[id]")].map((node) => node.id);
    const at = ids.indexOf("legitimate-interest");
    expect(at).toBeGreaterThan(-1);
    for (const earlier of ["consent", "browser-state", "browser-state-rejected", "data"]) {
      const index = ids.findIndex((id) => id.startsWith(earlier));
      if (index >= 0) expect(index).toBeLessThan(at);
    }
    expect(REPORT_BLOCKS.find((block) => block.id === "legitimate-interest")?.order).toBe(80);
  });
});
