import { describe, expect, it, vi } from "vitest";
import type { Page, Request } from "playwright";
import { PrivacyRequestTimeline, type PrivacyRequestPhase } from "./privacy-request-timeline.js";
import { recognizeTrackerRequests } from "./privacy-tracker-request-recognition.js";

describe("PrivacyRequestTimeline", () => {
  it("records request phases and only cookie names while redacting URL identifiers", async () => {
    const harness = attachTimeline();
    const request = makeRequest("https://user:secret@example.com/account/123456?email=user@example.com#private", {
      cookie: "session_id=secret; preferences=private",
    });

    harness.emit("request", request);
    harness.timeline.setPhase("after_choice");
    harness.emit("response", {
      request: () => request,
      status: () => 204,
      headersArray: () => Promise.resolve([
        { name: "Set-Cookie", value: "quota=secret; Secure" },
        { name: "set-cookie", value: "theme=private; SameSite=Strict" },
        { name: "content-type", value: "text/html" },
      ]),
    });
    harness.timeline.setPhase("after_reload");
    harness.emit("requestfinished", request);

    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.complete).toBe(true);
    expect(snapshot.events).toEqual([expect.objectContaining({
      phaseAtStart: "before_choice",
      responsePhase: "after_choice",
      phaseAtCompletion: "after_reload",
      url: "https://example.com/account/:redacted",
      hostname: "example.com",
      method: "GET",
      resourceType: "document",
      responseStatus: 204,
      sentCookieNames: ["session_id", "preferences"],
      receivedCookieNames: ["quota", "theme"],
      failed: false,
    })]);
    expect(JSON.stringify(snapshot)).not.toContain("secret");
    expect(JSON.stringify(snapshot)).not.toContain("private");
    expect(JSON.stringify(snapshot)).not.toContain("user@example.com");
  });

  it("captures sanitized response metadata without retaining header values or redirect paths", async () => {
    const harness = attachTimeline();
    const request = makeRequest("https://example.com/start", {});
    harness.emit("request", request);
    harness.emit("response", {
      request: () => request,
      status: () => 302,
      headersArray: () => Promise.resolve([
        { name: "Content-Type", value: "application/json; charset=utf-8" },
        { name: "Content-Length", value: "4096" },
        { name: "Location", value: "https://collector.example.net/pixel?email=private@example.com" },
        { name: "X-Private-Token", value: "secret-token" },
      ]),
    });

    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events[0]).toMatchObject({
      responseStatus: 302,
      responseContentType: "application/json",
      responseContentLength: 4096,
      redirectToHostname: "collector.example.net",
    });
    expect(JSON.stringify(snapshot)).not.toContain("secret-token");
    expect(JSON.stringify(snapshot)).not.toContain("private@example.com");
    expect(JSON.stringify(snapshot)).not.toContain("/pixel");
  });

  it("captures request content metadata without reading or retaining a synthetic payload", async () => {
    const harness = attachTimeline();
    const request = makeRequest("https://example.com/submit?email=private@example.com", {
      "content-type": "Application/JSON; charset=utf-8",
      "content-length": "123",
      authorization: "secret-header-value",
    }, "POST");
    harness.emit("request", request);

    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events[0]).toMatchObject({
      requestContentType: "application/json",
      requestDeclaredContentLength: 123,
    });
    expect(request.postDataBuffer).not.toHaveBeenCalled();
    expect(JSON.stringify(snapshot)).not.toContain("secret-header-value");
    expect(JSON.stringify(snapshot)).not.toContain("private@example.com");
    expect(JSON.stringify(snapshot)).not.toContain("synthetic-body-secret");
  });

  it("leaves malformed or unsafe request content metadata unavailable", async () => {
    const harness = attachTimeline();
    const request = makeRequest("https://example.com/submit", {
      "content-type": "application/json\nset-cookie: secret",
      "content-length": "9007199254740992",
    }, "POST");
    harness.emit("request", request);

    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events[0]).toMatchObject({
      requestContentType: null,
      requestDeclaredContentLength: null,
    });
  });

  it("leaves malformed response metadata unavailable", async () => {
    const harness = attachTimeline();
    const request = makeRequest("https://example.com/", {});
    harness.emit("request", request);
    harness.emit("response", {
      request: () => request,
      status: () => 200,
      headersArray: () => Promise.resolve([
        { name: "content-type", value: "not a mime type" },
        { name: "content-length", value: "1e9" },
        { name: "location", value: "javascript:alert(1)" },
      ]),
    });

    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events[0]).toMatchObject({
      responseStatus: 200,
      responseContentType: null,
      responseContentLength: null,
      redirectToHostname: null,
    });
  });

  it("links an absolute cross-host redirect to the request Chromium actually followed", async () => {
    const harness = attachTimeline();
    const first = makeRequest("https://example.com/start", {});
    harness.emit("request", first);
    harness.emit("response", {
      request: () => first,
      status: () => 302,
      headersArray: () => Promise.resolve([
        { name: "location", value: "https://www.example.net/landing?token=secret" },
      ]),
    });
    const followed = makeRequest("https://www.example.net/landing?token=secret", {}, "GET", "document", first);
    harness.emit("request", followed);
    harness.emit("response", {
      request: () => followed,
      status: () => 200,
      headersArray: () => Promise.resolve([]),
    });

    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events).toMatchObject([
      { responseStatus: 302, redirectToHostname: "www.example.net" },
      { hostname: "www.example.net", redirectedFromHostname: "example.com", responseStatus: 200 },
    ]);
    expect(JSON.stringify(snapshot.events[0])).not.toContain("/landing");
    expect(JSON.stringify(snapshot)).not.toContain("token=secret");
  });

  it("resolves relative Location against the responding URL", async () => {
    const harness = attachTimeline();
    const first = makeRequest("https://example.com/start?private=value", {});
    harness.emit("request", first);
    harness.emit("response", {
      request: () => first,
      status: () => 301,
      headersArray: () => Promise.resolve([{ name: "location", value: "/landing?token=secret" }]),
    });
    const followed = makeRequest("https://example.com/landing?token=secret", {}, "GET", "document", first);
    harness.emit("request", followed);

    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events).toMatchObject([
      { redirectToHostname: "example.com" },
      { redirectedFromHostname: "example.com" },
    ]);
    expect(JSON.stringify(snapshot)).not.toContain("private=value");
    expect(JSON.stringify(snapshot)).not.toContain("token=secret");
  });

  it("marks blocked and failed requests and ignores unsafe URLs", async () => {
    const harness = attachTimeline();
    const request = makeRequest("https://example.com/path", {});
    harness.timeline.markBlocked(request);
    harness.emit("request", request);
    harness.emit("requestfailed", request);
    harness.emit("request", makeRequest("file:///etc/passwd", {}));
    harness.emit("request", makeRequest("not a URL", {}));

    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events).toEqual([expect.objectContaining({ blockedByAudit: true, failed: true })]);
  });

  it("bounds request and cookie evidence and marks the snapshot incomplete", async () => {
    const harness = attachTimeline();
    const request = makeRequest("https://example.com/", {
      cookie: "one=x; two=x; three=x; four=x",
    });
    harness.emit("request", request);
    harness.emit("response", {
      request: () => request,
      status: () => 200,
      headersArray: () => Promise.resolve([
        { name: "set-cookie", value: "one=x" },
        { name: "set-cookie", value: "two=x" },
        { name: "set-cookie", value: "three=x" },
        { name: "set-cookie", value: "four=x" },
      ]),
    });
    for (let index = 0; index < 350; index += 1) {
      harness.emit("request", makeRequest(`https://example.com/${index}`, {}));
    }
    harness.timeline.setPhase("after_reload");
    harness.emit("request", makeRequest("https://region1.google-analytics.com/g/collect", {}));
    for (let index = 0; index < 51; index += 1) harness.emit("request", makeRequest(`https://example.com/later-${index}`, {}));

    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events).toHaveLength(400);
    expect(snapshot.complete).toBe(false);
    expect(snapshot.events).toContainEqual(expect.objectContaining({
      hostname: "region1.google-analytics.com",
      phaseAtStart: "after_reload",
    }));
    expect(snapshot.events[0]).toMatchObject({
      sentCookieNames: ["one", "two", "three"],
      receivedCookieNames: ["one", "two", "three"],
    });
  });

  it("uses safe fallbacks for malformed methods and resource types and catches header failures", async () => {
    const harness = attachTimeline();
    const request = makeRequest("https://example.com/", {}, "invalid method", "IMAGE/PNG");
    harness.emit("request", request);
    harness.emit("response", {
      request: () => request,
      status: () => 200,
      headersArray: () => Promise.reject(new Error("headers unavailable")),
    });
    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events[0]).toMatchObject({
      method: "OTHER",
      resourceType: "other",
      responseStatus: 200,
      responseContentType: null,
      responseContentLength: null,
      redirectToHostname: null,
      receivedCookieNames: [],
    });
    expect(snapshot.complete).toBe(true);
  });

  it("omits tracker parameter evidence while the capture flag is off (default)", async () => {
    const harness = attachTimeline();
    harness.emit("request", makeRequest("https://data.adobedc.net/b/ss/rsid/1/x?mid=abc123", {}));
    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events[0]).not.toHaveProperty("trackerQueryParams");
  });

  it("records only allowlisted parameter names with values when the capture flag is on", async () => {
    const harness = attachTimeline({ trackerCapture: true });
    harness.emit("request", makeRequest("https://data.adobedc.net/b/ss/rsid/1/x?mid=abc123&aid=&email=user@example.com", {}));
    const snapshot = await harness.timeline.snapshot();
    expect(snapshot.events[0]).toMatchObject({ trackerQueryParams: ["mid"], url: "https://data.adobedc.net/b/ss/rsid/1/x" });
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain("abc123");
    expect(serialized).not.toContain("user@example.com");
  });

  it("runs captured evidence through the contract and the approved rules end to end", async () => {
    const harness = attachTimeline({ trackerCapture: true });
    harness.emit("request", makeRequest("https://c.bing.com/c.gif?vid=visitor-secret&Red3=1", {}));
    harness.emit("request", makeRequest("https://data.adobedc.net/b/ss/rsid/1/x?mid=ecid-secret", {}));
    harness.emit("request", makeRequest("https://example.com/plain?vid=ignored", {}));
    const { events } = await harness.timeline.snapshot();
    const recognitions = recognizeTrackerRequests(events, { enabled: true });
    expect(recognitions.map((item) => item.hostname)).toEqual(["c.bing.com", "data.adobedc.net"]);
    expect(recognitions[0]?.microsoftAds).toMatchObject({ confidence: "high" });
    expect(recognitions[1]?.adobeAnalytics).toMatchObject({ status: "confirmed", identifierTypes: ["ecid"] });
    const serialized = JSON.stringify(recognitions);
    expect(serialized).not.toContain("visitor-secret");
    expect(serialized).not.toContain("ecid-secret");
  });

  it("records an explicit phase timestamp and rejects unsupported phase values at compile time", () => {
    const timeline = new PrivacyRequestTimeline();
    const phase: PrivacyRequestPhase = "after_policy_link";
    expect(timeline.setPhase(phase)).toBeGreaterThanOrEqual(0);
    expect(timeline.elapsed()).toBeGreaterThanOrEqual(0);
  });
});

function attachTimeline(options: { trackerCapture?: boolean } = {}) {
  const timeline = new PrivacyRequestTimeline(options);
  const listeners = new Map<string, ((value: never) => void)[]>();
  const page = {
    on: (event: string, listener: (value: never) => void) => {
      const entries = listeners.get(event) ?? [];
      entries.push(listener);
      listeners.set(event, entries);
    },
  } as unknown as Page;
  timeline.attach(page);
  return {
    timeline,
    emit: (event: string, value: unknown) => {
      for (const listener of listeners.get(event) ?? []) listener(value as never);
    },
  };
}

function makeRequest(
  url: string,
  headers: Record<string, string>,
  method = "GET",
  resourceType = "document",
  redirectedFrom: Request | null = null,
): Request {
  return {
    url: () => url,
    redirectedFrom: () => redirectedFrom,
    allHeaders: vi.fn().mockResolvedValue(headers),
    postDataBuffer: vi.fn().mockResolvedValue(Buffer.from("synthetic-body-secret")),
    method: () => method,
    resourceType: () => resourceType,
  } as unknown as Request;
}
