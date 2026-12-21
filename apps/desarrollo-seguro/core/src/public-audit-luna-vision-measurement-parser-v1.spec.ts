import { describe, expect, it } from "vitest";
import * as core from "./index.js";
import {
  parsePublicAuditLunaVisionMeasurementV1,
  parsePublicAuditLunaVisionMeasurementsV1,
} from "./public-audit-luna-vision-measurement-parser-v1.js";
import { PublicAuditLunaVisionContractError } from "./public-audit-luna-vision-primitives-v1.js";
import { LUNA_VISION_AT } from "./public-audit-luna-vision-test-support.js";

function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    measurementVersion: "public-audit-luna-vision-measurement-v1",
    profile: "desktop",
    criteriaVersion: "v1",
    method: "ai_assisted_visual_recognition",
    observedAt: LUNA_VISION_AT,
    state: "absent",
    reasonCode: "no_consent_mechanism_visible",
    ...overrides,
  };
}

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof PublicAuditLunaVisionContractError) return error.code;
    throw error;
  }
  return "accepted";
}

describe("core exports for the Luna vision measurement contract", () => {
  it("exposes both parsers from the index", () => {
    expect(core.parsePublicAuditLunaVisionMeasurementV1).toBe(parsePublicAuditLunaVisionMeasurementV1);
    expect(core.parsePublicAuditLunaVisionMeasurementsV1).toBe(parsePublicAuditLunaVisionMeasurementsV1);
  });
});

describe("public audit Luna vision combined measurement contract v1", () => {
  it("accepts each state with the aggregate reasons that belong to it", () => {
    const cases: Array<[string, string]> = [
      ["present", "consent_mechanism_visible"],
      ["present", "consent_settings_control_visible"],
      ["absent", "no_consent_mechanism_visible"],
      ["indeterminate", "budget_exhausted"],
      ["indeterminate", "capture_failed"],
      ["indeterminate", "incomplete_capture_set"],
      ["indeterminate", "mixed_captures"],
      ["indeterminate", "insufficient_visual_evidence"],
      ["indeterminate", "capture_not_interpretable"],
    ];
    for (const [state, reasonCode] of cases) {
      expect(parsePublicAuditLunaVisionMeasurementV1(row({ state, reasonCode }))).toEqual(row({ state, reasonCode }));
    }
  });

  it("rejects a reason paired with a state it does not belong to", () => {
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1(row({ state: "absent", reasonCode: "capture_failed" }))))
      .toBe("luna_vision_measurement_reason");
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1(row({ state: "present", reasonCode: "budget_exhausted" }))))
      .toBe("luna_vision_measurement_reason");
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1(row({
      state: "indeterminate",
      reasonCode: "consent_mechanism_visible",
    })))).toBe("luna_vision_measurement_reason");
  });

  it("rejects internal or unknown reasons and the not_run state, which are never published", () => {
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1(row({
      state: "indeterminate",
      reasonCode: "deterministic_contradiction",
    })))).toBe("luna_vision_measurement_reason");
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1(row({ state: "not_run", reasonCode: "budget_exhausted" }))))
      .toBe("luna_vision_measurement_state");
  });

  it("rejects a malformed criteria version, another profile or method, and a non-canonical date", () => {
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1(row({ criteriaVersion: "1" }))))
      .toBe("luna_vision_measurement_criteria_version");
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1(row({ profile: "mobile" }))))
      .toBe("luna_vision_measurement_profile");
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1(row({ method: "gpt-6-luna" }))))
      .toBe("luna_vision_measurement_method");
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1(row({ observedAt: "19/12/2026" }))))
      .toBe("luna_vision_measurement_observed_at");
  });

  it("rejects extra fields such as the model, the prompt or free text", () => {
    for (const extra of [{ modelId: "gpt-6-luna" }, { prompt: "x" }, { note: "texto libre" }, { confidence: 0.9 }]) {
      expect(codeOf(() => parsePublicAuditLunaVisionMeasurementV1({ ...row(), ...extra })))
        .toBe("luna_vision_measurement_shape");
    }
  });

  it("accepts the optional report field only as exactly one desktop row", () => {
    expect(parsePublicAuditLunaVisionMeasurementsV1([row()])).toEqual([row()]);
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementsV1([]))).toBe("luna_vision_measurement_row_count");
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementsV1([row(), row()])))
      .toBe("luna_vision_measurement_row_count");
    expect(codeOf(() => parsePublicAuditLunaVisionMeasurementsV1([row({ profile: "mobile" })])))
      .toBe("luna_vision_measurement_profile");
  });
});
