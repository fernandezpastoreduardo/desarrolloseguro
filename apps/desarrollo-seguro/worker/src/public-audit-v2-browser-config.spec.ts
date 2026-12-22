import { describe, expect, it } from "vitest";
import {
  resolvePublicAuditV2ConsentStageEnabled,
  resolvePublicAuditV2CookiePolicyReadEnabled,
  resolvePublicAuditV2BrowserCookielessEnabled,
  resolvePublicAuditV2BrowserEnabled,
  resolvePublicAuditV2BrowserLiOptionsEnabled,
  resolvePublicAuditV2BrowserPerformanceEnabled,
  resolvePublicAuditV2BrowserRejectEnabled,
} from "./public-audit-v2-browser-config.js";

describe("resolvePublicAuditV2BrowserEnabled", () => {
  it("is disabled by default and when false", () => {
    expect(resolvePublicAuditV2BrowserEnabled({})).toBe(false);
    expect(resolvePublicAuditV2BrowserEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "false" })).toBe(false);
  });

  it("is enabled only by the exact value true", () => {
    expect(resolvePublicAuditV2BrowserEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" })).toBe(true);
  });

  it.each(["TRUE", "1", "", "yes", " true"])("rejects %j before opening resources", (value) => {
    expect(() => resolvePublicAuditV2BrowserEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: value }))
      .toThrow("public_audit_v2_browser_flag_invalid");
  });
});

describe("resolvePublicAuditV2BrowserRejectEnabled", () => {
  it("is disabled by default and when false, and enabled only by the exact value true", () => {
    expect(resolvePublicAuditV2BrowserRejectEnabled({})).toBe(false);
    expect(resolvePublicAuditV2BrowserRejectEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2BrowserRejectEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED: "true" })).toBe(true);
  });

  it.each(["TRUE", "1", "", "yes", " true"])("rejects %j with its own closed code", (value) => {
    expect(() => resolvePublicAuditV2BrowserRejectEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED: value }))
      .toThrow("public_audit_v2_browser_reject_flag_invalid");
  });
});


describe("resolvePublicAuditV2BrowserCookielessEnabled", () => {
  it("is disabled by default and when false, and enabled only by the exact value true", () => {
    expect(resolvePublicAuditV2BrowserCookielessEnabled({})).toBe(false);
    expect(resolvePublicAuditV2BrowserCookielessEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2BrowserCookielessEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED: "true" })).toBe(true);
  });

  it.each(["TRUE", "1", "", "yes", " true"])("rejects %j with its own closed code", (value) => {
    expect(() => resolvePublicAuditV2BrowserCookielessEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED: value }))
      .toThrow("public_audit_v2_browser_cookieless_flag_invalid");
  });
});

describe("resolvePublicAuditV2BrowserLiOptionsEnabled", () => {
  it("is disabled by default and when false, and enabled only by the exact value true", () => {
    expect(resolvePublicAuditV2BrowserLiOptionsEnabled({})).toBe(false);
    expect(resolvePublicAuditV2BrowserLiOptionsEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2BrowserLiOptionsEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED: "true" })).toBe(true);
  });

  it.each(["TRUE", "1", "", "yes", " true"])("rejects %j with its own closed code", (value) => {
    expect(() => resolvePublicAuditV2BrowserLiOptionsEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED: value }))
      .toThrow("public_audit_v2_browser_li_options_flag_invalid");
  });
});

describe("resolvePublicAuditV2BrowserPerformanceEnabled", () => {
  it("is disabled by default and when false, and enabled only by the exact value true", () => {
    expect(resolvePublicAuditV2BrowserPerformanceEnabled({})).toBe(false);
    expect(resolvePublicAuditV2BrowserPerformanceEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2BrowserPerformanceEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED: "true" })).toBe(true);
  });

  it.each(["TRUE", "1", "", "yes", " true"])("rejects %j with its own closed code", (value) => {
    expect(() => resolvePublicAuditV2BrowserPerformanceEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED: value }))
      .toThrow("public_audit_v2_browser_performance_flag_invalid");
  });
});

describe("resolvePublicAuditV2ConsentStageEnabled (T2b, tarea 2)", () => {
  it("is disabled by default and when false, and enabled only by the exact value true", () => {
    expect(resolvePublicAuditV2ConsentStageEnabled({})).toBe(false);
    expect(resolvePublicAuditV2ConsentStageEnabled({ DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2ConsentStageEnabled({ DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED: "true" })).toBe(true);
  });

  it.each(["TRUE", "1", "", "yes"])("rejects %j before opening resources", (value) => {
    expect(() => resolvePublicAuditV2ConsentStageEnabled({ DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED: value }))
      .toThrow("public_audit_v2_consent_stage_flag_invalid");
  });
});

describe("resolvePublicAuditV2CookiePolicyReadEnabled (T2b, tarea 3b-5a)", () => {
  it("is disabled by default and when false, and enabled only by the exact value true", () => {
    expect(resolvePublicAuditV2CookiePolicyReadEnabled({})).toBe(false);
    expect(resolvePublicAuditV2CookiePolicyReadEnabled({ DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2CookiePolicyReadEnabled({ DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED: "true" })).toBe(true);
  });

  it.each(["TRUE", "1", "", "yes"])("aborts startup on %j", (value) => {
    expect(() => resolvePublicAuditV2CookiePolicyReadEnabled({ DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED: value }))
      .toThrow("public_audit_v2_cookie_policy_read_flag_invalid");
  });
});
