import { PUBLIC_AUDIT_V2_PROGRESS_STAGES } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { stageFailureV2 } from "./public-audit-v2-stage-failure-code.js";

describe("stageFailureV2", () => {
  it.each([
    [undefined, "capture_failed", "capture"],
    ["target_resolution", "capture_failed", "capture"],
    ["navigation", "capture_failed", "capture"],
    ["capture", "capture_failed", "capture"],
    ["consent", "consent_incomplete", "capture"],
    ["deterministic_checks", "deterministic_check_failed", "deterministic_checks"],
    ["luna_analysis", "luna_unavailable", "luna"],
    ["assembly", "report_validation_failed", "assembly"],
  ] as const)("closes a job stopped at %s with %s", (lastStage, failureCode, stage) => {
    expect(stageFailureV2(lastStage)).toEqual({ failureCode, stage });
  });

  it("covers every phase of the closed vocabulary", () => {
    for (const stage of PUBLIC_AUDIT_V2_PROGRESS_STAGES) expect(stageFailureV2(stage).failureCode).toBeDefined();
  });
});
