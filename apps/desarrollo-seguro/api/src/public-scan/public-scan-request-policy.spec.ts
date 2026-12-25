import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import {
  isAnalysisRequestBody,
  isRecord,
  normalizeJobId,
  normalizeRequestHostname,
  normalizeTargetUrl,
} from "./public-scan-request-policy.js";

const JOB_ID = "7d140e17-68d6-489a-b451-7e87408187ae";

describe("public scan request policy", () => {
  describe("normalizeRequestHostname", () => {
    it("canonicalizes a public hostname", () => {
      expect(normalizeRequestHostname(" EXAMPLE.COM. ")).toBe("example.com");
    });

    it.each([undefined, null, "", "bad host", "https://example.com/"])(
      "maps invalid hostname input %s to the public error",
      (input) => {
        expect(() => normalizeRequestHostname(input)).toThrow(
          new BadRequestException("invalid_hostname"),
        );
      },
    );
  });

  describe("normalizeTargetUrl", () => {
    it("keeps the canonical path and query while dropping only the fragment", () => {
      expect(normalizeTargetUrl(
        "https://EXAMPLE.com/legal/privacy?lang=es#section",
        "example.com",
      )).toBe("https://example.com/legal/privacy?lang=es");
    });

    it.each([undefined, null, "http://example.com/", "https://user@example.com/"])(
      "maps invalid target URL input %s to the public error",
      (input) => {
        expect(() => normalizeTargetUrl(input, "example.com")).toThrow(
          new BadRequestException("invalid_scan_target_url"),
        );
      },
    );

    it("rejects a valid URL for a different route hostname", () => {
      expect(() => normalizeTargetUrl("https://other.example.net/legal", "example.com"))
        .toThrow(new BadRequestException("scan_target_hostname_mismatch"));
    });
  });

  describe("normalizeJobId", () => {
    it("preserves a valid UUID job identifier", () => {
      expect(normalizeJobId(JOB_ID)).toBe(JOB_ID);
    });

    it.each([undefined, null, "not-a-uuid", "00000000-0000-0000-0000-000000000000"])(
      "maps invalid job ID input %s to the public error",
      (input) => {
        expect(() => normalizeJobId(input)).toThrow(
          new BadRequestException("invalid_scan_job_id"),
        );
      },
    );
  });

  describe("isAnalysisRequestBody", () => {
    it("does not require the confirmation field", () => {
      expect(isAnalysisRequestBody({ targetUrl: "https://example.com/" })).toBe(true);
    });

    it("accepts only the two-key explicit authorization body", () => {
      expect(isAnalysisRequestBody({
        authorized: true,
        targetUrl: "https://example.com/",
      })).toBe(true);
    });

    it.each([
      null,
      undefined,
      [],
      { authorized: false, targetUrl: "https://example.com/" },
      { authorized: true },
      {},
      { authorized: "true", targetUrl: "https://example.com/" },
      { authorized: true, targetUrl: "https://example.com/", profile: "domain-v5" },
      { authorized: true, targetUrl: "https://example.com/", extra: undefined },
    ])("rejects a body outside the authorization contract", (body) => {
      expect(isAnalysisRequestBody(body)).toBe(false);
    });
  });

  describe("isRecord", () => {
    it("accepts object records and rejects nullish values, arrays and primitives", () => {
      expect(isRecord({ targetUrl: "https://example.com/" })).toBe(true);
      expect(isRecord(null)).toBe(false);
      expect(isRecord(undefined)).toBe(false);
      expect(isRecord([])).toBe(false);
      expect(isRecord("body")).toBe(false);
      expect(isRecord(1)).toBe(false);
    });
  });
});
