import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { legalCapReportWithScoreV3 } from "./verdict-legal-cap-fixtures.js";

/**
 * Condición mínima mientras no exista la nota única: con `scoreV3` presente, la página enseña UNA sola cifra global (la de
 * `scoreV3`) y no la de `score.value` (cálculo V2 anterior), que puede discrepar.
 */
describe("una sola cifra global en pantalla", () => {
  afterEach(cleanup);

  it("muestra la cifra de scoreV3 y ninguna otra nota global", () => {
    const report = legalCapReportWithScoreV3();
    const v3 = report.scoreV3!.score as number;
    const v2 = (report.score as { value: number | null }).value;
    const { container } = render(<PublicAuditReportView report={report} />);
    const text = container.textContent ?? "";
    const globals = text.match(/Evaluación global: \d+ de 100/gu) ?? [];
    expect(new Set(globals)).toEqual(new Set([`Evaluación global: ${v3} de 100`]));
    if (v2 !== null && v2 !== v3) expect(text).not.toContain(`Evaluación global: ${v2} de 100`);
    // Cada ScoreRing global (rol img) lleva la misma cifra.
    const rings = [...container.querySelectorAll('[role="img"]')].map((node) => node.getAttribute("aria-label") ?? "")
      .filter((label) => label.startsWith("Evaluación global"));
    expect(new Set(rings).size).toBeLessThanOrEqual(1);
  });
});
