import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PUBLIC_PAGE_RESPONSE_BYTES } from "./public-page-response-budget.js";
import {
  DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE,
  hasCompletePerformanceEvidence,
  resolveDomainV5PerformanceStatus,
  sanitizeDomainV5PerformanceEvidence,
} from "./domain-v5-performance-ingestion-policy.js";

const CONTRACT = JSON.parse(readFileSync(
  new URL("../../test-fixtures/domain-v5-performance-contract.json", import.meta.url),
  "utf8",
)) as {
  complete: {
    submittedStatus: "pass" | "fail" | "unknown" | "not_applicable";
    evidence: Record<string, boolean | number | string>;
    expectedStatus: "pass" | "fail" | "unknown" | "not_applicable";
  };
  partial: {
    submittedStatus: "pass" | "fail" | "unknown" | "not_applicable";
    evidence: Record<string, boolean | number | string>;
    expectedStatus: "pass" | "fail" | "unknown" | "not_applicable";
    expectedAbsent: string[];
    expectedPresent: string[];
  };
  invalid: Array<{ id: string; evidence: Record<string, number | string> }>;
};

describe("domain-v5-performance-ingestion-policy", () => {
  it("preserves the shared complete performance evidence exactly", () => {
    const sanitized = sanitizeDomainV5PerformanceEvidence(CONTRACT.complete.evidence);

    expect(sanitized).toEqual(CONTRACT.complete.evidence);
    expect(hasCompletePerformanceEvidence(sanitized)).toBe(true);
    expect(resolveDomainV5PerformanceStatus(
      CONTRACT.complete.submittedStatus,
      sanitized,
    )).toBe(CONTRACT.complete.expectedStatus);
  });

  it("preserves allowed partial metrics without filling missing fields", () => {
    const sanitized = sanitizeDomainV5PerformanceEvidence(CONTRACT.partial.evidence);

    expect(hasCompletePerformanceEvidence(sanitized)).toBe(false);
    expect(resolveDomainV5PerformanceStatus(
      CONTRACT.partial.submittedStatus,
      sanitized,
    )).toBe(CONTRACT.partial.expectedStatus);
    for (const field of CONTRACT.partial.expectedPresent) {
      expect(sanitized).toHaveProperty(field);
    }
    for (const field of CONTRACT.partial.expectedAbsent) {
      expect(sanitized).not.toHaveProperty(field);
    }
  });

  it.each(CONTRACT.invalid)("rejects invalid recognized evidence: $id", ({ evidence }) => {
    expect(() => sanitizeDomainV5PerformanceEvidence({
      ...CONTRACT.complete.evidence,
      ...evidence,
    })).toThrow("scan_evidence_invalid");
  });

  it("drops unknown fields and preserves the existing HTTP allowlist outside completeness", () => {
    const sanitized = sanitizeDomainV5PerformanceEvidence({
      inspected: true,
      responseTimeMs: 800,
      responseBytes: 40_000,
      probeErrorCode: "connection_failed",
      arbitraryPayload: "discard me",
      ...CONTRACT.complete.evidence,
    });

    expect(sanitized).toMatchObject({
      inspected: true,
      responseTimeMs: 800,
      responseBytes: 40_000,
      probeErrorCode: "connection_failed",
    });
    expect(sanitized).not.toHaveProperty("arbitraryPayload");
    expect(DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE).not.toContain("inspected");
    expect(DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE).not.toContain("responseTimeMs");
    expect(DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE).not.toContain("responseBytes");
  });

  it("accepts measured public page sizes up to the transport budget", () => {
    for (const responseBytes of [323_820, MAX_PUBLIC_PAGE_RESPONSE_BYTES]) {
      expect(sanitizeDomainV5PerformanceEvidence({ responseBytes })).toEqual({ responseBytes });
    }

    expect(() => sanitizeDomainV5PerformanceEvidence({
      responseBytes: MAX_PUBLIC_PAGE_RESPONSE_BYTES + 1,
    })).toThrow("scan_evidence_invalid");
  });

  it.each([
    ["complete pass", "pass", true, "pass"],
    ["complete fail", "fail", true, "fail"],
    ["complete unknown", "unknown", true, "unknown"],
    ["complete not applicable", "not_applicable", true, "unknown"],
    ["partial pass", "pass", false, "unknown"],
    ["partial fail", "fail", false, "unknown"],
    ["partial unknown", "unknown", false, "unknown"],
    ["partial not applicable", "not_applicable", false, "unknown"],
  ] as const)("keeps status precedence for %s", (_label, status, complete, expected) => {
    const evidence = complete
      ? sanitizeDomainV5PerformanceEvidence(CONTRACT.complete.evidence)
      : sanitizeDomainV5PerformanceEvidence(CONTRACT.partial.evidence);

    expect(resolveDomainV5PerformanceStatus(status, evidence)).toBe(expected);
  });

  it("preserves a measured slow HTTP failure when browser metrics are incomplete", () => {
    const evidence = sanitizeDomainV5PerformanceEvidence({
      ...CONTRACT.partial.evidence,
      responseTimeMs: 2_501,
      probeErrorCode: "response_size_limit_exceeded",
    });

    expect(resolveDomainV5PerformanceStatus("fail", evidence)).toBe("fail");
  });

  it("does not infer a slow HTTP failure without a measured response time", () => {
    const evidence = sanitizeDomainV5PerformanceEvidence({
      ...CONTRACT.partial.evidence,
      probeErrorCode: "response_size_limit_exceeded",
    });

    expect(resolveDomainV5PerformanceStatus("fail", evidence)).toBe("unknown");
  });

  it.each([null, [], "evidence", 4])("rejects non-record input (%s)", (input) => {
    expect(() => sanitizeDomainV5PerformanceEvidence(input)).toThrow("scan_evidence_invalid");
  });
});
