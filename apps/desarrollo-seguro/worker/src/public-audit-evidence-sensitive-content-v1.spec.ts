import { describe, expect, it } from "vitest";
import { classifyPublicAuditSensitiveContentV1 } from "./public-audit-evidence-sensitive-content-v1.js";

describe("public audit evidence sensitive-content classifier v1", () => {
  it.each([
    ["bearer token", "Authorization: Bearer abcdefghijklmnopqrstuvwxyz"],
    ["credential assignment", "access_token=synthetic-secret-value"],
    ["HTML password value", '<input name="password" value="synthetic-secret-value">'],
    ["JWT", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturevalue123"],
    ["email", "contacto@example.org"],
    ["telephone", "+34 612 345 678"],
    ["Spanish DNI", "12345678Z"],
    ["Spanish NIE", "X1234567L"],
    ["IBAN", "ES9121000418450200051332"],
    ["URL query", "https://example.test?session=synthetic-token"],
  ])("detects a %s fixture", (_name, text) => {
    expect(classifyPublicAuditSensitiveContentV1(text)).toBe("sensitive_pattern_detected");
  });

  it("does not mark ordinary text or synthetic audit markers as sensitive", () => {
    expect(classifyPublicAuditSensitiveContentV1("Public privacy notice with DS_AUDIT_MARKER_123e4567"))
      .toBe("no_detected_sensitive_pattern");
  });

  it("classifies a maximum-size body without pathological regex backtracking", () => {
    expect(classifyPublicAuditSensitiveContentV1("a".repeat(1024 * 1024)))
      .toBe("no_detected_sensitive_pattern");
  });
});
