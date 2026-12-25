import { describe, expect, it } from "vitest";
import type { PublicAuditPublishedSingleScoreV1 } from "@desarrolloseguro/core";
import { selectDimensionMissingReasons } from "./dimension-missing-presenter.js";

const score = (controls: object[], legal: string) => ({
  dimensions: { privacy: { status: "scored", score: 90 }, legal: { status: legal }, performance: { status: "scored", score: 90 } },
  controls,
}) as unknown as PublicAuditPublishedSingleScoreV1;

describe("selectDimensionMissingReasons", () => {
  it("explica el pago para rechazar sin códigos internos", () => {
    const [text] = selectDimensionMissingReasons(score([{ controlId: "L2", status: "not_evaluated", deduction: 0, observation: "consent_conditioned_to_paid_alternative" }], "not_evaluated"));
    expect(text).toContain("hay que pagar");
    expect(text).toContain("Cumplimiento legal");
    expect(text).not.toMatch(/L2|consent_conditioned/);
  });
  it("no inventa motivo ni habla de partes con nota", () => {
    expect(selectDimensionMissingReasons(score([{ controlId: "L2", status: "not_evaluated", deduction: 0 }], "scored"))).toEqual([]);
    expect(selectDimensionMissingReasons(undefined)).toEqual([]);
  });
});
