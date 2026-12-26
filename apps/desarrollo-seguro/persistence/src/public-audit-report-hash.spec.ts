import { describe, expect, it } from "vitest";
import { canonicalJsonV1, publicAuditReportSha256V1 } from "./public-audit-report-hash.js";
import { CANONICAL_VECTOR } from "./public-audit-report-hash-vector.js";

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md, «Huella: ds-canonical-json-v1».
describe("ds-canonical-json-v1", () => {
  it("serializes the documented vector and hashes it", () => {
    const document: unknown = JSON.parse(CANONICAL_VECTOR.source);
    expect(canonicalJsonV1(document)).toBe(CANONICAL_VECTOR.canonical);
    expect(publicAuditReportSha256V1(document)).toBe(CANONICAL_VECTOR.sha256);
  });

  it("does not depend on key order", () => {
    expect(canonicalJsonV1({ b: 1, a: { d: 2, c: 3 } })).toBe(canonicalJsonV1({ a: { c: 3, d: 2 }, b: 1 }));
  });

  it("writes small numbers without exponent", () => {
    expect(canonicalJsonV1([1e-7, -2.5e-8])).toBe("[0.0000001,-0.000000025]");
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, undefined, () => 1])("rejects %s, which is not JSON", (value) => {
    expect(() => canonicalJsonV1({ value })).toThrow("public_audit_report_canonical_value_invalid");
  });
});
