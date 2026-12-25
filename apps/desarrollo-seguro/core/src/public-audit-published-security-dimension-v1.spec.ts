import { describe, expect, it } from "vitest";
import { parsePublicAuditPublishedSecurityDimensionV1 } from "./public-audit-published-security-dimension-v1.js";

const base = { policyVersion: "public-audit-security-dimension-v1", evaluation: "scored", score: 95, measured: 3, applicable: 6 };

describe("contrato publicado de la dimensión de seguridad", () => {
  it.each([
    base,
    { ...base, score: null, measured: 2 },
    { ...base, evaluation: "not_evaluated", score: null, measured: 0 },
    { ...base, evaluation: "not_applicable", score: null, measured: 0, applicable: 0 },
  ])("acepta %o", (value) => {
    expect(parsePublicAuditPublishedSecurityDimensionV1(value)).toEqual(value);
  });

  it.each([
    null,
    { ...base, extra: 1 },
    { ...base, policyVersion: "otra" },
    { ...base, evaluation: "disabled" },
    { ...base, score: 101 },
    { ...base, score: 9.5 },
    { ...base, score: null },
    { ...base, measured: 2 },
    { ...base, measured: 7 },
    { ...base, applicable: 7 },
    { ...base, evaluation: "not_evaluated" },
    { ...base, evaluation: "not_applicable", score: null, measured: 0 },
  ])("rechaza %o", (value) => {
    expect(() => parsePublicAuditPublishedSecurityDimensionV1(value)).toThrow("public_audit_published_security_dimension_invalid");
  });
});
