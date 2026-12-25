import { describe, expect, it } from "vitest";
import {
  assessPublicAuditHeaderPresenceV1, isPublicAuditHeaderPresenceV1, pickPublicAuditHeaderPresenceV1,
} from "./public-audit-header-presence-v1.js";
import { assessSecurityHeaders } from "./security-header-evidence.js";

describe("assessPublicAuditHeaderPresenceV1", () => {
  it("reports a CSP that only limits framing as present, with its directive name and not as applicable", () => {
    const headers = { "content-security-policy": "frame-ancestors 'self';", "x-frame-options": "SAMEORIGIN" };
    expect(assessPublicAuditHeaderPresenceV1(headers)).toEqual({
      hstsPresent: false, referrerPolicyPresent: false, cspPresent: true, cspDirectives: "frame-ancestors",
    });
    expect(assessSecurityHeaders(headers, "https").evidence).toMatchObject({ csp: false });
  });

  it("reports absent headers as not present and ignores unknown directives and report-only policies", () => {
    expect(assessPublicAuditHeaderPresenceV1({ "content-security-policy-report-only": "default-src 'self'" }))
      .toEqual({ hstsPresent: false, referrerPolicyPresent: false, cspPresent: false, cspDirectives: "" });
    expect(assessPublicAuditHeaderPresenceV1({ "Content-Security-Policy": "made-up-src x; img-src y; img-src z" }))
      .toMatchObject({ cspPresent: true, cspDirectives: "img-src" });
  });

  it("reports a weak HSTS and a referrer policy as present", () => {
    expect(assessPublicAuditHeaderPresenceV1({ "strict-transport-security": "max-age=0", "Referrer-Policy": "unsafe-url" }))
      .toMatchObject({ hstsPresent: true, referrerPolicyPresent: true });
    expect(assessPublicAuditHeaderPresenceV1(null)).toBeNull();
  });
});

describe("isPublicAuditHeaderPresenceV1", () => {
  it("requires the four fields together, known directive names and no CSP names without a CSP", () => {
    const base = { hstsPresent: true, referrerPolicyPresent: false, cspPresent: true, cspDirectives: "img-src,frame-ancestors" };
    expect(isPublicAuditHeaderPresenceV1(base)).toBe(true);
    expect(isPublicAuditHeaderPresenceV1({ ...base, cspDirectives: "img-src,img-src" })).toBe(false);
    expect(isPublicAuditHeaderPresenceV1({ ...base, cspDirectives: "https://x.test" })).toBe(false);
    expect(isPublicAuditHeaderPresenceV1({ ...base, cspPresent: false })).toBe(false);
    expect(isPublicAuditHeaderPresenceV1({ hstsPresent: true })).toBe(false);
    expect(pickPublicAuditHeaderPresenceV1({ hstsPresent: true })).toEqual({});
  });
});
