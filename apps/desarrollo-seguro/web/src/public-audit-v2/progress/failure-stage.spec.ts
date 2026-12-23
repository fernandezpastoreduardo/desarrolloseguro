import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_STAGES } from "../public-audit-v2-admission-api.js";
import { findFailedStage } from "./failure-stage.js";

describe("findFailedStage", () => {
  describe.each(PUBLIC_AUDIT_V2_STAGES.map((stage, index) => [stage, index] as const))("última fase %s", (stage, index) => {
    it.each(["started", "failed"] as const)("con %s se paró en esa fase", (code) => {
      expect(findFailedStage({ stage, code })).toBe(stage);
    });

    it.each(["completed", "partial", "unavailable"] as const)("con %s se paró en la siguiente", (code) => {
      expect(findFailedStage({ stage, code })).toBe(PUBLIC_AUDIT_V2_STAGES[index + 1] ?? "assembly");
    });
  });

  it("sin progreso no marca ninguna fase", () => {
    expect(findFailedStage(null)).toBeNull();
  });
});
