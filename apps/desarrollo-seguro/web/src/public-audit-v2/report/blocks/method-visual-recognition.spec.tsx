import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NO_NOTICE_SPECIFIC_DISCLAIMER } from "../../copy/no-notice-copy.js";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { MethodBlock } from "./method-block.js";
import { selectMethod } from "./method-model.js";

const LUNA_ROW = {
  measurementVersion: "public-audit-luna-vision-measurement-v1",
  profile: "desktop",
  criteriaVersion: "v1",
  method: "ai_assisted_visual_recognition",
  observedAt: "2026-12-10T12:00:00.000Z",
};

const renderMethod = (extra: Record<string, unknown>) => {
  const report = parsePublicAuditReportResponse({ ...publicAuditReportV2Fixture("complete"), ...extra });
  return render(<MethodBlock model={selectMethod(report)} />);
};

describe("método: reconocimiento visual de Luna (LV6)", () => {
  afterEach(cleanup);

  it.each([
    ["present", "consent_mechanism_visible"],
    ["absent", "no_consent_mechanism_visible"],
    ["indeterminate", "insufficient_visual_evidence"],
  ])("con la fila de Luna (%s) pinta la línea de método y el descargo literal, sin motivos internos", (state, reasonCode) => {
    const { container } = renderMethod({ visualRecognitionMeasurements: [{ ...LUNA_ROW, state, reasonCode }] });
    const details = container.querySelector("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(details).toHaveTextContent("Método: reconocimiento visual asistido por IA, criterios v1.");
    for (const paragraph of NO_NOTICE_SPECIFIC_DISCLAIMER) expect(details).toHaveTextContent(paragraph);
    expect(container.textContent).not.toContain(reasonCode);
    expect(container.textContent).not.toMatch(/gpt-6|prompt/iu);
    expect(container.querySelector("a[href^='#']")).toBeNull();
  });

  it("la línea de método usa lenguaje llano sin vocabulario prohibido", () => {
    const { container } = renderMethod({
      visualRecognitionMeasurements: [{ ...LUNA_ROW, state: "absent", reasonCode: "no_consent_mechanism_visible" }],
    });
    const line = [...container.querySelectorAll("p")].find((p) => p.textContent?.startsWith("Método:"));
    expect(findVocabularyViolations(line?.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("sin la fila de Luna no pinta nada de reconocimiento visual", () => {
    const { container } = renderMethod({});
    expect(container.textContent).not.toMatch(/reconocimiento visual/iu);
    expect(container.textContent).not.toContain("Método:");
  });
});
