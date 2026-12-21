import { describe, expect, it } from "vitest";
import * as core from "./index.js";
import { parsePublicAuditLunaVisionEvidenceRecordV1, retentionEnd } from "./public-audit-luna-vision-evidence-parser-v1.js";
import { PublicAuditLunaVisionContractError } from "./public-audit-luna-vision-primitives-v1.js";
import {
  imageSha256LunaVisionV1,
  promptSha256LunaVisionV1,
  sha256HexLunaVisionV1,
} from "./public-audit-luna-vision-hash-v1.js";
import { jpegDataUrl, LUNA_VISION_AT } from "./public-audit-luna-vision-test-support.js";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);

function record(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    recordVersion: "public-audit-luna-vision-evidence-v1",
    load: "load1",
    attempt: 1,
    modelId: "gpt-6-luna",
    criteriaVersion: "v1",
    promptSha256: HASH_B,
    observedAt: LUNA_VISION_AT,
    retainUntil: "2027-01-18T10:00:00.000Z",
    captures: [
      { captureId: "load1_dom_content_loaded", imageSha256: HASH_A, state: "absent", reasonCode: "no_consent_mechanism_visible", failureCode: null },
      { captureId: "load1_load_plus_2s", imageSha256: HASH_A, state: "present", reasonCode: "consent_mechanism_visible", failureCode: null },
      { captureId: "load1_load_plus_5s", imageSha256: HASH_A, state: "indeterminate", reasonCode: null, failureCode: "model_timeout" },
    ],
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

describe("core exports for the Luna vision evidence contract", () => {
  it("exposes the evidence parser and the hash helpers from the index", () => {
    expect(core.parsePublicAuditLunaVisionEvidenceRecordV1).toBe(parsePublicAuditLunaVisionEvidenceRecordV1);
    expect(core.promptSha256LunaVisionV1).toBe(promptSha256LunaVisionV1);
    expect(core.imageSha256LunaVisionV1).toBe(imageSha256LunaVisionV1);
  });
});

describe("public audit Luna vision evidence record v1", () => {
  it("accepts a minimal record with hashes, moment, model, criteria and per-capture outcome", () => {
    expect(parsePublicAuditLunaVisionEvidenceRecordV1(record())).toEqual(record());
  });

  it("requires retainUntil to be observedAt plus 30 days", () => {
    expect(retentionEnd(LUNA_VISION_AT)).toBe("2027-01-18T10:00:00.000Z");
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(record({ retainUntil: "2027-01-17T10:00:00.000Z" }))))
      .toBe("luna_vision_evidence_retain_until");
  });

  it("rejects a prompt or image hash that is not SHA-256 hexadecimal", () => {
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(record({ promptSha256: "ABC" }))))
      .toBe("luna_vision_evidence_prompt_hash");
    const bad = record();
    (bad.captures as Record<string, unknown>[])[0].imageSha256 = "g".repeat(64);
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(bad))).toBe("luna_vision_evidence_image_hash");
  });

  it("rejects an unknown model, an attempt other than 1 or 2, and a wrong record version", () => {
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(record({ modelId: "gpt-5" }))))
      .toBe("luna_vision_evidence_model");
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(record({ attempt: 3 }))))
      .toBe("luna_vision_evidence_attempt");
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(record({ recordVersion: "v0" }))))
      .toBe("luna_vision_evidence_version");
  });

  it("rejects captures out of the load order and a capture that has both or neither reason", () => {
    const swapped = record();
    const captures = swapped.captures as Record<string, unknown>[];
    [captures[0], captures[1]] = [captures[1], captures[0]];
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(swapped))).toBe("luna_vision_evidence_capture_order");

    const both = record();
    (both.captures as Record<string, unknown>[])[0].failureCode = "refusal";
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(both))).toBe("luna_vision_evidence_failed_capture");

    const failedPresent = record();
    (failedPresent.captures as Record<string, unknown>[])[2] = {
      captureId: "load1_load_plus_5s", imageSha256: HASH_A, state: "present", reasonCode: null, failureCode: "refusal",
    };
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(failedPresent)))
      .toBe("luna_vision_evidence_failed_capture");
  });

  it("never stores image bytes, URLs or response bodies", () => {
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(record({ imageJpeg: jpegDataUrl() }))))
      .toBe("luna_vision_evidence_shape");
    expect(codeOf(() => parsePublicAuditLunaVisionEvidenceRecordV1(record({ url: "https://example.invalid" }))))
      .toBe("luna_vision_evidence_shape");
  });
});

describe("public audit Luna vision hash helpers v1", () => {
  it("computes SHA-256 hexadecimal digests of text and of the exact JPEG bytes sent", () => {
    expect(sha256HexLunaVisionV1("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(promptSha256LunaVisionV1("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    const url = jpegDataUrl();
    expect(imageSha256LunaVisionV1(url)).toMatch(/^[0-9a-f]{64}$/u);
    expect(imageSha256LunaVisionV1(url)).toBe(imageSha256LunaVisionV1(url));
  });

  it("refuses to hash an image that fails the input contract", () => {
    expect(codeOf(() => imageSha256LunaVisionV1("data:image/png;base64,AAAA"))).toBe("luna_vision_input_jpeg_format");
  });
});
