import { describe, expect, it } from "vitest";
import { navigationCauseOf, NAVIGATION_CAUSE_CODES } from "./public-audit-v2-browser-navigation-cause.js";

function playwrightError(message: string, name = "Error"): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

describe("navigationCauseOf", () => {
  it("publishes a closed code list for the internal diagnostic", () => {
    expect(NAVIGATION_CAUSE_CODES).toContain("navigation_no_response");
    expect(new Set(NAVIGATION_CAUSE_CODES).size).toBe(NAVIGATION_CAUSE_CODES.length);
  });

  it("classifies a Playwright TimeoutError as a timeout without headers, whatever its message says", () => {
    expect(navigationCauseOf(playwrightError("Timeout 30000ms exceeded.", "TimeoutError"))).toBe("navigation_timeout_without_headers");
    expect(navigationCauseOf(playwrightError("net::ERR_NAME_NOT_RESOLVED", "TimeoutError"))).toBe("navigation_timeout_without_headers");
  });

  it.each([
    ["net::ERR_NAME_NOT_RESOLVED at https://example.org/", "navigation_dns_failed"],
    ["net::ERR_NAME_RESOLUTION_FAILED", "navigation_dns_failed"],
    ["net::ERR_PROXY_CONNECTION_FAILED", "navigation_proxy_failed"],
    ["net::ERR_TUNNEL_CONNECTION_FAILED", "navigation_proxy_failed"],
    ["net::ERR_CONNECTION_REFUSED", "navigation_connection_failed"],
    ["net::ERR_CONNECTION_RESET", "navigation_connection_failed"],
    ["net::ERR_ADDRESS_UNREACHABLE", "navigation_connection_failed"],
    ["net::ERR_SOCKET_NOT_CONNECTED", "navigation_connection_failed"],
    ["net::ERR_EMPTY_RESPONSE", "navigation_connection_failed"],
  ])("classifies the browser message %j as %s", (message, code) => {
    expect(navigationCauseOf(playwrightError(message))).toBe(code);
  });

  it("classifies a request blocked by the browser or a response policy as navigation_blocked", () => {
    expect(navigationCauseOf(new Error("page.goto: net::ERR_BLOCKED_BY_CLIENT at https://example.org/"))).toBe("navigation_blocked");
    expect(navigationCauseOf(new Error("page.goto: net::ERR_BLOCKED_BY_RESPONSE at https://example.org/"))).toBe("navigation_blocked");
  });

  it("falls back to navigation_other_error for an unrecognised message", () => {
    expect(navigationCauseOf(playwrightError("net::ERR_CERT_AUTHORITY_INVALID"))).toBe("navigation_other_error");
    expect(navigationCauseOf(playwrightError(""))).toBe("navigation_other_error");
  });

  it("never reads the message of a non-Error value", () => {
    expect(navigationCauseOf("net::ERR_NAME_NOT_RESOLVED")).toBe("navigation_other_error");
    expect(navigationCauseOf({ message: "net::ERR_PROXY_CONNECTION_FAILED" })).toBe("navigation_other_error");
    expect(navigationCauseOf(undefined)).toBe("navigation_other_error");
  });

  it("does not treat a TimeoutError-shaped plain object as a timeout", () => {
    expect(navigationCauseOf({ name: "TimeoutError" })).toBe("navigation_other_error");
  });
});

describe("navigationCauseOf under a host network change", () => {
  it("keeps the network change as its own cause", () => {
    expect(navigationCauseOf(new Error("page.goto: net::ERR_NETWORK_CHANGED at https://example.org/")))
      .toBe("navigation_network_changed");
    expect(NAVIGATION_CAUSE_CODES).toContain("navigation_document_network_changed");
  });
});
