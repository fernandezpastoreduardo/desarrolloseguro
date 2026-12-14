import { describe, expect, it } from "vitest";
import { MAX_PUBLIC_PAGE_RESPONSE_BYTES } from "./public-page-response-budget.js";
import {
  PROFILE_VERSION_DOMAIN_V1,
  PROFILE_VERSION_DOMAIN_V4,
  PROFILE_VERSION_DOMAIN_V5,
  PROFILE_VERSION_V2,
  type ControlContract,
} from "./scan-profile-contract-policy.js";
import { isPlainRecord, sanitizeScanEvidence } from "./scan-evidence-sanitizer.js";

const emptyContract: ControlContract = { methodsByPath: {}, evidence: {} };

describe("scan evidence sanitizer", () => {
  it("accepts only plain object records, including null-prototype records", () => {
    expect(isPlainRecord({ field: true })).toBe(true);
    expect(isPlainRecord(Object.assign(Object.create(null), { field: true }))).toBe(true);
    expect(isPlainRecord([])).toBe(false);
    expect(isPlainRecord(new Date())).toBe(false);
    expect(isPlainRecord(null)).toBe(false);
  });

  it("drops unknown fields and preserves values admitted by the control contract", () => {
    const contract: ControlContract = {
      methodsByPath: {},
      evidence: {
        inspected: "boolean",
        count: "count",
        scheme: ["http", "https"],
      },
    };

    expect(
      sanitizeScanEvidence(
        contract,
        "DS-PRIV-02",
        "example.com",
        PROFILE_VERSION_DOMAIN_V1,
        { inspected: true, count: 100_000, scheme: "https", secret: "drop-me" },
      ),
    ).toEqual({ inspected: true, count: 100_000, scheme: "https" });
  });

  it("rejects values that violate a declared rule or its numeric bounds", () => {
    const contract: ControlContract = {
      methodsByPath: {},
      evidence: {
        count: "count",
        score: "performance_score",
      },
    };

    for (const evidence of [
      { count: -1 },
      { count: 100_001 },
      { count: 1.5 },
      { count: Number.MAX_SAFE_INTEGER + 1 },
      { score: 101 },
      { score: -1 },
    ]) {
      expect(() =>
        sanitizeScanEvidence(
          contract,
          "DS-QUAL-02",
          "example.com",
          PROFILE_VERSION_DOMAIN_V4,
          evidence,
        ),
      ).toThrow("scan_evidence_invalid");
    }
  });

  it("uses the public page response budget for responseBytes across profiles", () => {
    const contract: ControlContract = {
      methodsByPath: {},
      evidence: { responseBytes: "response_bytes" },
    };

    expect(sanitizeScanEvidence(
      contract,
      "DS-QUAL-02",
      "example.com",
      PROFILE_VERSION_DOMAIN_V4,
      { responseBytes: 323_820 },
    )).toEqual({ responseBytes: 323_820 });
    expect(sanitizeScanEvidence(
      contract,
      "DS-QUAL-02",
      "example.com",
      PROFILE_VERSION_DOMAIN_V4,
      { responseBytes: MAX_PUBLIC_PAGE_RESPONSE_BYTES },
    )).toEqual({ responseBytes: MAX_PUBLIC_PAGE_RESPONSE_BYTES });
    expect(() => sanitizeScanEvidence(
      contract,
      "DS-QUAL-02",
      "example.com",
      PROFILE_VERSION_DOMAIN_V4,
      { responseBytes: MAX_PUBLIC_PAGE_RESPONSE_BYTES + 1 },
    )).toThrow("scan_evidence_invalid");
  });

  it("delegates domain-v5 performance evidence to its dedicated policy", () => {
    expect(
      sanitizeScanEvidence(
        emptyContract,
        "DS-QUAL-02",
        "example.com",
        PROFILE_VERSION_DOMAIN_V5,
        {
          inspected: true,
          mobileFcpMs: 1_000,
          mobileUnknownField: "discarded",
        },
      ),
    ).toEqual({ inspected: true, mobileFcpMs: 1_000 });

    expect(() =>
      sanitizeScanEvidence(
        emptyContract,
        "DS-QUAL-02",
        "example.com",
        PROFILE_VERSION_DOMAIN_V5,
        { mobileFcpMs: -1 },
      ),
    ).toThrow("scan_evidence_invalid");
  });

  it("keeps finalScheme out of legacy header evidence while admitting it in domain-v4", () => {
    const contract: ControlContract = {
      methodsByPath: {},
      evidence: { finalScheme: ["http", "https"] },
    };

    expect(
      sanitizeScanEvidence(
        contract,
        "DS-HDR-01",
        "example.com",
        PROFILE_VERSION_V2,
        { finalScheme: "https" },
      ),
    ).toEqual({});
    expect(
      sanitizeScanEvidence(
        contract,
        "DS-HDR-01",
        "example.com",
        PROFILE_VERSION_DOMAIN_V4,
        { finalScheme: "https" },
      ),
    ).toEqual({ finalScheme: "https" });
  });

  it("normalizes hostname fields before validating exact www redirect evidence", () => {
    const contract: ControlContract = {
      methodsByPath: {},
      evidence: {
        requestedHostname: "hostname",
        finalHostname: "hostname",
        canonicalHostname: "hostname",
        redirectStatusCode: "http_status",
        redirectFromHostname: "hostname",
        redirectToHostname: "hostname",
      },
    };

    expect(
      sanitizeScanEvidence(
        contract,
        "DS-HTTP-01",
        "example.com",
        PROFILE_VERSION_DOMAIN_V4,
        {
          requestedHostname: "EXAMPLE.COM",
          finalHostname: "WWW.EXAMPLE.COM",
          canonicalHostname: "WWW.EXAMPLE.COM",
          redirectStatusCode: 301,
          redirectFromHostname: "EXAMPLE.COM",
          redirectToHostname: "WWW.EXAMPLE.COM",
        },
      ),
    ).toEqual({
      requestedHostname: "example.com",
      finalHostname: "www.example.com",
      canonicalHostname: "www.example.com",
      redirectStatusCode: 301,
      redirectFromHostname: "example.com",
      redirectToHostname: "www.example.com",
    });

    expect(() =>
      sanitizeScanEvidence(
        contract,
        "DS-HTTP-01",
        "example.com",
        PROFILE_VERSION_DOMAIN_V4,
        {
          requestedHostname: "example.com",
          finalHostname: "www.example.com",
          canonicalHostname: "other.example",
          redirectStatusCode: 301,
          redirectFromHostname: "example.com",
          redirectToHostname: "www.example.com",
        },
      ),
    ).toThrow("scan_evidence_invalid");
  });

  it("leaves semantic destination handling to the calling façade", () => {
    const contract: ControlContract = {
      methodsByPath: {},
      evidence: { addressClass: ["public", "private", "reserved", "unresolved"] },
    };

    expect(
      sanitizeScanEvidence(
        contract,
        "DS-DNS-01",
        "example.com",
        PROFILE_VERSION_DOMAIN_V4,
        { addressClass: "private" },
      ),
    ).toEqual({ addressClass: "private" });
  });
});
