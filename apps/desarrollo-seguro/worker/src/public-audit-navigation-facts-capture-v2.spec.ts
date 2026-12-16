import { describe, expect, it } from "vitest";
import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import { chromium } from "playwright";
import {
  PublicAuditNavigationFactsCaptureV2,
  parsePublicAuditNavigationFactsV2,
  type PublicAuditNavigationCdpSessionV2,
} from "./public-audit-navigation-facts-capture-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  requestedHostname: "example.org",
  branch: "reject" as const,
  phase: "before_consent" as const,
  checkpoint: "initial" as const,
};

describe("public audit navigation facts capture v2", () => {
  it("keeps top-level request, redirect destination and script navigation while excluding iframe and raw URLs", async () => {
    const cdp = new FakeCdp();
    let tick = 0;
    const capture = new PublicAuditNavigationFactsCaptureV2({
      ...identity, session: cdp, now: () => new Date(Date.parse("2026-12-11T10:00:00.000Z") + tick++),
    });
    await capture.start();
    cdp.emit("Network.requestWillBeSent", request({ requestId: "frame-request", frameId: "iframe", loaderId: "frame-loader",
      url: "https://tracker.example.net/frame?secret=raw" }));
    cdp.emit("Network.requestWillBeSent", request({ requestId: "top-request", frameId: "main-frame", loaderId: "loader-1",
      url: "https://example.org/start?secret=raw" }));
    cdp.emit("Network.requestWillBeSent", request({ requestId: "top-request", frameId: "main-frame", loaderId: "loader-1",
      url: "https://cdn.example.net/landing?secret=raw", redirectResponse: { status: 302 } }));
    cdp.emit("Network.responseReceived", response({ requestId: "top-request", frameId: "main-frame", status: 200 }));
    cdp.emit("Network.requestWillBeSent", request({ requestId: "script-request", frameId: "main-frame", loaderId: "loader-2",
      url: "https://example.org/script-target?secret=raw", initiator: { type: "script" } }));
    cdp.emit("Network.responseReceived", response({ requestId: "script-request", frameId: "main-frame", status: 404 }));

    const result = await capture.close();
    expect(result.coverage).toEqual([{ ...pickAttribution(), status: "complete", causeCode: null }]);
    expect(result.events).toMatchObject([
      { kind: "requested_document", sequence: 1, statusCode: 302, toHostname: null },
      { kind: "http_redirect", sequence: 2, sourceSequence: 1, destinationSequence: 2,
        fromHostname: "example.org", toHostname: "cdn.example.net", statusCode: 302,
        destinationStatusCode: 200 },
      { kind: "document_navigation", sequence: 3, fromHostname: "cdn.example.net", toHostname: "example.org",
        statusCode: 404, initiatorType: "script", sourceSequence: 2, destinationSequence: 3 },
    ]);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("secret");
    expect(serialized).not.toContain("loader-1");
    expect(serialized).not.toContain("top-request");
    expect(serialized).not.toContain("iframe");
    const invalidLink = structuredClone(result);
    const redirect = invalidLink.events.find((event) => event.kind === "http_redirect");
    if (!redirect || redirect.kind !== "http_redirect") throw new Error("fixture_redirect_missing");
    redirect.sourceSequence = 99;
    expect(() => parsePublicAuditNavigationFactsV2(invalidLink)).toThrow("public_audit_navigation_facts_v2_invalid");
  });

  it("marks ambiguous correlation and missing redirect destination response incomplete", async () => {
    const cdp = new FakeCdp();
    const capture = new PublicAuditNavigationFactsCaptureV2({ ...identity, session: cdp });
    await capture.start();
    cdp.emit("Network.requestWillBeSent", request({ requestId: "same-id", frameId: "main-frame", loaderId: "loader-1",
      url: "https://example.org/start" }));
    cdp.emit("Network.requestWillBeSent", request({ requestId: "same-id", frameId: "main-frame", loaderId: "loader-1",
      url: "https://cdn.example.net/target", redirectResponse: { status: 301 } }));
    const result = await capture.close();
    expect(result.coverage[0]).toMatchObject({ status: "incomplete", causeCode: "capture_observation_incomplete" });
    expect(result.events.find((event) => event.kind === "http_redirect"))
      .toMatchObject({ statusCode: 301, destinationStatusCode: null, destinationObservedAt: null });
  });

  it("captures a real Chromium redirect, iframe exclusion and script navigation", async () => {
    let iframeRequestObserved = false;
    const server = createServer((request, response) => {
      const path = new URL(request.url ?? "/", "http://localhost").pathname;
      if (path === "/redirect") { response.writeHead(302, { location: "/landing" }); response.end(); return; }
      if (path === "/iframe") {
        iframeRequestObserved = true;
        response.writeHead(200, { "content-type": "text/html" }); response.end("<body>frame</body>"); return;
      }
      if (path === "/asset.js") { response.writeHead(200, { "content-type": "text/javascript" }); response.end("window.assetLoaded=true"); return; }
      if (path === "/landing") {
        response.writeHead(200, { "content-type": "text/html" });
        const address = server.address();
        if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
        response.end(`<iframe src='http://tracker.example.net:${address.port}/iframe'></iframe><script src='/asset.js'></script><script>setTimeout(()=>location.assign('/js'),100)</script>`);
        return;
      }
      response.writeHead(path === "/js" ? 404 : 200, { "content-type": "text/html" });
      response.end("<body>done</body>");
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
      browser = await chromium.launch({ headless: true,
        args: ["--host-resolver-rules=MAP example.org 127.0.0.1, MAP tracker.example.net 127.0.0.1"] });
      const page = await browser.newPage();
      const cdp = await page.context().newCDPSession(page);
      const capture = new PublicAuditNavigationFactsCaptureV2({
        ...identity, phase: "rejected", checkpoint: "after_action", session: cdp,
      });
      await capture.start();
      await page.goto(`http://example.org:${address.port}/redirect?private=do-not-retain`);
      await page.waitForTimeout(500);
      const result = await capture.close();
      expect(result.coverage[0]).toMatchObject({ status: "complete", causeCode: null });
      expect(result.events.map(({ kind }) => kind)).toEqual([
        "requested_document", "http_redirect", "document_navigation",
      ]);
      expect(result.events[1]).toMatchObject({ statusCode: 302, toHostname: "example.org", destinationStatusCode: 200 });
      expect(result.events[2]).toMatchObject({ initiatorType: "script", statusCode: 404 });
      expect(iframeRequestObserved).toBe(true);
      const output = JSON.stringify(result);
      expect(output).not.toContain("private");
      expect(output).not.toContain("/redirect");
      expect(output).not.toContain("/landing");
      expect(output).not.toContain("tracker.example.net");
      await cdp.detach();
    } finally {
      await browser?.close().catch(() => undefined);
      if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 30_000);

  it("marks a requested-host mismatch incomplete without retaining the unexpected destination", async () => {
    const cdp = new FakeCdp();
    const capture = new PublicAuditNavigationFactsCaptureV2({ ...identity, session: cdp });
    await capture.start();
    cdp.emit("Network.requestWillBeSent", request({ requestId: "wrong-host", frameId: "main-frame", loaderId: "loader-1",
      url: "https://unexpected.example.net/path?token=secret" }));
    const result = await capture.close();
    expect(result.coverage[0]).toMatchObject({ status: "incomplete", causeCode: "capture_observation_incomplete" });
    expect(result.events).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("unexpected.example.net");
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("validates combined attribution streams with local sequences starting at one", async () => {
    const reject = await completedStream({ branch: "reject", phase: "before_consent", checkpoint: "initial" });
    const accepted = await completedStream({ branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" });
    const combined = parsePublicAuditNavigationFactsV2({
      ...reject,
      coverage: [...reject.coverage, ...accepted.coverage],
      events: [...reject.events, ...accepted.events],
    });
    expect(combined.events.map(({ sequence }) => sequence)).toEqual([1, 1]);

    const httpBaseline = structuredClone(combined);
    const baselineRequest = httpBaseline.events.find((event) =>
      event.phase === "before_consent" && event.kind === "requested_document");
    if (!baselineRequest || baselineRequest.kind !== "requested_document") throw new Error("fixture_baseline_missing");
    baselineRequest.fromScheme = "http";
    expect(() => parsePublicAuditNavigationFactsV2(httpBaseline)).toThrow("public_audit_navigation_facts_v2_invalid");
  });
});

class FakeCdp extends EventEmitter implements PublicAuditNavigationCdpSessionV2 {
  async send(method: string): Promise<unknown> {
    if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "main-frame", loaderId: "initial-loader" } } };
    return {};
  }
}

function request(overrides: {
  requestId: string; frameId: string; loaderId: string; url: string;
  redirectResponse?: { status: number }; initiator?: { type: string };
}) {
  return {
    requestId: overrides.requestId, frameId: overrides.frameId, loaderId: overrides.loaderId,
    type: "Document", request: { url: overrides.url }, initiator: overrides.initiator ?? { type: "other" },
    ...(overrides.redirectResponse ? { redirectResponse: overrides.redirectResponse } : {}),
  };
}

function response(overrides: { requestId: string; frameId: string; status: number }) {
  return { requestId: overrides.requestId, frameId: overrides.frameId, type: "Document", response: { status: overrides.status } };
}

function pickAttribution() {
  return { branch: identity.branch, phase: identity.phase, checkpoint: identity.checkpoint };
}

async function completedStream(attribution: {
  branch: "reject" | "accept_withdraw";
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  checkpoint: "initial" | "after_action" | "after_reload";
}) {
  const cdp = new FakeCdp();
  const capture = new PublicAuditNavigationFactsCaptureV2({ ...identity, ...attribution, session: cdp });
  await capture.start();
  cdp.emit("Network.requestWillBeSent", request({ requestId: `request-${attribution.phase}`, frameId: "main-frame",
    loaderId: `loader-${attribution.phase}`, url: "https://example.org/page?secret=raw" }));
  cdp.emit("Network.responseReceived", response({ requestId: `request-${attribution.phase}`,
    frameId: "main-frame", status: 200 }));
  return capture.close();
}
