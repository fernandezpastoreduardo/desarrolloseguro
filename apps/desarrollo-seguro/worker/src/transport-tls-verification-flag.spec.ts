import { describe, expect, it } from "vitest";
import { resolveTransportTlsVerificationEnabled } from "./transport-tls-verification-flag.js";

describe("DS_TRANSPORT_TLS_VERIFICATION_ENABLED", () => {
  it("is off when absent or false and on only with true", () => {
    expect(resolveTransportTlsVerificationEnabled({})).toBe(false);
    expect(resolveTransportTlsVerificationEnabled({ DS_TRANSPORT_TLS_VERIFICATION_ENABLED: "false" })).toBe(false);
    expect(resolveTransportTlsVerificationEnabled({ DS_TRANSPORT_TLS_VERIFICATION_ENABLED: "true" })).toBe(true);
  });

  it.each(["1", "", "TRUE"])("aborts on any other value: %j", (value) => {
    expect(() => resolveTransportTlsVerificationEnabled({ DS_TRANSPORT_TLS_VERIFICATION_ENABLED: value }))
      .toThrow("transport_tls_verification_flag_invalid");
  });
});
