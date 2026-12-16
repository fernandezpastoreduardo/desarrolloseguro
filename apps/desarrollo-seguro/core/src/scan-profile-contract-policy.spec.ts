import { describe, expect, it } from "vitest";
import {
  ALLOWED_SCOPE_PATHS,
  PROFILE_VERSION_DOMAIN_V1,
  PROFILE_VERSION_DOMAIN_V5,
  PROFILE_VERSION_TRANSPORT_V1,
  assertCompleteProfileCoverage,
  getAllowedControlIds,
  getCanonicalScanPaths,
  getControlContract,
  isProfileVersion,
  sanitizeProfileScope,
} from "./scan-profile-contract-policy.js";

describe("scan profile contract policy", () => {
  it("allowlists the existing profile versions and keeps unknown versions out", () => {
    expect(isProfileVersion(PROFILE_VERSION_DOMAIN_V1)).toBe(true);
    expect(isProfileVersion(PROFILE_VERSION_DOMAIN_V5)).toBe(true);
    expect(isProfileVersion("domain-v6")).toBe(false);
    expect(isProfileVersion(undefined)).toBe(false);
    expect(getAllowedControlIds(PROFILE_VERSION_TRANSPORT_V1)).toEqual([
      "DS-DNS-01",
      "DS-TLS-01",
      "DS-HTTP-01",
      "DS-HDR-01",
    ]);
  });

  it("returns the canonical public paths only after hostname validation", () => {
    expect(getCanonicalScanPaths("EXAMPLE.com")).toBe(ALLOWED_SCOPE_PATHS);
    expect(() => getCanonicalScanPaths("not a hostname")).toThrow();
  });

  it("preserves each control's path and method contract", () => {
    expect(getControlContract("DS-DNS-01")?.methodsByPath).toEqual({ "/": ["DNS"] });
    expect(getControlContract("DS-HTTP-01")?.methodsByPath).toEqual({
      "/": ["HEAD", "GET"],
      "/precios": ["HEAD", "GET"],
      "/informe": ["HEAD", "GET"],
    });
    expect(getControlContract("missing")).toBeUndefined();
  });

  it("accepts the exact complete transport-v1 coverage", () => {
    const checks = [
      { controlId: "DS-DNS-01", targetPath: "/", method: "DNS" },
      { controlId: "DS-TLS-01", targetPath: "/", method: "TLS" },
      { controlId: "DS-HTTP-01", targetPath: "/", method: "HEAD" },
      { controlId: "DS-HTTP-01", targetPath: "/", method: "GET" },
      { controlId: "DS-HDR-01", targetPath: "/", method: "GET" },
    ];

    expect(() => assertCompleteProfileCoverage(
      ["/"],
      checks,
      getAllowedControlIds(PROFILE_VERSION_TRANSPORT_V1),
      PROFILE_VERSION_TRANSPORT_V1,
    )).not.toThrow();
  });

  it("rejects missing coverage while leaving duplicate-key rejection to the facade", () => {
    const checks = [
      { controlId: "DS-DNS-01", targetPath: "/", method: "DNS" },
      { controlId: "DS-TLS-01", targetPath: "/", method: "TLS" },
      { controlId: "DS-HTTP-01", targetPath: "/", method: "HEAD" },
      { controlId: "DS-HTTP-01", targetPath: "/", method: "GET" },
      { controlId: "DS-HDR-01", targetPath: "/", method: "GET" },
    ];
    const allowed = getAllowedControlIds(PROFILE_VERSION_TRANSPORT_V1);

    expect(() => assertCompleteProfileCoverage(["/"], checks.slice(0, -1), allowed, PROFILE_VERSION_TRANSPORT_V1))
      .toThrow("scan_check_coverage_incomplete");
    expect(() => assertCompleteProfileCoverage(["/"], [...checks, checks[0]], allowed, PROFILE_VERSION_TRANSPORT_V1))
      .not.toThrow();
  });

  it("rejects paths outside the exact scope contract", () => {
    expect(sanitizeProfileScope(["/", "/precios"], ALLOWED_SCOPE_PATHS)).toEqual(["/", "/precios"]);
    for (const scope of [[], ["/precios"], ["/", "/"], ["/", "/privada"], ["/", "/precios", "/informe", "/extra"]]) {
      expect(() => sanitizeProfileScope(scope, ALLOWED_SCOPE_PATHS)).toThrow("scan_scope_not_allowlisted");
    }
  });

  it("admits only the closed certificate failure reasons on the TLS control", () => {
    expect(getControlContract("DS-TLS-01")?.evidence.certificateFailureReason).toEqual([
      "expired",
      "self_signed",
      "hostname_mismatch",
      "not_verifiable",
    ]);
  });
});
