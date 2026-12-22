import { describe, expect, it } from "vitest";
import { PublicAuditLunaVisionContractError } from "@desarrolloseguro/core";
import {
  assertPublicAuditLunaVisionBodyWithinLimitV1,
  PUBLIC_AUDIT_LUNA_VISION_BODY_MAX_BYTES_V1,
} from "./public-audit-luna-vision-body-limit-v1.js";

describe("assertPublicAuditLunaVisionBodyWithinLimitV1", () => {
  it("fixes the body cap at 2,5 MiB", () => {
    expect(PUBLIC_AUDIT_LUNA_VISION_BODY_MAX_BYTES_V1).toBe(2_621_440);
  });

  it("accepts a body exactly at the cap", () => {
    expect(() => assertPublicAuditLunaVisionBodyWithinLimitV1("a".repeat(2_621_440))).not.toThrow();
  });

  it("rejects one byte over the cap with the closed code, before any network use", () => {
    let caught: unknown;
    try {
      assertPublicAuditLunaVisionBodyWithinLimitV1("a".repeat(2_621_441));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(PublicAuditLunaVisionContractError);
    expect((caught as PublicAuditLunaVisionContractError).code).toBe("luna_vision_input_body_size");
  });

  it("counts UTF-8 bytes, not characters", () => {
    // "ñ" ocupa 2 bytes en UTF-8: 1.310.720 caracteres ñ son 2.621.440 bytes (en el límite).
    expect(() => assertPublicAuditLunaVisionBodyWithinLimitV1("ñ".repeat(1_310_720))).not.toThrow();
    expect(() => assertPublicAuditLunaVisionBodyWithinLimitV1("ñ".repeat(1_310_721))).toThrow(PublicAuditLunaVisionContractError);
  });
});
