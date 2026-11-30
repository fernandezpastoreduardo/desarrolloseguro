import { describe, expect, it } from "vitest";
import { isBrowserProgressMessage } from "./browser-progress-message.js";

describe("isBrowserProgressMessage", () => {
  it.each([
    ["ethics", "running"],
    ["ethics", "complete"],
    ["privacy", "running"],
    ["privacy", "complete"],
    ["security", "running"],
    ["security", "complete"],
    ["performance", "running"],
    ["performance", "complete"],
  ] as const)("accepts %s progress in the %s state", (aspect, state) => {
    const message = { protocolVersion: 1, requestId: "request-1", progressEvent: { aspect, state } };
    expect(isBrowserProgressMessage(message)).toBe(true);
    if (isBrowserProgressMessage(message)) expect(message.progressEvent).toEqual({ aspect, state });
  });

  it("preserves the current string-only and no-length-limit request id behavior", () => {
    expect(isBrowserProgressMessage({
      protocolVersion: 1,
      requestId: "",
      progressEvent: { aspect: "privacy", state: "running" },
    })).toBe(true);
    expect(isBrowserProgressMessage({
      protocolVersion: 1,
      requestId: "x".repeat(16_384),
      progressEvent: { aspect: "privacy", state: "running" },
    })).toBe(true);
    expect(isBrowserProgressMessage({
      protocolVersion: 1.0,
      requestId: "request-1",
      progressEvent: { aspect: ["privacy"], state: "complete" },
    })).toBe(true);
  });

  const malformedMessages: unknown[] = [
    null,
    undefined,
    false,
    1,
    "message",
    [],
    { protocolVersion: "1", requestId: "request-1", progressEvent: { aspect: "privacy", state: "running" } },
    { protocolVersion: 2, requestId: "request-1", progressEvent: { aspect: "privacy", state: "running" } },
    { protocolVersion: 1, requestId: 7, progressEvent: { aspect: "privacy", state: "running" } },
    { protocolVersion: 1, progressEvent: { aspect: "privacy", state: "running" } },
    { protocolVersion: 1, requestId: "request-1", progressEvent: null },
    { protocolVersion: 1, requestId: "request-1", progressEvent: [] },
    { protocolVersion: 1, requestId: "request-1", progressEvent: { aspect: "unknown", state: "running" } },
    { protocolVersion: 1, requestId: "request-1", progressEvent: { aspect: "privacy", state: "pending" } },
  ];

  it.each(malformedMessages)("rejects malformed or out-of-allowlist messages", (message) => {
    expect(isBrowserProgressMessage(message)).toBe(false);
  });
});
