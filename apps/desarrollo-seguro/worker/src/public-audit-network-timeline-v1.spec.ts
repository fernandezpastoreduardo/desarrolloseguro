import { describe, expect, it } from "vitest";
import { PublicAuditNetworkTimelineV1, type PublicAuditNetworkPhaseV1 } from "./public-audit-network-timeline-v1.js";

describe("public audit network timeline v1", () => {
  it("retains only normalized host, safe metadata, and cookie names across phases", async () => {
    const timeline = createTimeline();
    await timeline.recordRequest({
      requestId: "request-1",
      url: "https://example.org/account/123?email=private@example.org#fragment",
      method: "get",
      resourceType: "document",
      headers: [{ name: "Cookie", value: "session=secret; preferences=private" }],
    });
    timeline.setPhase("accepted");
    await timeline.recordResponse({
      requestId: "request-1",
      statusCode: 200,
      headers: Promise.resolve([
        { name: "content-type", value: "text/html; charset=utf-8" },
        { name: "content-length", value: "1234" },
        { name: "set-cookie", value: "choice=private; Secure" },
        { name: "x-private-token", value: "header-secret" },
      ]),
    });
    timeline.recordCompletion("request-1", false);

    const snapshot = await timeline.snapshot();
    expect(snapshot.complete).toBe(true);
    expect(snapshot.events[0]).toMatchObject({
      phaseAtStart: "before_consent",
      responsePhase: "accepted",
      phaseAtCompletion: "accepted",
      hostname: "example.org",
      scheme: "https",
      method: "GET",
      resourceType: "document",
      requestCookieNames: ["session", "preferences"],
      responseStatus: 200,
      responseContentType: "text/html",
      responseContentLength: 1234,
      responseCookieNames: ["choice"],
      securityHeaders: { hsts: false, nosniff: false, frameProtection: false, referrerPolicy: false, csp: false },
      failed: false,
    });
    expect(JSON.stringify(snapshot)).not.toMatch(/secret|private|account|email|x-private-token/iu);
  });

  it("links redirects only after Chromium provides the next request", async () => {
    const timeline = createTimeline();
    await timeline.recordRequest(request("redirect-1", "https://example.org/start?secret=1"));
    await timeline.recordResponse({
      requestId: "redirect-1",
      statusCode: 302,
      headers: [{ name: "location", value: "https://cdn.example.net/landing?token=private" }],
    });
    await timeline.recordRequest({ ...request("redirect-2", "https://cdn.example.net/landing?token=private"), redirectedFromRequestId: "redirect-1" });

    const snapshot = await timeline.snapshot();
    expect(snapshot.events).toMatchObject([
      { responseStatus: 302, redirectToHostname: "cdn.example.net", redirectToScheme: "https", redirectFollowed: true },
      { hostname: "cdn.example.net", scheme: "https", redirectedFromHostname: "example.org" },
    ]);
    expect(JSON.stringify(snapshot)).not.toMatch(/\/start|\/landing|token=|secret|private/iu);
  });

  it("keeps an unlinked redirect declared but never marks it followed", async () => {
    const timeline = createTimeline();
    await timeline.recordRequest(request("redirect-1", "https://example.org/"));
    await timeline.recordResponse({
      requestId: "redirect-1",
      statusCode: 301,
      headers: [{ name: "location", value: "../new-home" }],
    });

    await expect(timeline.snapshot()).resolves.toMatchObject({
      events: [{ redirectToHostname: "example.org", redirectFollowed: false }],
    });
  });

  it.each([
    { headers: [{ name: "content-type", value: "not a mime type" }, { name: "content-length", value: "1e9" }] },
    { headers: [{ name: "location", value: "javascript:alert(1)" }] },
  ])("leaves malformed header projections unavailable", async (headers) => {
    const timeline = createTimeline();
    await timeline.recordRequest(request("request-1", "https://example.org/"));
    await timeline.recordResponse({ requestId: "request-1", statusCode: 200, headers: headers.headers });

    const snapshot = await timeline.snapshot();
    expect(snapshot.events[0]).toMatchObject({ responseStatus: 200, responseContentType: null, responseContentLength: null, redirectToHostname: null });
  });

  it("preserves status while marking an asynchronous header read failure incomplete", async () => {
    const timeline = createTimeline();
    await timeline.recordRequest(request("request-1", "https://example.org/"));
    await timeline.recordResponse({ requestId: "request-1", statusCode: 204, headers: Promise.reject(new Error("header-secret")) });

    const snapshot = await timeline.snapshot();
    expect(snapshot.complete).toBe(false);
    expect(snapshot.events[0]).toMatchObject({ responseStatus: 204, responseContentType: null });
    expect(JSON.stringify(snapshot)).not.toContain("header-secret");
  });

  it("returns an incomplete snapshot when asynchronous header metadata times out", async () => {
    const timeline = createTimeline({ timeoutMs: 5 });
    await timeline.recordRequest({
      ...request("request-1", "https://example.org/"),
      headers: new Promise<readonly { name: string; value: string }[]>(() => undefined),
    });

    await expect(timeline.snapshot()).resolves.toMatchObject({
      complete: false,
      causeCode: "network_metadata_unavailable",
    });
  });

  it("marks event order errors instead of fabricating a followed redirect", async () => {
    const timeline = createTimeline();
    await timeline.recordRequest({ ...request("redirect-2", "https://next.example.net/"), redirectedFromRequestId: "missing" });

    const snapshot = await timeline.snapshot();
    expect(snapshot.complete).toBe(false);
    expect(snapshot.events[0]?.redirectedFromHostname).toBeNull();
  });

  it("bounds requests and cookie names across all phases", async () => {
    const timeline = createTimeline({ maxRequests: 2 });
    await timeline.recordRequest({
      ...request("request-1", "https://example.org/"),
      headers: [{ name: "cookie", value: "one=1; two=2; three=3; four=4" }],
    });
    timeline.setPhase("rejected");
    await timeline.recordRequest(request("request-2", "https://example.org/"));
    timeline.setPhase("accepted");
    await timeline.recordRequest(request("request-3", "https://example.org/"));

    const snapshot = await timeline.snapshot();
    expect(snapshot.events).toHaveLength(2);
    expect(snapshot.events[0]?.requestCookieNames).toEqual(["one", "two", "three"]);
    expect(snapshot.complete).toBe(false);
  });

  it("marks failed and audit-blocked requests without retaining their URL", async () => {
    const timeline = createTimeline();
    await timeline.recordRequest(request("request-1", "https://example.org/secret-path"));
    timeline.markBlocked("request-1");
    timeline.recordCompletion("request-1", true);

    const snapshot = await timeline.snapshot();
    expect(snapshot.events[0]).toMatchObject({ blockedByAudit: true, failed: true });
    expect(JSON.stringify(snapshot)).not.toContain("secret-path");
  });
});

function createTimeline(options: { maxRequests?: number; timeoutMs?: number } = {}) {
  let time = 0;
  return new PublicAuditNetworkTimelineV1({
    ...(options.maxRequests === undefined ? {} : { maxRequests: options.maxRequests }),
    ...(options.timeoutMs === undefined ? {} : { pendingTimeoutMs: options.timeoutMs }),
    now: () => time++,
  });
}

function request(requestId: string, url: string, phase?: PublicAuditNetworkPhaseV1) {
  return {
    requestId,
    url,
    method: "GET",
    resourceType: "document",
    ...(phase ? { phase } : {}),
  };
}
