import { describe, expect, it } from "vitest";
import type { PublicAuditReport } from "../report-block.js";
import { selectScoreBasis } from "./score-basis-presenter.js";

const NOTE_V2 =
  "Los hechos repetidos dentro de un mismo grupo reciben una sola penalización por su consecuencia más grave. La distribución solo cuenta organizaciones receptoras acreditadas.";

function reportWith(rubricVersion: string): PublicAuditReport {
  return { rubricVersion, rubric: { score: 80, groups: [] } } as unknown as PublicAuditReport;
}

describe("texto base de la nota según la rúbrica (SEC4W, REV2 F1)", () => {
  it("un informe V2 conserva su texto", () => {
    expect(selectScoreBasis(reportWith("public-audit-rubric-v2"))?.note).toBe(NOTE_V2);
  });

  it("un informe V3 describe que los grupos con las mismas filas de evidencia penalizan una sola vez", () => {
    const note = selectScoreBasis(reportWith("public-audit-rubric-v3"))?.note;
    expect(note).not.toBe(NOTE_V2);
    expect(note).toContain("Los grupos que comparten las mismas filas de evidencia penalizan una sola vez");
    expect(note).toContain("La distribución solo cuenta organizaciones receptoras acreditadas.");
  });
});
