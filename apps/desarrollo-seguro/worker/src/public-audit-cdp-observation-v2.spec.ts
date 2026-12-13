import { describe, expect, it, vi } from "vitest";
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
  beforeSend: ((method: string) => void) | null = null;
  send(method: string): Promise<unknown> {
    this.commands.push(method);
    this.beforeSend?.(method);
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
  const reservations: number[] = [];
  const rowBudget = overrides.rowBudget ?? createPublicAuditCaptureFactsRowBudgetV2(IDs.analysisId);
  const observer = new PublicAuditCdpObservationV2({
    ...IDs, requestedHostname: "example.com", branch: "reject", phase: "before_consent", checkpoint: "initial",
    session, tlsVerificationEnabled: true, rowBudget,
    reserve: (bytes) => { if (bytes < 1) throw new Error("invalid reserve"); reservations.push(bytes); reservedByteCount += bytes; },
    now: () => new Date(time++), ...overrides,
  });
  return { observer, session, rowBudget, reservations, get reservedByteCount() { return reservedByteCount; } };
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
  it("rejects malformed raw methods without retaining or exposing them", async () => {
    const { observer, session } = makeObserver();
    await observer.start();
    session.emit("Network.requestWillBeSent", request("post-request", "https://example.com/submit", "XHR", "frame", {
      request: { url: "https://example.com/submit", method: "POST /secret?token=hidden" },
    }));
    const snapshot = await observer.snapshot();
    expect(snapshot.network.coverage).toMatchObject({ status: "incomplete", causeCode: "http_metadata_unavailable" });
    expect(JSON.stringify(snapshot)).not.toContain("/secret");
    expect(JSON.stringify(snapshot)).not.toContain("token=hidden");
  });

  it("maps an unregistered but valid HTTP verb to OTHER", async () => {
    const { observer, session } = makeObserver();
    await observer.start();
    session.emit("Network.requestWillBeSent", request("extension-request", "https://example.com/", "Document", "main-frame-secret", {
      request: { url: "https://example.com/", method: "PURGE" },
    }));
    session.emit("Network.responseReceived", response("extension-request"));
    const snapshot = await observer.snapshot();
    expect(snapshot.network.events[0]?.method).toBe("OTHER");
    expect(JSON.stringify(snapshot)).not.toContain("PURGE");
  });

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
    expect(Object.keys(snapshot).sort()).toEqual([
      "analysisId", "branch", "checkpoint", "headers", "navigationFacts", "network", "observedAt",
      "phase", "requestId", "requestedHostname", "runId", "tls",
    ].sort());
    expect(snapshot).not.toHaveProperty("session");
    expect(snapshot).not.toHaveProperty("rowBudget");
    expect(snapshot).not.toHaveProperty("reserve");
    expect(snapshot).not.toHaveProperty("tlsVerificationEnabled");
    expect(snapshot).not.toHaveProperty("now");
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
    session.emit("Network.requestWillBeSent", request("redirect-id", "https://example.com/final", "Document", "main-frame-secret", {
      redirectResponse: {
        status: 302, connectionId: 7, securityState: "secure",
        securityDetails: { protocol: "TLS 1.3", sanList: ["example.com"] },
      },
    }));
    session.emit("Network.responseReceived", response("redirect-id", 404));
    const snapshot = await observer.snapshot();
    expect(snapshot.network.events).toHaveLength(2);
    expect(snapshot.network.events[0]).toMatchObject({ statusCode: 302, connectionSequence: 1, redirect: { toHostname: "example.com", toScheme: "https", followed: true } });
    expect(snapshot.network.events[1]).toMatchObject({ hostname: "example.com", statusCode: 404, connectionSequence: 1, redirect: null });
    expect(snapshot.tls.facts).toHaveLength(1);
    expect(snapshot.tls.coverage).toMatchObject({ status: "complete", causeCode: null });
    expect(snapshot.navigationFacts.events.map(({ kind }) => kind)).toEqual(["requested_document", "http_redirect"]);
  });

  it("marks TLS coverage incomplete when an HTTPS redirect lacks connection metadata", async () => {
    const { observer, session } = makeObserver();
    await observer.start();
    session.emit("Network.requestWillBeSent", request("redirect-id", "https://example.com/start"));
    session.emit("Network.requestWillBeSent", request("redirect-id", "https://example.com/final", "Document", "main-frame-secret", {
      redirectResponse: { status: 302 },
    }));
    session.emit("Network.responseReceived", response("redirect-id", 200));
    const snapshot = await observer.snapshot();
    expect(snapshot.network.events[0]?.connectionSequence).toBeNull();
    expect(snapshot.network.events[1]?.connectionSequence).toBe(1);
    expect(snapshot.tls.coverage).toMatchObject({ status: "incomplete", causeCode: "tls_metadata_unavailable" });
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

  it("reserves new snapshot representations in bounded chunks without stringifying the whole projection", async () => {
    const observed = makeObserver();
    await observed.observer.start();
    observed.session.emit("Network.requestWillBeSent", request("req-main", "https://example.com/"));
    observed.session.emit("Network.responseReceived", response("req-main"));
    const bytesBeforeSnapshot = observed.reservedByteCount;

    const stringify = vi.spyOn(JSON, "stringify");
    const snapshot = await observed.observer.snapshot();

    const projectionStringified = stringify.mock.calls.some(([value]) => isRecord(value) &&
      (Object.hasOwn(value, "network") || Object.hasOwn(value, "tls") || Object.hasOwn(value, "navigationFacts")));
    stringify.mockRestore();
    expect(projectionStringified).toBe(false);
    expect(observed.reservedByteCount).toBeGreaterThan(bytesBeforeSnapshot);
    expect(observed.reservations.every((bytes) => bytes <= 512 * 1024)).toBe(true);
    expect(snapshot.network.events).toHaveLength(1);
  });

  it("reserves the parser reference allowance before validating max-length host facts", async () => {
    const hostname = `${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`;
    expect(Buffer.byteLength(hostname, "utf8")).toBe(253);
    const rowBudget = createPublicAuditCaptureFactsRowBudgetV2(IDs.analysisId);
    const reservations: number[] = [];
    let navigationRowsAtFirstReservation: number | null = null;
    const observed = makeObserver(new FakeSession(), {
      requestedHostname: hostname,
      rowBudget,
      reserve: (bytes) => {
        navigationRowsAtFirstReservation ??= rowBudget.snapshot().navigationEvents;
        reservations.push(bytes);
      },
    });
    await observed.observer.start();
    observed.session.emit("Network.requestWillBeSent", request("max-host-request", `https://${hostname}/`));
    expect(navigationRowsAtFirstReservation).toBe(0);
    expect(rowBudget.snapshot().navigationEvents).toBe(1);
    const reservationStart = reservations.length;

    const snapshot = await observed.observer.snapshot();

    expect(snapshot.navigationFacts.events).toHaveLength(1);
    expect(snapshot.navigationFacts.requestedHostname).toBe(hostname);
    expect(reservations.slice(reservationStart)).toEqual([8 * 1024 + 64]);
  });

  it("closes without building or reserving a snapshot and removes raw correlation state", async () => {
    const observed = makeObserver();
    await observed.observer.start();
    observed.session.emit("Network.requestWillBeSent", request("raw-request-id", "https://example.com/private?token=secret"));
    const bytesBeforeClose = observed.reservedByteCount;

    await observed.observer.close();

    expect(observed.reservedByteCount).toBe(bytesBeforeClose);
    expect(observed.session.commands.slice(-2)).toEqual(["Network.disable", "Page.disable"]);
    expect([...observed.session.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true);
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

  it("ignores already queued loading callbacks during terminal cleanup", async () => {
    const observed = makeObserver();
    await observed.observer.start();
    observed.session.emit("Network.requestWillBeSent", request("queued-request", "https://example.com/"));
    const loadingFinished = [...(observed.session.listeners.get("Network.loadingFinished") ?? [])][0];
    const loadingFailed = [...(observed.session.listeners.get("Network.loadingFailed") ?? [])][0];
    const beforeCleanup = observed.reservedByteCount;
    let reservationsDuringDisable = 0;
    observed.session.beforeSend = (method) => {
      if (method !== "Network.disable") return;
      const before = observed.reservedByteCount;
      loadingFinished?.({ requestId: "queued-request" });
      loadingFailed?.({ requestId: "queued-request" });
      reservationsDuringDisable += observed.reservedByteCount - before;
    };

    await observed.observer.snapshot();

    expect(beforeCleanup).toBeGreaterThan(0);
    expect(reservationsDuringDisable).toBe(0);
  });

  it("ignores stale callbacks invoked after close", async () => {
    const observed = makeObserver();
    await observed.observer.start();
    observed.session.emit("Network.requestWillBeSent", request("stale-request", "https://example.com/"));
    const staleCallback = [...(observed.session.listeners.get("Network.loadingFailed") ?? [])][0];
    await observed.observer.close();
    const bytesAfterClose = observed.reservedByteCount;

    staleCallback?.({ requestId: "stale-request" });

    expect(observed.reservedByteCount).toBe(bytesAfterClose);
  });
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
