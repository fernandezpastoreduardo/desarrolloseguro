import { describe, expect, it } from "vitest";
import { chromiumFailureCodeOf } from "./public-audit-v2-chromium-error-code.js";

function namedError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

describe("chromiumFailureCodeOf", () => {
  it.each([
    ["a Playwright timeout", namedError("TimeoutError", "Timeout 30000ms exceeded.")],
    ["a closed target", namedError("TargetClosedError", "Target page, context or browser has been closed")],
    ["a crashed page", new Error("Page crashed")],
    ["a network error from the browser", new Error("net::ERR_CONNECTION_RESET at https://example.org/")],
  ])("maps %s to a closed run failure code", (_label, error) => {
    expect(chromiumFailureCodeOf(error)).toMatch(/^chromium_(target_closed|timeout|network_error)$/);
  });

  it("maps the timeout, closed target and network error to their own codes", () => {
    expect(chromiumFailureCodeOf(namedError("TimeoutError", "Timeout"))).toBe("chromium_timeout");
    expect(chromiumFailureCodeOf(namedError("TargetClosedError", "has been closed"))).toBe("chromium_target_closed");
    expect(chromiumFailureCodeOf(new Error("Page crashed"))).toBe("chromium_target_closed");
    expect(chromiumFailureCodeOf(new Error("net::ERR_NAME_NOT_RESOLVED"))).toBe("chromium_network_error");
  });

  it("returns null for an error that is not a known Chromium failure, without copying its message", () => {
    expect(chromiumFailureCodeOf(new Error("usuario@example.org token=secreto"))).toBeNull();
    expect(chromiumFailureCodeOf("texto libre")).toBeNull();
  });
});

describe("chromiumFailureCodeOf under a host network change", () => {
  it("keeps the network change as its own code", () => {
    expect(chromiumFailureCodeOf(new Error("net::ERR_NETWORK_CHANGED at https://example.org/"))).toBe("chromium_network_changed");
  });
});
