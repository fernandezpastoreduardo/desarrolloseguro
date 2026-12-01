import { describe, expect, it } from "vitest";
import {
  isAnalysisRequest,
  isPublicHostname,
  isSafePublicTargetPath,
  isUuid,
} from "./public-scan-wire-model-policy.js";

describe("public scan wire model policy", () => {
  it("keeps hostname, UUID, and target path boundaries", () => {
    expect(isPublicHostname("example.com")).toBe(true);
    expect(isPublicHostname("EXAMPLE.com")).toBe(false);
    expect(isPublicHostname("127.0.0.1")).toBe(false);
    expect(isUuid("123e4567-e89b-42d3-a456-426614174000")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isSafePublicTargetPath("/careers?campaign=summer")).toBe(true);
    for (const path of ["//outside.example/", "/careers#section", "/a\\b", "/a\u0000b"]) {
      expect(isSafePublicTargetPath(path)).toBe(false);
    }
  });

  it("requires a job id only while a request is queued or running", () => {
    const jobId = "123e4567-e89b-42d3-a456-426614174123";
    for (const state of ["queued", "running"]) {
      expect(isAnalysisRequest({ hostname: "example.com", targetUrl: "https://example.com/a?q=1", state, jobId })).toBe(true);
      expect(isAnalysisRequest({ hostname: "example.com", targetUrl: "https://example.com/", state })).toBe(false);
    }
    for (const state of ["cached", "rate_limited", "capacity_reached", "unavailable"]) {
      expect(isAnalysisRequest({ hostname: "example.com", targetUrl: "https://example.com/", state })).toBe(true);
      expect(isAnalysisRequest({ hostname: "example.com", targetUrl: "https://example.com/", state, jobId })).toBe(false);
    }
    expect(isAnalysisRequest({ hostname: "example.com", targetUrl: "https://example.com/", state: "unknown" })).toBe(false);
  });
});
