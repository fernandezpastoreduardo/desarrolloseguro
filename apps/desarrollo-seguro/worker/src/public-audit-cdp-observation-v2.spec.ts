import { describe, expect, it } from "vitest";
import { PublicAuditCdpObservationV2, type PublicAuditCdpObservationSessionV2 } from "./public-audit-cdp-observation-v2.js";
import { createPublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";
import type { PublicAuditCdpObservationOptionsV2 } from "./public-audit-cdp-observation-v2.js";

const IDs = {
  analysisId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  requestId: "33333333-3333-4333-8333-333333333333",
};

class FakeSession implements PublicAuditCdpObservationSessionV2 {
  readonly listeners = new Map<string, Set<(payload: unknown) => void>>();
  readonly commands: string[] = [];
  send(method: string): Promise<unknown> {
    this.commands.push(method);
    if (method === "Page.getFrameTree") return Promise.resolve({ frameTree: { frame: { id: "main-frame-secret" } } });
    return Promise.resolve({});
  }
  on(name: string, listener: (payload: unknown) => void): void {
    const listeners = this.listeners.get(name) ?? new Set();
    listeners.add(listener);
    this.listeners.set(name, listeners);
  }
  off(name: string, listener: (payload: unknown) => void): void { this.listeners.get(name)?.delete(listener); }
  emit(name: string, payload: unknown): void { for (const listener of this.listeners.get(name) ?? []) listener(payload); }
}

function makeObserver(session = new FakeSession(), overrides: Partial<PublicAuditCdpObservationOptionsV2> = {}) {
  let time = Date.parse("2026-01-01T00:00:00.000Z");
  let reservedByteCount = 0;
  const rowBudget = overrides.rowBudget ?? createPublicAuditCaptureFactsRowBudgetV2(IDs.analysisId);
  const observer = new PublicAuditCdpObservationV2({
    ...IDs, requestedHostname: "example.com", branch: "reject", phase: "before_consent", checkpoint: "initial",
    session, tlsVerificationEnabled: true, rowBudget,
    reserve: (bytes) => { if (bytes < 1) throw new Error("invalid reserve"); reservedByteCount += bytes; },
    now: () => new Date(time++), ...overrides,
  });
  return { observer, session, rowBudget, get reservedByteCount() { return reservedByteCount; } };
}

function request(requestId: string, url: string, type = "Document", frameId = "main-frame-secret", extra: Record<string, unknown> = {}) {
  return { requestId, frameId, loaderId: "loader-secret", type, request: { url, method: "GET" }, ...extra };
}

function response(requestId: string, status = 200, extra: Record<string, unknown> = {}) {
  return { requestId, response: {
    status, url: "https://example.com/private/path?secret=1", connectionId: 7,
    securityState: "secure", securityDetails: { protocol: "TLS 1.3", sanList: ["example.com"] },
    headers: {
      "strict-transport-security": "max-age=31536000", "x-content-type-options": "nosniff",
      "x-frame-options": "DENY", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'self'",
      "x-canary-secret": "do-not-export",
    }, ...extra,
  } };
}

describe("PublicAuditCdpObservationV2", () => {
  it("captures every resource type and emits only sanitized facts from one listener set", async () => {
    const { observer, session } = makeObserver();
    await observer.start();
    session.emit("Network.requestWillBeSent", request("req-main", "https://example.com/secret?token=raw"));
    session.emit("Network.responseReceived", response("req-main"));
    const types = ["Stylesheet", "Image", "Media", "Font", "Script", "TextTrack", "XHR", "Fetch", "EventSource", "WebSocket", "Manifest", "Other"];
    types.forEach((type, index) => {
      const id = `req-${index}`;
      const scheme = type === "WebSocket" ? "wss" : "https";
      session.emit("Network.requestWillBeSent", request(id, `${scheme}://cdn${index}.example.com/private?secret=1`, type, "iframe-secret"));
      session.emit("Network.responseReceived", response(id, index === 0 ? 404 : index === 1 ? 503 : 200));
    });
    const snapshot = await observer.snapshot();
    expect(snapshot.network.events).toHaveLength(13);
    expect(snapshot.network.events.map(({ resourceType }) => resourceType)).toEqual([
      "document", "stylesheet", "image", "media", "font", "script", "texttrack", "xhr", "fetch", "eventsource", "websocket", "manifest", "other",
    ]);
    expect(snapshot.network.events[0]).toMatchObject({ isMainDocument: true, statusCode: 200, connectionSequence: 1 });
    expect(snapshot.network.events[1]).toMatchObject({ isMainDocument: false, statusCode: 404 });
    expect(snapshot.network.events[2]).toMatchObject({ statusCode: 503 });
    expect(snapshot.tls.facts).toHaveLength(1);
    expect(snapshot.headers).toEqual({ status: "complete", causeCode: null });
    expect(session.listeners.size).toBe(4);
    expect([...session.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true);
    const output = JSON.stringify(snapshot);
    for (const canary of ["secret", "token", "raw", "private", "loader-secret", "main-frame-secret", "do-not-export", "req-main"]) {
      expect(output).not.toContain(canary);
    }
  });

  it("correlates redirect status and destination to the original hop", async () => {
    const { observer, session } = makeObserver();
    await observer.start();
    session.emit("Network.requestWillBeSent", request("redirect-id", "https://example.com/start"));
    session.emit("Network.requestWillBeSent", request("redirect-id", "https://landing.net/final", "Document", "main-frame-secret", {
      redirectResponse: { status: 302 },
    }));
    session.emit("Network.responseReceived", response("redirect-id", 404));
    const snapshot = await observer.snapshot();
    expect(snapshot.network.events).toHaveLength(2);
    expect(snapshot.network.events[0]).toMatchObject({ statusCode: 302, redirect: { toHostname: "landing.net", toScheme: "https", followed: true } });
    expect(snapshot.network.events[1]).toMatchObject({ hostname: "landing.net", statusCode: 404, redirect: null });
    expect(snapshot.navigationFacts.events.map(({ kind }) => kind)).toEqual(["requested_document", "http_redirect"]);
  });

  it("does not claim TLS validity when verification is disabled or evidence is neutral", async () => {
    const { observer, session } = makeObserver(new FakeSession(), { tlsVerificationEnabled: false });
    await observer.start();
    session.emit("Network.requestWillBeSent", request("req-main", "https://example.com/"));
    session.emit("Network.responseReceived", response("req-main"));
    const snapshot = await observer.snapshot();
    expect(snapshot.tls.facts[0]?.certificate).toBe("unknown");
    expect(snapshot.tls.coverage).toMatchObject({ status: "incomplete", causeCode: "tls_validation_failed" });
  });

  it("marks orphan responses incomplete without inventing a correlation", async () => {
    const { observer, session } = makeObserver();
    await observer.start();
    session.emit("Network.responseReceived", response("orphan-id"));
    const snapshot = await observer.snapshot();
    expect(snapshot.network.events).toEqual([]);
    expect(snapshot.network.coverage).toMatchObject({ status: "incomplete", causeCode: "http_metadata_unavailable" });
  });

  it("reserves response updates without consuming additional fact rows", async () => {
    const observed = makeObserver();
    const { observer, session, rowBudget } = observed;
    await observer.start();
    session.emit("Network.requestWillBeSent", request("req-main", "https://example.com/"));
    const beforeResponseBytes = rowBudget.snapshot();
    const bytesBeforeResponse = observed.reservedByteCount;
    session.emit("Network.responseReceived", response("req-main"));
    const afterResponseRows = rowBudget.snapshot();
    const snapshot = await observer.snapshot();
    expect(beforeResponseBytes.rows.network.reject).toBe(1);
    expect(afterResponseRows.rows.network.reject).toBe(1);
    expect(afterResponseRows.navigationEvents).toBe(1);
    expect(afterResponseRows.rows.tls.reject).toBe(1);
    expect(snapshot.network.events[0]?.statusCode).toBe(200);
    expect(observed.reservedByteCount).toBeGreaterThan(bytesBeforeResponse);
  });

  it("marks duplicate response events incomplete instead of overwriting evidence", async () => {
    const { observer, session } = makeObserver();
    await observer.start();
    session.emit("Network.requestWillBeSent", request("req-main", "https://example.com/"));
    session.emit("Network.responseReceived", response("req-main"));
    session.emit("Network.responseReceived", response("req-main", 204));
    const snapshot = await observer.snapshot();
    expect(snapshot.network.coverage).toMatchObject({ status: "incomplete", causeCode: "http_metadata_unavailable" });
    expect(snapshot.network.events[0]?.statusCode).toBe(200);
  });

  it("stops retaining rows at 400 and reports the cap", async () => {
    const { observer, session } = makeObserver();
    await observer.start();
    for (let index = 0; index < 401; index++) {
      session.emit("Network.requestWillBeSent", request(`req-${index}`, `https://example.com/${index}`, "Fetch", "iframe-secret"));
    }
    const snapshot = await observer.snapshot();
    expect(snapshot.network.events).toHaveLength(400);
    expect(snapshot.network.coverage).toMatchObject({ status: "incomplete", causeCode: "capture_budget_exceeded" });
  });

  it("shares network row limits across checkpoint observers in one branch", async () => {
    const rowBudget = createPublicAuditCaptureFactsRowBudgetV2(IDs.analysisId);
    const first = makeObserver(new FakeSession(), { rowBudget });
    await first.observer.start();
    for (let index = 0; index < 400; index += 1) {
      first.session.emit("Network.requestWillBeSent", request(`first-${index}`, `https://example.com/${index}`, "Fetch", "iframe-secret"));
    }
    const firstSnapshot = await first.observer.snapshot();
    expect(firstSnapshot.network.events).toHaveLength(400);

    const second = makeObserver(new FakeSession(), { rowBudget, phase: "rejected", checkpoint: "after_action" });
    await second.observer.start();
    second.session.emit("Network.requestWillBeSent", request("second-1", "https://example.com/next", "Fetch", "iframe-secret"));
    const secondSnapshot = await second.observer.snapshot();
    expect(secondSnapshot.network.events).toEqual([]);
    expect(secondSnapshot.network.coverage).toMatchObject({ status: "incomplete", causeCode: "capture_budget_exceeded" });
    expect(rowBudget.snapshot().rows.network.reject).toBe(400);
  });

  it("marks TLS incomplete when the shared TLS row limit is already exhausted", async () => {
    const rowBudget = createPublicAuditCaptureFactsRowBudgetV2(IDs.analysisId);
    for (let index = 0; index < 400; index += 1) {
      expect(rowBudget.reserveSourceRow("tls", "reject", "before_consent")).toBe(true);
    }
    const { observer, session } = makeObserver(new FakeSession(), {
      rowBudget, phase: "rejected", checkpoint: "after_action",
    });
    await observer.start();
    session.emit("Network.requestWillBeSent", request("tls-request", "https://cdn.example.com/asset.js", "Fetch", "iframe-secret"));
    session.emit("Network.responseReceived", response("tls-request"));
    const snapshot = await observer.snapshot();
    expect(snapshot.network.events).toHaveLength(1);
    expect(snapshot.network.events[0]?.connectionSequence).toBeNull();
    expect(snapshot.tls.facts).toEqual([]);
    expect(snapshot.tls.coverage).toMatchObject({ status: "incomplete", causeCode: "capture_budget_exceeded" });
  });

  it("shares the navigation event limit across branches and checkpoints", async () => {
    const rowBudget = createPublicAuditCaptureFactsRowBudgetV2(IDs.analysisId);
    const first = makeObserver(new FakeSession(), { rowBudget });
    await first.observer.start();
    for (let index = 0; index < 400; index += 1) {
      first.session.emit("Network.requestWillBeSent", request(`document-${index}`, `https://example.com/${index}`));
    }
    expect((await first.observer.snapshot()).navigationFacts.events).toHaveLength(400);

    const second = makeObserver(new FakeSession(), {
      rowBudget, branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial",
    });
    await second.observer.start();
    second.session.emit("Network.requestWillBeSent", request("other-branch-document", "https://example.com/next"));
    const secondSnapshot = await second.observer.snapshot();
    expect(secondSnapshot.navigationFacts.events).toEqual([]);
    expect(secondSnapshot.navigationFacts.coverage[0]).toMatchObject({ status: "incomplete", causeCode: "capture_budget_exceeded" });
    expect(secondSnapshot.network.events).toHaveLength(1);
    expect(rowBudget.snapshot().navigationEvents).toBe(400);
  });

  it("rejects a second terminal snapshot", async () => {
    const { observer } = makeObserver();
    await observer.start();
    await observer.snapshot();
    await expect(observer.snapshot()).rejects.toThrow("public_audit_cdp_observation_v2_state");
  });

  it("fails closed when listener or CDP-domain cleanup fails", async () => {
    const session = new FakeSession();
    const originalOff = session.off.bind(session);
    session.off = () => { throw new Error("cleanup failed"); };
    const { observer } = makeObserver(session);
    await observer.start();
    await expect(observer.snapshot()).rejects.toThrow("public_audit_cdp_observation_cleanup_failed");
    session.off = originalOff;
  });
});
