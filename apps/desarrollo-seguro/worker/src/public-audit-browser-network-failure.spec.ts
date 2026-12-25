import { describe, expect, it } from "vitest";
import { browserNetworkFailureCauseOf } from "./public-audit-browser-network-failure.js";

describe("browserNetworkFailureCauseOf", () => {
  it.each([
    ["ERR_NETWORK_CHANGED", "network_changed"],
    ["ERR_INTERNET_DISCONNECTED", "internet_disconnected"],
    ["ERR_ADDRESS_UNREACHABLE", "address_unreachable"],
    ["ERR_NETWORK_IO_SUSPENDED", "network_suspended"],
    ["ERR_NETWORK_ACCESS_DENIED", "network_access_denied"],
    ["ERR_NAME_NOT_RESOLVED", "dns_failed"],
    ["ERR_NAME_RESOLUTION_FAILED", "dns_failed"],
    ["ERR_PROXY_CONNECTION_FAILED", "proxy_failed"],
    ["ERR_TUNNEL_CONNECTION_FAILED", "proxy_failed"],
    ["ERR_CONNECTION_REFUSED", "connection_refused"],
    ["ERR_CONNECTION_RESET", "connection_reset"],
    ["ERR_CONNECTION_CLOSED", "connection_closed"],
    ["ERR_CONNECTION_TIMED_OUT", "connection_timed_out"],
    ["ERR_EMPTY_RESPONSE", "empty_response"],
    ["ERR_CERT_AUTHORITY_INVALID", "tls_failed"],
    ["ERR_SSL_PROTOCOL_ERROR", "tls_failed"],
    ["ERR_BLOCKED_BY_CLIENT", "blocked"],
    ["ERR_ABORTED", "aborted"],
    ["ERR_UNRECOGNIZED_FIXTURE", "other"],
  ])("reduces net::%s to the closed cause %s", (code, cause) => {
    expect(browserNetworkFailureCauseOf(new Error(`page.goto: net::${code} at https://example.org/?token=x`))).toBe(cause);
    expect(browserNetworkFailureCauseOf(`net::${code}`)).toBe(cause);
  });

  it("returns null without a browser network error", () => {
    expect(browserNetworkFailureCauseOf(new Error("Page crashed"))).toBeNull();
    expect(browserNetworkFailureCauseOf({ message: "net::ERR_NETWORK_CHANGED" })).toBeNull();
    expect(browserNetworkFailureCauseOf(undefined)).toBeNull();
  });
});
