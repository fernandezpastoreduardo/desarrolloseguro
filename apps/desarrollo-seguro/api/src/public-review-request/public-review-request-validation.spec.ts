import { describe, expect, it } from "vitest";
import {
  PublicReviewRequestValidationError,
  validatePublicReviewRequest,
} from "./public-review-request-validation.js";

const REPORT_ID = "7f3c2a1e-9b4d-4c8e-8a2f-1d5e6b7c8d9a";

function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hostname: "sitio-revision.com",
    reportReference: REPORT_ID,
    reason: "La nota de privacidad del informe no coincide con la política publicada.",
    contactEmail: "persona@example.com",
    requestType: "factual_error",
    ...overrides,
  };
}

function codeOf(body: unknown): string {
  try {
    validatePublicReviewRequest(body);
  } catch (error) {
    if (error instanceof PublicReviewRequestValidationError) return error.code;
    throw error;
  }
  return "accepted";
}

describe("validatePublicReviewRequest", () => {
  it("accepts a factual-error request without identity verification", () => {
    const result = validatePublicReviewRequest(validBody());

    expect(result).toEqual({
      hostname: "sitio-revision.com",
      reportId: REPORT_ID,
      reason: "La nota de privacidad del informe no coincide con la política publicada.",
      contactEmail: "persona@example.com",
      requestType: "factual_error",
      requesterName: null,
      identityVerificationProvided: false,
      evidence: null,
    });
  });

  it("rejects non-object bodies and unknown fields", () => {
    expect(codeOf(null)).toBe("review_request_body_invalid");
    expect(codeOf("texto")).toBe("review_request_body_invalid");
    expect(codeOf(validBody({ bcc: "x@example.com" }))).toBe("review_request_field_unknown");
  });

  it("rejects a hostname the analysis policy cannot normalize", () => {
    expect(codeOf(validBody({ hostname: "no es un dominio" }))).toBe(
      "review_request_hostname_invalid",
    );
    expect(codeOf(validBody({ hostname: 42 }))).toBe("review_request_hostname_invalid");
  });

  it("accepts the report UUID or a V2 report link carrying it", () => {
    expect(codeOf(validBody({ reportReference: REPORT_ID.toUpperCase() }))).toBe("accepted");
    expect(
      validatePublicReviewRequest(
        validBody({
          reportReference: `https://desarrolloseguro.org/app/v2/?audit-report=${REPORT_ID}&audit-host=sitio-revision.com`,
        }),
      ).reportId,
    ).toBe(REPORT_ID);
    expect(codeOf(validBody({ reportReference: "https://desarrolloseguro.org/app/v2/" }))).toBe(
      "review_request_report_reference_invalid",
    );
    expect(codeOf(validBody({ reportReference: "no-es-un-informe" }))).toBe(
      "review_request_report_reference_invalid",
    );
  });

  it("accepts a reason of exactly 2000 characters and rejects 2001 without truncating", () => {
    expect(validatePublicReviewRequest(validBody({ reason: "a".repeat(2000) })).reason).toHaveLength(2000);
    expect(codeOf(validBody({ reason: "a".repeat(2001) }))).toBe("review_request_reason_too_long");
  });

  it("counts characters, not UTF-16 units, for the reason limit", () => {
    const emoji = "😀".repeat(2000);
    expect(codeOf(validBody({ reason: emoji }))).toBe("accepted");
    expect(codeOf(validBody({ reason: `${emoji}😀` }))).toBe("review_request_reason_too_long");
  });

  it("rejects an empty or blank reason and NUL bytes", () => {
    expect(codeOf(validBody({ reason: "" }))).toBe("review_request_reason_invalid");
    expect(codeOf(validBody({ reason: "   \n  " }))).toBe("review_request_reason_invalid");
    expect(codeOf(validBody({ reason: "texto\u0000oculto" }))).toBe("review_request_reason_invalid");
  });

  it("keeps line breaks in the reason, which is body text and not a header", () => {
    const reason = "Primera línea\r\nSegunda línea";
    expect(validatePublicReviewRequest(validBody({ reason })).reason).toBe(reason);
  });

  it.each([
    "sin-arroba",
    "dos@@example.com",
    "espacio en@example.com",
    "persona@example.com\r\nBcc: otro@example.com",
    "persona@example.com\u0000",
    `${"a".repeat(245)}@example.com`,
  ])("rejects the contact address %j", (contactEmail) => {
    expect(codeOf(validBody({ contactEmail }))).toBe("review_request_email_invalid");
  });

  it("accepts a plain address and trims surrounding spaces", () => {
    expect(validatePublicReviewRequest(validBody({ contactEmail: "  persona@example.com " })).contactEmail).toBe(
      "persona@example.com",
    );
  });

  it("rejects a request type outside the four closed options", () => {
    expect(codeOf(validBody({ requestType: "multa" }))).toBe("review_request_type_invalid");
    expect(codeOf(validBody({ requestType: "retirada" }))).toBe("review_request_type_invalid");
  });

  it("requires identity verification for rectification, not for erasure or a factual error", () => {
    expect(codeOf(validBody({ requestType: "personal_data_rectification" }))).toBe(
      "review_request_identity_verification_required",
    );
    // Sin casilla de autorización en la supresión (dictamen 40 A3): no se exige ni se pide.
    expect(codeOf(validBody({ requestType: "personal_data_erasure" }))).toBe("accepted");
    expect(
      validatePublicReviewRequest(
        validBody({ requestType: "personal_data_erasure", identityVerificationProvided: true }),
      ).identityVerificationProvided,
    ).toBe(true);
    expect(codeOf(validBody({ requestType: "other_review" }))).toBe("accepted");
  });

  it("rejects a non-boolean identity verification flag", () => {
    expect(codeOf(validBody({ identityVerificationProvided: "sí" }))).toBe(
      "review_request_body_invalid",
    );
  });

  it("validates the optional name and evidence", () => {
    const result = validatePublicReviewRequest(
      validBody({ requesterName: "Nombre Ejemplo", evidence: "Captura en texto" }),
    );
    expect(result.requesterName).toBe("Nombre Ejemplo");
    expect(result.evidence).toBe("Captura en texto");
    expect(codeOf(validBody({ requesterName: "n".repeat(201) }))).toBe("review_request_name_invalid");
    expect(codeOf(validBody({ requesterName: "nombre\r\nBcc: x" }))).toBe("review_request_name_invalid");
    expect(codeOf(validBody({ evidence: "e".repeat(2001) }))).toBe("review_request_evidence_too_long");
  });
});
