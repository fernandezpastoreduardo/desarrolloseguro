import { describe, expect, it } from "vitest";
import { parseOptionalPublishedConsentStageV2 } from "./public-audit-published-consent-stage-v2.js";

const stage = { status: "indeterminate", motive: "unrecognized_undeclared" } as const;

describe("notas de la etapa de consentimiento (CLAVES)", () => {
  it("acepta códigos cerrados sin repetir", () => {
    const notes = ["preference_duration_unlimited", "preference_no_visible_match"];
    expect(parseOptionalPublishedConsentStageV2({ consentStage: { ...stage, notes } }).consentStage)
      .toEqual({ ...stage, notes });
  });

  it.each([[[]], [["texto libre"]], [["preference_duration_unlimited", "preference_duration_unlimited"]], ["x"]])(
    "rechaza %j", (notes) => {
      expect(() => parseOptionalPublishedConsentStageV2({ consentStage: { ...stage, notes } })).toThrow();
    });
});
