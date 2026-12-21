import { describe, expect, it } from "vitest";
import * as core from "./index.js";
import {
  createPublicAuditLunaVisionFailedLoadOutputV1,
  parsePublicAuditLunaVisionCaptureOutputsV1,
  parsePublicAuditLunaVisionLoadOutputV1,
} from "./public-audit-luna-vision-output-parser-v1.js";
import { PUBLIC_AUDIT_LUNA_VISION_FAILURE_CODES_V1 } from "./public-audit-luna-vision-reasons-v1.js";
import { PublicAuditLunaVisionContractError } from "./public-audit-luna-vision-primitives-v1.js";
import { lunaVisionCaptureOutputFixtures } from "./public-audit-luna-vision-test-support.js";

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof PublicAuditLunaVisionContractError) return error.code;
    throw error;
  }
  return "accepted";
}

function captureOutputs(load: "load1" | "load2" = "load1"): Record<string, unknown>[] {
  return lunaVisionCaptureOutputFixtures(load);
}

describe("core exports for the Luna vision output contract", () => {
  it("exposes the output parsers from the index", () => {
    expect(core.parsePublicAuditLunaVisionCaptureOutputsV1).toBe(parsePublicAuditLunaVisionCaptureOutputsV1);
    expect(core.parsePublicAuditLunaVisionLoadOutputV1).toBe(parsePublicAuditLunaVisionLoadOutputV1);
    expect(core.createPublicAuditLunaVisionFailedLoadOutputV1).toBe(createPublicAuditLunaVisionFailedLoadOutputV1);
  });
});

describe("public audit Luna vision capture output contract v1", () => {
  it("accepts three per-capture outputs in the order of the load", () => {
    const parsed = parsePublicAuditLunaVisionCaptureOutputsV1(captureOutputs("load2"), "load2");
    expect(parsed.map((item) => item.captureId)).toEqual([
      "load2_dom_content_loaded",
      "load2_load_plus_2s",
      "load2_load_plus_5s",
    ]);
  });

  it("accepts every allowed state and reason pair", () => {
    const pairs = [
      ["present", "consent_mechanism_visible"],
      ["present", "consent_settings_control_visible"],
      ["absent", "no_consent_mechanism_visible"],
      ["indeterminate", "insufficient_visual_evidence"],
      ["indeterminate", "capture_not_interpretable"],
    ];
    for (const [state, reasonCode] of pairs) {
      const outputs = captureOutputs().map((item) => ({ ...item, state, reasonCode }));
      expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(outputs, "load1"))).toBe("accepted");
    }
  });

  it("rejects a reason that does not belong to the state", () => {
    const absentWithConsent = captureOutputs().map((item) => ({ ...item, reasonCode: "consent_mechanism_visible" }));
    expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(absentWithConsent, "load1")))
      .toBe("luna_vision_output_reason");
    const presentWithAbsence = captureOutputs().map((item) => ({ ...item, state: "present" }));
    expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(presentWithAbsence, "load1")))
      .toBe("luna_vision_output_reason");
  });

  it("rejects budget_exhausted and other aggregate reasons as per-capture reasons", () => {
    for (const reasonCode of ["budget_exhausted", "capture_failed", "mixed_captures", "deterministic_contradiction"]) {
      const outputs = captureOutputs().map((item) => ({ ...item, state: "indeterminate", reasonCode }));
      expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(outputs, "load1"))).toBe("luna_vision_output_reason");
    }
  });

  it("rejects an unknown state", () => {
    const outputs = captureOutputs().map((item) => ({ ...item, state: "unknown" }));
    expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(outputs, "load1"))).toBe("luna_vision_output_state");
  });

  it("rejects extra fields such as free text, confidence, coordinates or a model", () => {
    for (const extra of [{ text: "Aviso" }, { confidence: 0.9 }, { bbox: [0, 0, 1, 1] }, { model: "gpt-6-luna" }]) {
      const outputs = captureOutputs();
      outputs[0] = { ...outputs[0], ...extra };
      expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(outputs, "load1")))
        .toBe("luna_vision_output_capture_shape");
    }
  });

  it("rejects a captureId that is out of order or belongs to the other load", () => {
    const swapped = captureOutputs();
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(swapped, "load1")))
      .toBe("luna_vision_output_capture_order");
    expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(captureOutputs("load2"), "load1")))
      .toBe("luna_vision_output_capture_order");
  });

  it("rejects a list that is not exactly three entries or a wrong schema version", () => {
    expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(captureOutputs().slice(0, 2), "load1")))
      .toBe("luna_vision_output_capture_count");
    const wrongSchema = captureOutputs();
    wrongSchema[0] = { ...wrongSchema[0], schemaVersion: "luna-vision-output-v2" };
    expect(codeOf(() => parsePublicAuditLunaVisionCaptureOutputsV1(wrongSchema, "load1")))
      .toBe("luna_vision_output_schema");
  });
});

describe("public audit Luna vision load result contract v1", () => {
  it("accepts a classified load and a failed load with its code on every capture", () => {
    const classified = { status: "classified", load: "load1", captures: captureOutputs() };
    expect(parsePublicAuditLunaVisionLoadOutputV1(classified)).toEqual(classified);
    const failed = createPublicAuditLunaVisionFailedLoadOutputV1("load2", "model_timeout");
    expect(parsePublicAuditLunaVisionLoadOutputV1(failed)).toEqual(failed);
    expect(failed.captures.every((item) => item.state === "indeterminate" && "failureCode" in item && item.failureCode === "model_timeout")).toBe(true);
  });

  it("keeps the closed list of failure codes, including refusal as a subcase", () => {
    expect([...PUBLIC_AUDIT_LUNA_VISION_FAILURE_CODES_V1]).toEqual([
      "model_unavailable",
      "model_timeout",
      "invalid_response",
      "refusal",
    ]);
  });

  it("rejects a failed load whose capture is absent or carries another code", () => {
    const failed = createPublicAuditLunaVisionFailedLoadOutputV1("load1", "invalid_response");
    const absent = { ...failed, captures: failed.captures.map((item) => ({ ...item, state: "absent" })) };
    expect(codeOf(() => parsePublicAuditLunaVisionLoadOutputV1(absent))).toBe("luna_vision_load_output_capture_state");
    const mismatch = { ...failed, captures: failed.captures.map((item) => ({ ...item, failureCode: "refusal" })) };
    expect(codeOf(() => parsePublicAuditLunaVisionLoadOutputV1(mismatch))).toBe("luna_vision_load_output_capture_state");
  });

  it("rejects an unknown failure code, status or load", () => {
    const failed = createPublicAuditLunaVisionFailedLoadOutputV1("load1", "model_timeout");
    expect(codeOf(() => parsePublicAuditLunaVisionLoadOutputV1({ ...failed, failureCode: "rate_limited" })))
      .toBe("luna_vision_load_output_failure_code");
    expect(codeOf(() => parsePublicAuditLunaVisionLoadOutputV1({ ...failed, status: "partial" })))
      .toBe("luna_vision_load_output_status");
    expect(codeOf(() => parsePublicAuditLunaVisionLoadOutputV1({ ...failed, load: "load3" })))
      .toBe("luna_vision_load_output_load");
  });

  it("rejects extra fields such as the response body on a failed load", () => {
    const failed = { ...createPublicAuditLunaVisionFailedLoadOutputV1("load1", "model_unavailable"), body: "{}" };
    expect(codeOf(() => parsePublicAuditLunaVisionLoadOutputV1(failed))).toBe("luna_vision_load_output_shape");
  });
});
