import { describe, expect, it } from "vitest";
import { PublicAuditRequestGateV1 } from "./public-audit-request-gate-v1.js";

describe("public audit request gate v1", () => {
  it("allows read requests and returns only a normalized hostname and safe method", () => {
    const gate = new PublicAuditRequestGateV1();

    expect(gate.inspect({ url: "https://CDN.example.org/assets/app.js?token=secret", method: "get" }))
      .toEqual({ allowed: true, hostname: "cdn.example.org", method: "GET", reason: "allowed_read" });
  });

  it.each([
    ["http://example.org/", "HEAD", "allowed_read"],
    ["https://example.org/", "OPTIONS", "allowed_preflight"],
    ["wss://stream.example.net/socket", "GET", "allowed_read"],
    ["ws://stream.example.net/socket", "GET", "allowed_read"],
  ] as const)("allows bounded network targets %s %s", (url, method, reason) => {
    expect(new PublicAuditRequestGateV1().inspect({ url, method })).toMatchObject({ allowed: true, reason });
  });

  it.each([
    ["https://127.0.0.1/", "GET"],
    ["https://example.org:8443/", "GET"],
    ["ftp://example.org/", "GET"],
    ["https://user:pass@example.org/", "GET"],
    ["https://example.org/#fragment", "GET"],
    ["https://example.org/", "POST"],
    ["https://example.org/", "DELETE"],
  ])("blocks unsafe targets and side-effect methods: %s %s", (url, method) => {
    const decision = new PublicAuditRequestGateV1().inspect({ url, method });

    expect(decision.allowed).toBe(false);
    expect(JSON.stringify(decision)).not.toContain(url);
  });

  it.each([
    { hasBody: true },
    { contentLength: "1" },
    { contentLength: "invalid" },
    { transferEncoding: true },
    { headerNames: ["authorization"] },
    { headerNames: ["Proxy-Authorization"] },
  ])("blocks request bodies and credentials without returning their values: %o", (metadata) => {
    const decision = new PublicAuditRequestGateV1().inspect({
      url: "https://example.org/?credential=secret",
      method: "GET",
      ...metadata,
    });

    expect(decision).toMatchObject({ allowed: false, reason: expect.any(String) });
    expect(JSON.stringify(decision)).not.toContain("secret");
  });

  it("shares a single request budget across redirect and consent phases", () => {
    const gate = new PublicAuditRequestGateV1({ maxRequests: 2 });

    expect(gate.inspect({ url: "https://example.org/", method: "GET" }).allowed).toBe(true);
    expect(gate.inspect({ url: "https://redirected.example.net/", method: "GET" }).allowed).toBe(true);
    expect(gate.inspect({ url: "https://example.org/accepted", method: "GET" })).toEqual({
      allowed: false,
      hostname: null,
      method: "GET",
      reason: "request_budget_exceeded",
    });
    expect(gate.getRequestCount()).toBe(3);
    expect(gate.hasExceededBudget()).toBe(true);
  });

  it("rejects malformed metadata and never echoes URL or arbitrary method strings", () => {
    const decision = new PublicAuditRequestGateV1().inspect({
      url: "https://example.org/private?token=secret",
      method: "GET secret-header=private",
      headerNames: ["bad\nheader"],
    });

    expect(decision).toEqual({ allowed: false, hostname: null, method: "UNKNOWN", reason: "request_metadata_invalid" });
    expect(JSON.stringify(decision)).not.toMatch(/private|secret/iu);
  });
});
