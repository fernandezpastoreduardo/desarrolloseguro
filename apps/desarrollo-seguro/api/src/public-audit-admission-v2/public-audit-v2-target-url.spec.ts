import { describe, expect, it } from "vitest";
import { validatePublicAuditV2TargetUrl } from "./public-audit-v2-target-url.js";

describe("validatePublicAuditV2TargetUrl", () => {
  it("accepts the root URL of the requested hostname", () => {
    expect(validatePublicAuditV2TargetUrl("https://example.org/", "example.org")).toBe("https://example.org/");
  });

  it.each([
    "https://example.org/path",
    "https://example.org/?a=1",
    "https://example.org/#frag",
    "https://other.org/",
    "https://user:pw@example.org/",
    "ftp://example.org/",
    "https://127.0.0.1/",
    "",
    42,
    null,
  ])("rejects %j", (input) => {
    expect(() => validatePublicAuditV2TargetUrl(input, "example.org")).toThrow(/invalid_public_audit_v2_request|hostname_mismatch/u);
  });

  it("uses a distinct code when the hostname differs", () => {
    expect(() => validatePublicAuditV2TargetUrl("https://other.org/", "example.org"))
      .toThrow("public_audit_v2_target_hostname_mismatch");
  });
});
