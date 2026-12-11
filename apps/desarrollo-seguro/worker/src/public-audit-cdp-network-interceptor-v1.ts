import type {
  PublicAuditNetworkHeaderV1,
  PublicAuditNetworkPhaseV1,
  PublicAuditNetworkTimelineSnapshotV1,
  PublicAuditNetworkTimelineV1,
} from "./public-audit-network-timeline-v1.js";
import { PublicAuditNetworkTimelineV1 as NetworkTimeline } from "./public-audit-network-timeline-v1.js";
import { PublicAuditRequestGateV1 } from "./public-audit-request-gate-v1.js";
import {
  PublicAuditResponseBodyCaptureV1,
  type PublicAuditResponseCaptureMetadataV1,
} from "./public-audit-response-body-capture-v1.js";

const CDP_OPERATION_TIMEOUT_MS = 5_000;
const FETCH_PATTERNS = [
  { urlPattern: "*", requestStage: "Request" },
  { urlPattern: "*", requestStage: "Response" },
];
const MAX_NETWORK_REQUESTS = 400;

export interface PublicAuditCdpSessionV1 {
  send(method: string, params: Record<string, unknown>): Promise<unknown>;
  on(eventName: string, listener: (payload: unknown) => void): void;
  off(eventName: string, listener: (payload: unknown) => void): void;
}

export type PublicAuditCdpNetworkInterceptorOptionsV1 = {
  session: PublicAuditCdpSessionV1;
  gate?: Pick<PublicAuditRequestGateV1, "inspect">;
  timeline?: PublicAuditNetworkTimelineV1;
  isRelevantResponse?: (metadata: PublicAuditResponseCaptureMetadataV1) => boolean;
  inspectResponseChunk?: (metadata: PublicAuditResponseCaptureMetadataV1, bytes: Uint8Array) => Promise<void>;
};

export type PublicAuditCdpCaptureSnapshotV1 = {
  status: "complete" | "incomplete" | "failed";
  causeCode: string | null;
  timeline: PublicAuditNetworkTimelineSnapshotV1;
};

type Listener = { eventName: string; handler: (payload: unknown) => void };
type RequestCookieProjection = { names: string[]; complete: boolean };
type RequestHop = {
  timelineRequestId: string;
  expectedExtraInfo: boolean | null;
  extraInfoReceived: boolean;
  contradictoryFlags: boolean;
  blockedByAudit: boolean;
};

/** Wires the public request gate, sanitized timeline, and bounded HTTP response reader to one CDP session. */
export class PublicAuditCdpNetworkInterceptorV1 {
  private readonly session: PublicAuditCdpSessionV1;
  private readonly gate: Pick<PublicAuditRequestGateV1, "inspect">;
  private readonly timeline: PublicAuditNetworkTimelineV1;
  private readonly responseCapture: PublicAuditResponseBodyCaptureV1;
  private readonly listeners: Listener[] = [];
  private readonly currentTimelineRequest = new Map<string, string>();
  private readonly timelineRequestSequence = new Map<string, number>();
  private readonly requestHopsByNetworkId = new Map<string, RequestHop[]>();
  private readonly pendingRequestCookieNames = new Map<string, RequestCookieProjection[]>();
  private readonly completedNetworkIds = new Set<string>();
  private readonly finalizedCookieNetworkIds = new Set<string>();
  private pendingRequestCookieNameCount = 0;
  private readonly blockedBeforeTimelineRequest = new Set<string>();
  private readonly pending = new Set<Promise<void>>();
  private phase: PublicAuditNetworkPhaseV1 = "before_consent";
  private started = false;
  private closed = false;
  private status: PublicAuditCdpCaptureSnapshotV1["status"] = "complete";
  private causeCode: string | null = null;

  constructor(options: PublicAuditCdpNetworkInterceptorOptionsV1) {
    this.session = options.session;
    this.gate = options.gate ?? new PublicAuditRequestGateV1();
    this.timeline = options.timeline ?? new NetworkTimeline();
    this.responseCapture = new PublicAuditResponseBodyCaptureV1({
      session: this.session,
      isRelevant: options.isRelevantResponse ?? (() => false),
      inspectChunk: options.inspectResponseChunk ?? (async () => undefined),
    });
  }

  async start(): Promise<void> {
    if (this.started || this.closed) throw new Error("public_audit_cdp_session_state_invalid");
    this.started = true;
    this.attachListeners();
    try {
      await this.send("Network.enable", {});
      await this.send("Fetch.enable", { patterns: FETCH_PATTERNS });
    } catch {
      this.fail("capture_protocol_failed");
      this.detachListeners();
      await Promise.allSettled([
        this.send("Fetch.disable", {}),
        this.send("Network.disable", {}),
      ]);
      throw new Error("public_audit_cdp_start_failed");
    }
  }

  setPhase(phase: PublicAuditNetworkPhaseV1): number {
    if (this.closed) throw new Error("public_audit_cdp_session_closed");
    this.phase = phase;
    return this.timeline.setPhase(phase);
  }

  async snapshot(): Promise<PublicAuditCdpCaptureSnapshotV1> {
    await Promise.all([...this.pending]);
    for (const networkId of this.completedNetworkIds) this.finalizeRequestCookieNames(networkId);
    const pendingCookieProjections = [...this.pendingRequestCookieNames.values()].flat();
    if (pendingCookieProjections.some((projection) => projection.names.length > 0) ||
        [...this.requestHopsByNetworkId.values()].some((hops) =>
          hops.some((hop) => !hop.blockedByAudit && !hop.extraInfoReceived))) {
      this.incomplete("network_metadata_unavailable");
    }
    this.pendingRequestCookieNames.clear();
    this.pendingRequestCookieNameCount = 0;
    const timeline = await this.timeline.snapshot();
    if (!timeline.complete) this.incomplete(timeline.causeCode ?? "network_metadata_unavailable");
    return { status: this.status, causeCode: this.causeCode, timeline };
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.responseCapture.close();
    await Promise.all([...this.pending]);
    this.detachListeners();
    if (!this.started) return;
    const outcomes = await Promise.allSettled([
      this.send("Fetch.disable", {}),
      this.send("Network.disable", {}),
    ]);
    this.requestHopsByNetworkId.clear();
    this.pendingRequestCookieNames.clear();
    this.completedNetworkIds.clear();
    this.finalizedCookieNetworkIds.clear();
    this.pendingRequestCookieNameCount = 0;
    if (outcomes.some((outcome) => outcome.status === "rejected")) this.fail("capture_cleanup_failed");
  }

  private attachListeners(): void {
    this.listen("Network.requestWillBeSent", (payload) => this.recordNetworkRequest(payload));
    this.listen("Network.requestWillBeSentExtraInfo", (payload) => this.recordNetworkRequestExtraInfo(payload));
    this.listen("Network.responseReceived", (payload) => this.recordNetworkResponse(payload));
    this.listen("Network.loadingFinished", (payload) => this.recordNetworkCompletion(payload, false));
    this.listen("Network.loadingFailed", (payload) => this.recordNetworkCompletion(payload, true));
    this.listen("Fetch.requestPaused", (payload) => this.track(this.handlePausedRequest(payload)));
  }

  private listen(eventName: string, handler: (payload: unknown) => void): void {
    this.session.on(eventName, handler);
    this.listeners.push({ eventName, handler });
  }

  private detachListeners(): void {
    for (const { eventName, handler } of this.listeners.splice(0)) this.session.off(eventName, handler);
  }

  private recordNetworkRequest(value: unknown): void {
    if (!isRecord(value) || typeof value.requestId !== "string" || !isRecord(value.request) ||
        typeof value.request.url !== "string" || typeof value.request.method !== "string" ||
        typeof value.type !== "string") {
      this.incomplete("network_metadata_unavailable");
      return;
    }
    const networkId = value.requestId;
    const previousTimelineId = this.currentTimelineRequest.get(networkId);
    const requestHops = this.requestHopsByNetworkId.get(networkId) ?? [];
    const previousHop = requestHops.at(-1);
    let redirectedFromRequestId: string | undefined;
    if (previousTimelineId && value.redirectResponse !== undefined) {
      const redirect = parseNetworkResponse(value.redirectResponse);
      if (!redirect) {
        this.incomplete("network_metadata_unavailable");
      } else {
        if (typeof value.redirectHasExtraInfo !== "boolean") {
          this.incomplete("network_metadata_unavailable");
        } else if (previousHop) {
          this.setRequestHopExtraInfoExpectation(previousHop, value.redirectHasExtraInfo);
        } else {
          this.incomplete("network_metadata_unavailable");
        }
        this.timeline.recordResponse({
          requestId: previousTimelineId,
          statusCode: redirect.statusCode,
          headers: redirect.headers,
        });
        this.timeline.recordCompletion(previousTimelineId, false);
        redirectedFromRequestId = previousTimelineId;
      }
    } else if (previousTimelineId) {
      this.incomplete("network_metadata_unavailable");
    }

    const sequence = (this.timelineRequestSequence.get(networkId) ?? 0) + 1;
    this.timelineRequestSequence.set(networkId, sequence);
    const timelineRequestId = `${networkId}:${sequence}`;
    this.currentTimelineRequest.set(networkId, timelineRequestId);
    const headers = parseHeaderObject(value.request.headers);
    if (!headers) this.incomplete("network_metadata_unavailable");
    this.timeline.recordRequest({
      requestId: timelineRequestId,
      url: value.request.url,
      method: value.request.method,
      resourceType: value.type,
      headers: headers ?? [],
      ...(redirectedFromRequestId ? { redirectedFromRequestId } : {}),
    });
    requestHops.push({
      timelineRequestId,
      expectedExtraInfo: null,
      extraInfoReceived: false,
      contradictoryFlags: false,
      blockedByAudit: false,
    });
    this.requestHopsByNetworkId.set(networkId, requestHops);
    if (this.blockedBeforeTimelineRequest.delete(networkId)) {
      this.timeline.markBlocked(timelineRequestId);
      this.markRequestHopBlocked(networkId);
    }
  }

  private recordNetworkRequestExtraInfo(value: unknown): void {
    if (!isRecord(value) || typeof value.requestId !== "string" || value.requestId.length === 0 ||
        value.requestId.length > 256 || !isRecord(value.headers) || Object.keys(value.headers).length > 200 ||
        Object.values(value.headers).some((headerValue) => typeof headerValue !== "string")) {
      this.incomplete("network_metadata_unavailable");
      return;
    }
    const networkId = value.requestId;
    const cookieHeaders = Object.entries(value.headers)
      .filter(([name]) => name.toLowerCase() === "cookie")
      .map(([, headerValue]) => headerValue as string);
    const cookieHeader = cookieHeaders.join("; ");
    const cookieNames = parseRequestCookieHeader(cookieHeader);
    if (cookieHeader.trim().length > 0 && cookieNames.names.length === 0) {
      this.incomplete("network_metadata_unavailable");
      return;
    }
    if (this.pendingRequestCookieNameCount >= MAX_NETWORK_REQUESTS) {
      this.incomplete("network_metadata_unavailable");
      return;
    }
    const pending = this.pendingRequestCookieNames.get(networkId) ?? [];
    pending.push(cookieNames);
    this.pendingRequestCookieNames.set(networkId, pending);
    this.pendingRequestCookieNameCount += 1;
    if (this.finalizedCookieNetworkIds.has(networkId)) this.incomplete("network_metadata_unavailable");
  }

  private finalizeRequestCookieNames(networkId: string): void {
    if (this.finalizedCookieNetworkIds.has(networkId)) return;
    const hops = this.requestHopsByNetworkId.get(networkId) ?? [];
    const pending = this.pendingRequestCookieNames.get(networkId) ?? [];
    const observedHops = hops.filter((hop) => !hop.blockedByAudit);
    const namedProjections = pending.filter((projection) => projection.names.length > 0);

    if (pending.length !== observedHops.length) {
      this.incomplete("network_metadata_unavailable");
    } else if (namedProjections.length > 0) {
      if (observedHops.length !== 1 || namedProjections.length !== 1) {
        this.incomplete("network_metadata_unavailable");
      } else {
        const [projection] = namedProjections;
        const [hop] = observedHops;
        if (projection && hop) {
          this.timeline.recordRequestCookieNames(hop.timelineRequestId, projection.names, projection.complete);
          hop.extraInfoReceived = true;
          if (!projection.complete) this.incomplete("network_metadata_unavailable");
        }
      }
    }

    if (pending.length === observedHops.length && namedProjections.length === 0) {
      for (const hop of observedHops) hop.extraInfoReceived = true;
    }
    this.pendingRequestCookieNameCount -= pending.length;
    this.pendingRequestCookieNames.delete(networkId);
    this.finalizedCookieNetworkIds.add(networkId);
  }

  private setRequestHopExtraInfoExpectation(hop: RequestHop, expected: boolean): void {
    if (hop.expectedExtraInfo !== null && hop.expectedExtraInfo !== expected) {
      hop.contradictoryFlags = true;
      this.incomplete("network_metadata_unavailable");
      return;
    }
    hop.expectedExtraInfo = expected;
  }

  private recordNetworkResponse(value: unknown): void {
    if (!isRecord(value) || typeof value.requestId !== "string" || !isRecord(value.response)) {
      this.incomplete("network_metadata_unavailable");
      return;
    }
    const timelineRequestId = this.currentTimelineRequest.get(value.requestId);
    const response = parseNetworkResponse(value.response);
    if (!timelineRequestId || !response) {
      this.incomplete("network_metadata_unavailable");
      return;
    }
    const requestHop = this.requestHopsByNetworkId.get(value.requestId)?.at(-1);
    if (typeof value.hasExtraInfo !== "boolean" || !requestHop) {
      this.incomplete("network_metadata_unavailable");
    } else {
      this.setRequestHopExtraInfoExpectation(requestHop, value.hasExtraInfo);
    }
    this.timeline.recordResponse({
      requestId: timelineRequestId,
      statusCode: response.statusCode,
      headers: response.headers,
    });
  }

  private recordNetworkCompletion(value: unknown, failed: boolean): void {
    if (!isRecord(value) || typeof value.requestId !== "string") {
      this.incomplete("network_metadata_unavailable");
      return;
    }
    const timelineRequestId = this.currentTimelineRequest.get(value.requestId);
    if (!timelineRequestId) {
      this.incomplete("network_metadata_unavailable");
      return;
    }
    this.timeline.recordCompletion(timelineRequestId, failed);
    this.completedNetworkIds.add(value.requestId);
  }

  private async handlePausedRequest(value: unknown): Promise<void> {
    if (!isRecord(value) || typeof value.requestId !== "string" || !isRecord(value.request) ||
        typeof value.request.url !== "string" || typeof value.request.method !== "string") {
      this.incomplete("capture_protocol_failed");
      if (isRecord(value) && typeof value.requestId === "string") await this.failPausedRequest(value.requestId);
      return;
    }
    if (this.closed) {
      await this.failPausedRequest(value.requestId);
      return;
    }
    if ("responseErrorReason" in value) {
      if (typeof value.responseErrorReason !== "string") {
        this.incomplete("capture_protocol_failed");
        await this.failPausedRequest(value.requestId);
        return;
      }
      const networkId = typeof value.networkId === "string" ? value.networkId : null;
      const timelineRequestId = networkId ? this.currentTimelineRequest.get(networkId) : undefined;
      if (timelineRequestId) this.timeline.recordCompletion(timelineRequestId, true);
      else this.incomplete("network_metadata_unavailable");
      this.incomplete("network_response_failed");
      try {
        await this.send("Fetch.continueRequest", { requestId: value.requestId });
      } catch {
        this.fail("capture_protocol_failed");
      }
      return;
    }
    if (typeof value.responseStatusCode === "number") {
      await this.capturePausedResponse(value);
      return;
    }

    const networkId = typeof value.networkId === "string" ? value.networkId : null;
    const timelineRequestId = networkId ? this.currentTimelineRequest.get(networkId) : undefined;
    const headers = parseHeaderObject(value.request.headers);
    if (!headers) {
      this.incomplete("capture_protocol_failed");
      await this.failPausedRequest(value.requestId);
      return;
    }
    const decision = this.gate.inspect({
      url: value.request.url,
      method: value.request.method,
      headerNames: headers.map(({ name }) => name),
      hasBody: value.request.hasPostData === true || typeof value.request.postData === "string",
      contentLength: firstHeader(headers, "content-length"),
      transferEncoding: firstHeader(headers, "transfer-encoding") !== null,
    });
    if (decision.reason === "request_budget_exceeded") this.incomplete("request_budget_exceeded");
    if (!decision.allowed) {
      if (timelineRequestId) {
        this.timeline.markBlocked(timelineRequestId);
        if (networkId) this.markRequestHopBlocked(networkId);
      }
      else if (networkId) this.blockedBeforeTimelineRequest.add(networkId);
      else this.incomplete("network_metadata_unavailable");
      await this.failPausedRequest(value.requestId);
      return;
    }
    if (!networkId || !timelineRequestId) this.incomplete("network_metadata_unavailable");
    try {
      await this.send("Fetch.continueRequest", { requestId: value.requestId });
    } catch {
      this.fail("capture_protocol_failed");
    }
  }

  private async capturePausedResponse(value: Record<string, unknown>): Promise<void> {
    const request = value.request as Record<string, unknown>;
    const responseHeaders = parseHeaderArray(value.responseHeaders);
    const resourceType = typeof value.resourceType === "string" ? value.resourceType : "other";
    if (!responseHeaders || typeof value.responseStatusCode !== "number") {
      this.incomplete("capture_protocol_failed");
      await this.failPausedRequest(value.requestId as string);
      return;
    }
    try {
      const result = await this.responseCapture.handle({
        requestId: value.requestId as string,
        request: { url: request.url as string, method: request.method as string },
        resourceType,
        responseStatusCode: value.responseStatusCode,
        responseHeaders,
        ...(typeof value.responseStatusText === "string" ? { responseStatusText: value.responseStatusText } : {}),
      }, this.phase);
      if (result.status === "incomplete") this.incomplete(result.reasonCode);
      if (result.status === "failed") this.fail(result.reasonCode);
    } catch {
      this.fail("capture_protocol_failed");
      await this.failPausedRequest(value.requestId as string);
    }
  }

  private async failPausedRequest(requestId: string): Promise<void> {
    try {
      await this.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
    } catch {
      this.fail("capture_protocol_failed");
    }
  }

  private markRequestHopBlocked(networkId: string): void {
    const hop = this.requestHopsByNetworkId.get(networkId)?.at(-1);
    if (hop) hop.blockedByAudit = true;
  }

  private async send(method: string, params: Record<string, unknown>): Promise<unknown> {
    return withTimeout(this.session.send(method, params), CDP_OPERATION_TIMEOUT_MS);
  }

  private track(task: Promise<void>): void {
    const pending = task.catch(() => this.fail("capture_protocol_failed"));
    this.pending.add(pending);
    void pending.then(() => this.pending.delete(pending));
  }

  private incomplete(causeCode: string): void {
    if (this.status === "complete") {
      this.status = "incomplete";
      this.causeCode = causeCode;
    }
  }

  private fail(causeCode: string): void {
    this.status = "failed";
    this.causeCode = causeCode;
  }
}

function parseNetworkResponse(value: unknown): { statusCode: number; headers: PublicAuditNetworkHeaderV1[] } | null {
  if (!isRecord(value) || typeof value.status !== "number" || !Number.isInteger(value.status)) return null;
  const headers = parseHeaderObject(value.headers);
  return headers ? { statusCode: value.status, headers } : null;
}

function parseHeaderObject(value: unknown): PublicAuditNetworkHeaderV1[] | null {
  if (!isRecord(value) || Object.keys(value).length > 200 ||
      Object.values(value).some((headerValue) => typeof headerValue !== "string")) return null;
  return Object.entries(value).flatMap(([name, headerValue]) => {
    if (name.toLowerCase() !== "set-cookie") return [{ name, value: headerValue as string }];
    return (headerValue as string).split("\n").map((line) => ({ name, value: line.trim() }));
  });
}

function parseHeaderArray(value: unknown): PublicAuditNetworkHeaderV1[] | null {
  if (!Array.isArray(value) || value.length > 200 || value.some((header) => !isRecord(header) ||
      typeof header.name !== "string" || typeof header.value !== "string")) return null;
  return value as PublicAuditNetworkHeaderV1[];
}

function parseRequestCookieHeader(value: string): { names: string[]; complete: boolean } {
  if (value.length === 0) return { names: [], complete: true };
  const names = value.split(";")
    .map((part) => part.split("=", 1)[0]?.trim() ?? "")
    .filter((name) => name.length > 0 && name.length <= 100 && /^[\p{L}\p{N}_.:@+-]+$/u.test(name));
  return { names: names.slice(0, 3), complete: names.length <= 3 };
}

function firstHeader(headers: readonly PublicAuditNetworkHeaderV1[], name: string): string | null {
  return headers.find((header) => header.name.toLowerCase() === name)?.value ?? null;
}

async function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("public_audit_cdp_operation_timeout")), timeoutMs);
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
