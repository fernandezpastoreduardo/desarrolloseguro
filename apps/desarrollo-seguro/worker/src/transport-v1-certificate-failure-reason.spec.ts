import { describe, expect, it } from "vitest";
import { classifyCertificateFailureReason } from "./transport-v1-certificate-failure-reason.js";

describe("classifyCertificateFailureReason", () => {
  it.each([
    ["CERT_HAS_EXPIRED", "expired"],
    ["DEPTH_ZERO_SELF_SIGNED_CERT", "self_signed"],
    ["SELF_SIGNED_CERT_IN_CHAIN", "self_signed"],
    ["ERR_TLS_CERT_ALTNAME_INVALID", "hostname_mismatch"],
    ["CERT_NOT_YET_VALID", "not_verifiable"],
    ["CERT_REVOKED", "not_verifiable"],
    ["CERT_UNTRUSTED", "not_verifiable"],
    ["UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "not_verifiable"],
    ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "not_verifiable"],
  ])("maps %s to %s", (code, reason) => {
    expect(classifyCertificateFailureReason(code)).toBe(reason);
  });

  it("does not assert a cause for unknown or missing codes", () => {
    for (const code of ["SOMETHING_ELSE", "", undefined, null, 42, {}]) {
      expect(classifyCertificateFailureReason(code)).toBeUndefined();
    }
  });
});
