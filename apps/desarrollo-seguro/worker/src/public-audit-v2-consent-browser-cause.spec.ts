import { describe, expect, it } from "vitest";
import { consentBrowserCauseOf, CONSENT_BROWSER_CAUSES_V2 } from "./public-audit-v2-consent-browser-cause.js";

describe("consentBrowserCauseOf", () => {
  it.each([
    [["navigation_blocked"], "consent_browser_navigation_blocked"],
    [["navigation_timeout_without_headers"], "consent_browser_timeout"],
    [["setup_timeout"], "consent_browser_timeout"],
    [["navigation_deadline_exceeded"], "consent_browser_timeout"],
    [["navigation_dns_failed"], "consent_browser_network_failed"],
    [["navigation_proxy_failed"], "consent_browser_network_failed"],
    [["navigation_connection_failed"], "consent_browser_network_failed"],
    [["navigation_no_response"], "consent_browser_network_failed"],
    [["navigation_failed", "navigation_other_error"], "consent_browser_other_failure"],
    [["observation_read_failed"], "consent_browser_other_failure"],
  ] as const)("maps %j to its public category", (codes, cause) => {
    expect(consentBrowserCauseOf(codes)).toBe(cause);
  });

  it("applies the fixed precedence blocked, timeout, network, other when several categories appear", () => {
    expect(consentBrowserCauseOf(["navigation_failed", "navigation_dns_failed"])).toBe("consent_browser_network_failed");
    expect(consentBrowserCauseOf(["navigation_dns_failed", "navigation_timeout"])).toBe("consent_browser_timeout");
    expect(consentBrowserCauseOf(["navigation_timeout", "navigation_blocked"])).toBe("consent_browser_navigation_blocked");
  });

  it("returns null without browser failure codes, so the legacy cause applies", () => {
    expect(consentBrowserCauseOf([])).toBeNull();
    expect(consentBrowserCauseOf(["consent_stage_input_invalid", "consent_storage_read_incomplete"])).toBeNull();
    expect(consentBrowserCauseOf(["coordinator_unreachable"])).toBeNull();
  });

  it("publishes a closed list of four categories", () => {
    expect(CONSENT_BROWSER_CAUSES_V2).toEqual([
      "consent_browser_navigation_blocked", "consent_browser_timeout", "consent_browser_network_failed", "consent_browser_other_failure",
    ]);
  });
});

describe("consentBrowserCauseOf when our own network was cut", () => {
  it.each([
    [["navigation_failed", "navigation_network_changed"]],
    [["navigation_failed", "navigation_local_network_down"]],
    [["navigation_timeout", "navigation_local_network_down"]],
    [["navigation_connection_failed", "navigation_network_changed"]],
  ])("publishes no browser category for %j, so the neutral stage cause applies", (codes) => {
    expect(consentBrowserCauseOf(codes)).toBeNull();
  });
});
