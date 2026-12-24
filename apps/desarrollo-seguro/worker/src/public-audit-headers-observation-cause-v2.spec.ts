import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_HEADERS_OBSERVATION_CAUSES_V2 } from "@desarrolloseguro/core";
import { headersProbeCauseOf } from "./public-audit-headers-observation-cause-v2.js";
import type { PinnedTransportErrorCode } from "./pinned-transport-error.js";

// Códigos de transporte que tienen causa de captura propia y, por tanto, no causa de cabeceras.
const CAPTURE_MAPPED: readonly PinnedTransportErrorCode[] = ["request_aborted", "request_timeout"];
const ALL_TRANSPORT_CODES: readonly PinnedTransportErrorCode[] = [
  "dns_resolution_failed", "connection_failed", "broker_failed", "request_aborted", "request_timeout",
  "response_size_limit_exceeded", "https_request_failed", "http_request_failed", "invalid_http_response",
  "redirect_limit_exceeded", "redirect_origin_not_allowlisted", "redirect_path_not_allowlisted",
  "tls_certificate_invalid", "tls_handshake_failed", "transport_failed",
];

describe("headersProbeCauseOf", () => {
  it("maps every transport code without its own capture cause to a closed headers cause", () => {
    for (const code of ALL_TRANSPORT_CODES.filter((c) => !CAPTURE_MAPPED.includes(c))) {
      const cause = headersProbeCauseOf(code);
      expect(cause, code).not.toBeNull();
      expect(PUBLIC_AUDIT_HEADERS_OBSERVATION_CAUSES_V2, code).toContain(cause);
    }
  });

  it("leaves capture-mapped codes without a headers cause", () => {
    for (const code of CAPTURE_MAPPED) expect(headersProbeCauseOf(code), code).toBeNull();
  });

  it("maps the missing-evidence marker to its own cause", () => {
    expect(headersProbeCauseOf("required_evidence_missing")).toBe("headers_required_evidence_missing");
  });

  it("maps redirect rejections to the observed-redirect causes of the spec", () => {
    expect(headersProbeCauseOf("redirect_origin_not_allowlisted")).toBe("headers_redirect_origin_not_observed");
    expect(headersProbeCauseOf("redirect_path_not_allowlisted")).toBe("headers_redirect_path_not_observed");
  });

  it("returns null for null, unknown and inherited object keys instead of leaking prototype members", () => {
    expect(headersProbeCauseOf(null)).toBeNull();
    expect(headersProbeCauseOf("unknown_code")).toBeNull();
    expect(headersProbeCauseOf("toString")).toBeNull();
    expect(headersProbeCauseOf("__proto__")).toBeNull();
    expect(headersProbeCauseOf("constructor")).toBeNull();
  });
});
