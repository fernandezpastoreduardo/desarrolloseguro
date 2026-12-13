import {
  assessSecurityHeaders,
  normalizeHostname,
  type PublicAuditCaptureNetworkFactV2,
  type PublicAuditCaptureTlsFactV2,
  type PublicAuditCaptureSourceCauseV2,
  type PublicAuditCapturePhaseV2,
  type PublicAuditCaptureBranchV2,
  type PublicAuditCaptureCheckpointV2,
} from "@desarrolloseguro/core";
import { parsePublicAuditNavigationFactsV2, type PublicAuditNavigationFactsV2 } from "./public-audit-navigation-facts-capture-v2.js";
import type { PublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";

export interface PublicAuditCdpObservationSessionV2 {
  send(method: string, params: Record<string, unknown>): Promise<unknown>;
  on(eventName: string, listener: (payload: unknown) => void): void;
  off(eventName: string, listener: (payload: unknown) => void): void;
}

export type PublicAuditCdpObservationAttributionV2 = {
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  branch: PublicAuditCaptureBranchV2;
  phase: PublicAuditCapturePhaseV2;
  checkpoint: PublicAuditCaptureCheckpointV2;
};

export type PublicAuditCdpObservationCoverageV2 = {
  status: "complete" | "incomplete";
  causeCode: PublicAuditCaptureSourceCauseV2 | null;
};

export type PublicAuditCdpObservationSnapshotV2 = PublicAuditCdpObservationAttributionV2 & {
  observedAt: string;
  network: { coverage: PublicAuditCdpObservationCoverageV2; events: PublicAuditCaptureNetworkFactV2[] };
  tls: { coverage: PublicAuditCdpObservationCoverageV2; facts: PublicAuditCaptureTlsFactV2[] };
  headers: PublicAuditCdpObservationCoverageV2;
  navigationFacts: PublicAuditNavigationFactsV2;
};

export type PublicAuditCdpObservationOptionsV2 = PublicAuditCdpObservationAttributionV2 & {
  session: PublicAuditCdpObservationSessionV2;
  /** True only when the browser adapter launches Chromium with certificate verification enabled. */
  tlsVerificationEnabled: boolean;
  /** One analysis-scoped instance shared across every checkpoint observer. */
  rowBudget: PublicAuditCaptureFactsRowBudgetV2;
  reserve(byteLength: number): void;
  now?: () => Date;
};

type Listener = { name: string; handler: (payload: unknown) => void };
type RequestState = {
  hostname: string;
  scheme: "http" | "https";
  resourceType: PublicAuditCaptureNetworkFactV2["resourceType"];
  mainDocument: boolean;
  networkIndex: number;
  documentSequence: number | null;
  navigationSequence: number | null;
  initiatorType: "script" | "parser" | "other" | "unknown";
  responseSeen: boolean;
};
type NavigationFact = PublicAuditNavigationFactsV2["events"][number];

const MAX_ROWS = 400;
const MAX_FIELD_BYTES = 16 * 1024;
const SNAPSHOT_ENVELOPE_BYTES = 8 * 1024;
const PARSER_REFERENCE_BYTES_PER_EVENT = 64;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
/** Observes one checkpoint through one CDP listener set and returns only allowlisted facts. */
export class PublicAuditCdpObservationV2 {
  private readonly options: PublicAuditCdpObservationOptionsV2;
  private readonly listeners: Listener[] = [];
  private readonly requests = new Map<string, RequestState>();
  private networkEvents: PublicAuditCaptureNetworkFactV2[] = [];
  private tlsFacts: PublicAuditCaptureTlsFactV2[] = [];
  private navigationEvents: NavigationFact[] = [];
  private readonly connectionSequences = new Map<number, number>();
  private readonly connections = new Map<number, string>();
  private readonly navigationBySequence = new Map<number, NavigationFact>();
  private readonly now: () => Date;
  private mainFrameId: string | null = null;
  private currentTopLevel: RequestState | null = null;
  private requestSequence = 0;
  private documentSequence = 0;
  private navigationSequence = 0;
  private tlsSequence = 0;
  private lastObservedAt = "";
  private networkCause: PublicAuditCaptureSourceCauseV2 | null = null;
  private navigationCause: "capture_observation_incomplete" | "capture_protocol_failed" | "capture_budget_exceeded" | null = null;
  private tlsCause: PublicAuditCaptureSourceCauseV2 | null = null;
  private headerCause: PublicAuditCaptureSourceCauseV2 | null = "headers_metadata_unavailable";
  private started = false;
  private terminal = false;

  constructor(options: PublicAuditCdpObservationOptionsV2) {
    validateOptions(options);
    this.options = options;
    this.now = options.now ?? (() => new Date());
  }

  async start(): Promise<void> {
    if (this.started || this.terminal) invalid("state");
    this.started = true;
    const session = this.options.session;
    try {
      await session.send("Page.enable", {});
      const frameTree = await session.send("Page.getFrameTree", {});
      this.mainFrameId = getMainFrameId(frameTree);
      this.listen("Network.requestWillBeSent", (value) => this.onRequest(value));
      this.listen("Network.responseReceived", (value) => this.onResponse(value));
      this.listen("Network.loadingFinished", (value) => this.onLoadingFinished(value));
      this.listen("Network.loadingFailed", (value) => this.onLoadingFailed(value));
      await session.send("Network.enable", {});
    } catch (error) {
      this.terminal = true;
      this.markNetwork("capture_protocol_failed");
      this.markNavigation("capture_protocol_failed");
      const cleanupFailed = await this.cleanup();
      this.clearCapturedEvidence();
      throw new Error(cleanupFailed ? "public_audit_cdp_observation_cleanup_failed" : "public_audit_cdp_observation_start_failed", { cause: error });
    }
  }

  async snapshot(): Promise<PublicAuditCdpObservationSnapshotV2> {
    if (!this.started || this.terminal) invalid("state");
    this.terminal = true;
    const cleanupFailed = await this.cleanup();
    if (cleanupFailed) {
      this.clearCapturedEvidence();
      throw new Error("public_audit_cdp_observation_cleanup_failed");
    }
    try {
      const observedAt = this.timestamp();
      if (!observedAt) invalid("clock");
      this.reserveSnapshotBytes(SNAPSHOT_ENVELOPE_BYTES + this.navigationEvents.length * PARSER_REFERENCE_BYTES_PER_EVENT);
      const navigationComplete = this.navigationCause === null && this.navigationEvents.length > 0 &&
        this.navigationEvents.every((event) => event.kind === "http_redirect"
          ? event.destinationStatusCode !== null
          : event.statusCode !== null);
      const navigationInput = {
        contractVersion: 2,
        analysisId: this.options.analysisId,
        runId: this.options.runId,
        requestId: this.options.requestId,
        requestedHostname: this.options.requestedHostname,
        coverage: [{
          branch: this.options.branch,
          phase: this.options.phase,
          checkpoint: this.options.checkpoint,
          status: navigationComplete ? "complete" : "incomplete",
          causeCode: navigationComplete ? null : this.navigationCause ?? "capture_observation_incomplete",
        }],
        events: this.navigationEvents,
      };
      const networkCoverage = {
        status: this.networkCause === null && this.networkEvents.some((event) =>
          event.isMainDocument && event.statusCode !== null && event.responsePhase === this.options.phase) ? "complete" as const : "incomplete" as const,
        causeCode: this.networkCause,
      };
      if (networkCoverage.status === "incomplete" && networkCoverage.causeCode === null) networkCoverage.causeCode = "http_metadata_unavailable";
      const tlsCoverage = {
        status: this.tlsCause === null && this.tlsFacts.length > 0 ? "complete" as const : "incomplete" as const,
        causeCode: this.tlsCause ?? (this.tlsFacts.length > 0 ? null : "tls_metadata_unavailable"),
      };
      const navigationFacts = parsePublicAuditNavigationFactsV2(navigationInput);
      const snapshot: PublicAuditCdpObservationSnapshotV2 = {
        ...attributionOf(this.options),
        observedAt,
        network: { coverage: networkCoverage, events: this.networkEvents },
        tls: { coverage: tlsCoverage, facts: this.tlsFacts },
        headers: { status: this.headerCause === null ? "complete" : "incomplete", causeCode: this.headerCause },
        navigationFacts,
      };
      this.clearRawCorrelationState();
      this.networkEvents = [];
      this.tlsFacts = [];
      this.navigationEvents = [];
      return snapshot;
    } catch (error) {
      this.clearCapturedEvidence();
      throw error;
    }
  }

  async close(): Promise<void> {
    if (this.terminal) return;
    if (!this.started) invalid("state");
    this.terminal = true;
    const cleanupFailed = await this.cleanup();
    this.clearCapturedEvidence();
    if (cleanupFailed) throw new Error("public_audit_cdp_observation_cleanup_failed");
  }

  private listen(name: string, handler: (payload: unknown) => void): void {
    this.options.session.on(name, handler);
    this.listeners.push({ name, handler });
  }

  private onRequest(value: unknown): void {
    if (this.isStopped()) return;
    if (!isRecord(value) || typeof value.requestId !== "string" || value.requestId.length === 0 ||
        value.requestId.length > 256 || !isRecord(value.request) || typeof value.request.url !== "string" ||
        typeof value.frameId !== "string" || typeof value.loaderId !== "string" || typeof value.type !== "string") {
      this.markNetwork("http_metadata_unavailable");
      this.markNavigation("capture_observation_incomplete");
      return;
    }
    const origin = parseOrigin(value.request.url);
    if (!origin) {
      this.markNetwork("http_metadata_unavailable");
      if (value.type === "Document" && value.frameId === this.mainFrameId) this.markNavigation("capture_observation_incomplete");
      return;
    }
    const method = normalizeHttpMethod(value.request.method);
    if (!method) {
      this.markNetwork("http_metadata_unavailable");
      if (value.type === "Document" && value.frameId === this.mainFrameId) {
        this.markNavigation("capture_observation_incomplete");
      }
      return;
    }
    const existing = this.requests.get(value.requestId);
    if (existing && value.redirectResponse === undefined) {
      this.markNetwork("http_metadata_unavailable");
      if (existing.mainDocument) this.markNavigation("capture_observation_incomplete");
      return;
    }
    if (this.requestSequence >= MAX_ROWS) {
      this.markNetwork("capture_budget_exceeded");
      this.markNavigation("capture_budget_exceeded");
      return;
    }

    const resourceType = mapResourceType(value.type);
    const mainDocument = value.type === "Document" && value.frameId === this.mainFrameId;
    const redirectResponse = existing && isRecord(value.redirectResponse) ? value.redirectResponse : null;
    const statusCode = redirectResponse && isHttpStatusRecord(redirectResponse) ? redirectResponse.status : null;
    if (existing && statusCode === null) this.markNetwork("redirect_metadata_inconsistent");
    const sequence = this.requestSequence + 1;
    const documentSeq = mainDocument ? this.documentSequence + 1 : null;
    const row: PublicAuditCaptureNetworkFactV2 = {
      branch: this.options.branch,
      sequence,
      documentSequence: documentSeq,
      connectionSequence: null,
      phaseAtStart: this.options.phase,
      checkpoint: this.options.checkpoint,
      responsePhase: null,
      hostname: origin.hostname,
      scheme: origin.scheme,
      method,
      resourceType,
      isMainDocument: mainDocument,
      outcome: "pending",
      statusCode: null,
      redirect: null,
      securityHeaders: null,
      observedAt: "",
    };
    const timestamp = this.timestamp();
    if (!timestamp) return;
    row.observedAt = timestamp;
    if (existing && statusCode !== null) {
      const old = this.networkEvents[existing.networkIndex]!;
      const connectionSequence = existing.scheme === "https" && redirectResponse
        ? this.connectionSequence(redirectResponse, existing.hostname)
        : null;
      if (!this.updateNetwork(existing.networkIndex, {
        ...old, statusCode, responsePhase: this.options.phase,
        connectionSequence,
        outcome: "completed", redirect: { toHostname: origin.hostname, toScheme: origin.scheme, followed: true },
      })) return;
    }
    if (!this.retain(row)) return;
    this.requestSequence = sequence;
    if (documentSeq !== null) this.documentSequence = documentSeq;
    const state: RequestState = {
      hostname: origin.hostname, scheme: origin.scheme, resourceType, mainDocument,
      networkIndex: this.networkEvents.length - 1, documentSequence: documentSeq,
      navigationSequence: null, initiatorType: initiator(value.initiator), responseSeen: false,
    };
    this.requests.set(value.requestId, state);
    if (mainDocument) this.recordNavigationRequest(state, existing !== undefined, statusCode, timestamp);
  }

  private onResponse(value: unknown): void {
    if (this.isStopped()) return;
    if (!isRecord(value) || typeof value.requestId !== "string" || !isRecord(value.response)) {
      this.markNetwork("http_metadata_unavailable");
      return;
    }
    const state = this.requests.get(value.requestId);
    if (!state) {
      this.markNetwork("http_metadata_unavailable");
      return;
    }
    if (state.responseSeen) {
      this.markNetwork("http_metadata_unavailable");
      if (state.mainDocument) this.markNavigation("capture_observation_incomplete");
      return;
    }
    const status = value.response.status;
    if (!isInteger(status, 100, 599)) {
      this.markNetwork("http_metadata_unavailable");
      if (state.mainDocument) this.markNavigation("capture_observation_incomplete");
      return;
    }
    const timestamp = this.timestamp();
    if (!timestamp) return;
    const responseRecord = value.response;
    state.responseSeen = true;
    const securityHeaders = state.mainDocument ? projectHeaders(responseRecord.headers, state.scheme) : null;
    if (state.mainDocument) {
      if (securityHeaders) this.headerCause = null;
      else this.headerCause ??= "headers_metadata_unavailable";
    }
    const connectionSequence = state.scheme === "https" ? this.connectionSequence(responseRecord, state.hostname) : null;
    const old = this.networkEvents[state.networkIndex];
    if (!old) {
      this.markNetwork("http_metadata_unavailable");
      return;
    }
    const updated = this.updateNetwork(state.networkIndex, {
      ...old, statusCode: status, responsePhase: this.options.phase,
      securityHeaders, connectionSequence, outcome: old.outcome === "pending" ? "completed" : old.outcome,
    });
    if (!updated) return;
    if (state.mainDocument) this.recordNavigationResponse(state, status, timestamp);
  }

  private onLoadingFinished(value: unknown): void {
    if (this.terminal) return;
    if (!isRecord(value) || typeof value.requestId !== "string") { this.markNetwork("http_metadata_unavailable"); return; }
    const state = this.requests.get(value.requestId);
    if (!state) { this.markNetwork("http_metadata_unavailable"); return; }
    const old = this.networkEvents[state.networkIndex];
    if (old?.outcome === "pending") this.updateNetwork(state.networkIndex, { ...old, outcome: old.statusCode === null ? "failed" : "completed" });
  }

  private onLoadingFailed(value: unknown): void {
    if (this.terminal) return;
    if (!isRecord(value) || typeof value.requestId !== "string") return;
    const state = this.requests.get(value.requestId);
    if (!state) { this.markNetwork("http_metadata_unavailable"); return; }
    const old = this.networkEvents[state.networkIndex];
    if (old) this.updateNetwork(state.networkIndex, { ...old, outcome: "failed" });
    if (state.mainDocument && old?.statusCode === null) this.markNavigation("capture_observation_incomplete");
    if (state.scheme === "https" && !this.tlsFacts.some(({ connectionSequence }) => connectionSequence === old?.connectionSequence)) {
      this.tlsCause ??= "tls_metadata_unavailable";
    }
  }

  private connectionSequence(response: Record<string, unknown>, hostname: string): number | null {
    const rawConnectionId = response.connectionId;
    const security = response.securityDetails;
    if (!Number.isSafeInteger(rawConnectionId) || !isRecord(security)) {
      this.tlsCause ??= "tls_metadata_unavailable";
      return null;
    }
    const connectionId = rawConnectionId as number;
    let sequence = this.connectionSequences.get(connectionId);
    if (sequence === undefined) {
      if (this.tlsSequence >= MAX_ROWS) { this.tlsCause ??= "capture_budget_exceeded"; return null; }
      sequence = this.tlsSequence + 1;
    }
    const protocol = typeof security.protocol === "string" && security.protocol.length <= 32 ? mapProtocol(security.protocol) : null;
    const hostMatch = certificateMatchesHost(security, hostname);
    const secure = response.securityState === "secure";
    const cert: PublicAuditCaptureTlsFactV2["certificate"] = this.options.tlsVerificationEnabled && secure && hostMatch === "match" ? "valid"
      : response.securityState === "insecure" ? "invalid" : "unknown";
    const fact: PublicAuditCaptureTlsFactV2 = {
      branch: this.options.branch, connectionSequence: sequence, hostname,
      observedPhase: this.options.phase, checkpoint: this.options.checkpoint,
      protocol, certificate: cert, hostnameMatch: hostMatch, observedAt: this.lastObservedAt,
    };
    const existingHost = this.connections.get(connectionId);
    if (existingHost && existingHost !== hostname) {
      this.tlsCause ??= "tls_metadata_unavailable";
      return sequence;
    }
    const factIndex = this.tlsFacts.findIndex(({ connectionSequence }) => connectionSequence === sequence);
    if (factIndex < 0) {
      if (!this.reserveFact(fact) || !this.options.rowBudget.reserveSourceRow("tls", this.options.branch, this.options.phase)) {
        this.tlsCause ??= "capture_budget_exceeded";
        return null;
      }
      this.tlsFacts.push(fact);
      this.connections.set(connectionId, hostname);
      this.connectionSequences.set(connectionId, sequence);
      this.tlsSequence = sequence;
    } else if (this.tlsFacts[factIndex]!.hostname !== hostname) {
      this.tlsCause ??= "tls_metadata_unavailable";
      return sequence;
    } else if (this.tlsFacts[factIndex]!.protocol !== protocol || this.tlsFacts[factIndex]!.certificate !== cert ||
        this.tlsFacts[factIndex]!.hostnameMatch !== hostMatch) {
      this.tlsCause ??= "tls_metadata_unavailable";
      return sequence;
    }
    if (!this.options.tlsVerificationEnabled || !secure || protocol === null || hostMatch !== "match") this.tlsCause ??= "tls_validation_failed";
    return sequence;
  }

  private recordNavigationRequest(
    state: RequestState,
    isRedirect: boolean,
    redirectStatus: number | null,
    observedAt: string,
  ): void {
    if (!this.currentTopLevel) {
      if (state.hostname !== this.options.requestedHostname ||
          this.options.phase === "before_consent" && state.scheme !== "https") {
        this.markNavigation("capture_observation_incomplete");
        return;
      }
      this.navigationSequence = 1;
      const fact: NavigationFact = {
        ...navigationAttributionOf(this.options), sequence: 1, kind: "requested_document", observedAt,
        responseObservedAt: null, destinationStatusCode: null, destinationObservedAt: null,
        fromHostname: state.hostname, fromScheme: state.scheme, toHostname: null, toScheme: null,
        statusCode: null, initiatorType: null, sourceSequence: null, destinationSequence: null,
      };
      if (this.retainNavigation(fact)) {
        this.navigationEvents.push(fact);
        state.navigationSequence = 1;
        this.navigationBySequence.set(1, fact);
        this.currentTopLevel = state;
      } else this.markNavigation("capture_budget_exceeded");
      return;
    }
    const previous = this.currentTopLevel;
    const nextSequence = this.navigationSequence + 1;
    if (isRedirect) {
      if (redirectStatus === null) { this.markNavigation("capture_observation_incomplete"); return; }
      const sourceFact = previous.navigationSequence === null ? undefined : this.navigationBySequence.get(previous.navigationSequence);
      if (sourceFact && (sourceFact.kind === "requested_document" || sourceFact.kind === "document_navigation") && sourceFact.statusCode === null) {
        this.updateNavigation(sourceFact.sequence, { ...sourceFact, statusCode: redirectStatus, responseObservedAt: observedAt });
      }
      const fact: NavigationFact = {
        ...navigationAttributionOf(this.options), sequence: nextSequence, kind: "http_redirect", observedAt,
        responseObservedAt: observedAt, destinationStatusCode: null, destinationObservedAt: null,
        fromHostname: previous.hostname, fromScheme: previous.scheme, toHostname: state.hostname, toScheme: state.scheme,
        statusCode: redirectStatus, initiatorType: null,
        sourceSequence: previous.navigationSequence, destinationSequence: nextSequence,
      };
      if (!this.retainNavigation(fact)) { this.markNavigation("capture_budget_exceeded"); return; }
      this.navigationEvents.push(fact);
      state.navigationSequence = nextSequence;
      this.navigationSequence = nextSequence;
      this.navigationBySequence.set(nextSequence, fact);
      this.currentTopLevel = state;
      return;
    }
    const fact: NavigationFact = {
      ...navigationAttributionOf(this.options), sequence: nextSequence, kind: "document_navigation", observedAt,
      responseObservedAt: null, destinationStatusCode: null, destinationObservedAt: null,
      fromHostname: previous.hostname, fromScheme: previous.scheme, toHostname: state.hostname, toScheme: state.scheme,
      statusCode: null, initiatorType: state.initiatorType,
      sourceSequence: previous.navigationSequence, destinationSequence: nextSequence,
    };
    if (!this.retainNavigation(fact)) { this.markNavigation("capture_budget_exceeded"); return; }
    this.navigationEvents.push(fact);
    state.navigationSequence = nextSequence;
    this.navigationSequence = nextSequence;
    this.navigationBySequence.set(nextSequence, fact);
    this.currentTopLevel = state;
  }

  private recordNavigationResponse(state: RequestState, status: number, observedAt: string): void {
    if (state.navigationSequence === null) { this.markNavigation("capture_observation_incomplete"); return; }
    const event = this.navigationBySequence.get(state.navigationSequence);
    if (!event) { this.markNavigation("capture_observation_incomplete"); return; }
    const next = event.kind === "http_redirect"
      ? { ...event, destinationStatusCode: status, destinationObservedAt: observedAt }
      : { ...event, statusCode: status, responseObservedAt: observedAt };
    if (!this.updateNavigation(state.navigationSequence, next)) this.markNavigation("capture_budget_exceeded");
  }

  private updateNetwork(index: number, next: PublicAuditCaptureNetworkFactV2): boolean {
    const current = this.networkEvents[index];
    if (!current) return false;
    if (!this.reserveDelta(current, next)) { this.markNetwork("capture_budget_exceeded"); return false; }
    this.networkEvents[index] = next;
    return true;
  }

  private updateNavigation(sequence: number, next: NavigationFact): boolean {
    const current = this.navigationBySequence.get(sequence);
    if (!current) return false;
    if (!this.reserveDelta(current, next)) return false;
    const index = this.navigationEvents.findIndex((fact) => fact.sequence === sequence);
    if (index < 0) return false;
    this.navigationEvents[index] = next;
    this.navigationBySequence.set(sequence, next);
    return true;
  }

  private retain(row: PublicAuditCaptureNetworkFactV2): boolean {
    if (!this.reserveFact(row)) { this.markNetwork("capture_budget_exceeded"); return false; }
    if (!this.options.rowBudget.reserveSourceRow("network", this.options.branch, this.options.phase)) {
      this.markNetwork("capture_budget_exceeded");
      if (row.isMainDocument) this.markNavigation("capture_budget_exceeded");
      return false;
    }
    this.networkEvents.push(row);
    return true;
  }

  private retainNavigation(row: NavigationFact): boolean {
    if (!this.reserveFact(row) || !this.options.rowBudget.reserveNavigationEvent()) {
      this.markNavigation("capture_budget_exceeded");
      return false;
    }
    return true;
  }

  private reserveFact(value: unknown): boolean {
    const bytes = Buffer.byteLength(JSON.stringify(value), "utf8");
    if (bytes < 1 || bytes > 512 * 1024) return false;
    try { this.options.reserve(bytes); return true; } catch { return false; }
  }

  private reserveDelta(previous: unknown, next: unknown): boolean {
    void previous;
    return this.reserveFact(next);
  }

  private timestamp(): string | null {
    let date: Date;
    try { date = this.now(); } catch { this.markNetwork("capture_protocol_failed"); return null; }
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) { this.markNetwork("capture_protocol_failed"); return null; }
    const time = date.toISOString();
    if (this.lastObservedAt && time < this.lastObservedAt) { this.markNetwork("capture_observation_incomplete"); return null; }
    this.lastObservedAt = time;
    return time;
  }

  private markNetwork(cause: PublicAuditCaptureSourceCauseV2): void { this.networkCause ??= cause; }
  private markNavigation(cause: "capture_observation_incomplete" | "capture_protocol_failed" | "capture_budget_exceeded"): void { this.navigationCause ??= cause; }
  private isStopped(): boolean { return this.terminal || this.networkCause === "capture_budget_exceeded"; }
  private async cleanup(): Promise<boolean> {
    let cleanupFailed = false;
    for (const listener of this.listeners.splice(0)) {
      try { this.options.session.off(listener.name, listener.handler); } catch { cleanupFailed = true; }
    }
    const outcomes = await Promise.allSettled([this.options.session.send("Network.disable", {}), this.options.session.send("Page.disable", {})]);
    cleanupFailed ||= outcomes.some(({ status }) => status === "rejected");
    this.clearRawCorrelationState();
    return cleanupFailed;
  }

  private clearRawCorrelationState(): void {
    this.requests.clear();
    this.connections.clear();
    this.connectionSequences.clear();
    this.navigationBySequence.clear();
    this.mainFrameId = null;
    this.currentTopLevel = null;
  }

  private clearCapturedEvidence(): void {
    this.clearRawCorrelationState();
    this.networkEvents.length = 0;
    this.tlsFacts.length = 0;
    this.navigationEvents.length = 0;
  }

  private reserveSnapshotBytes(byteLength: number): void {
    if (!Number.isSafeInteger(byteLength) || byteLength < 1) {
      throw new Error("capture_budget_exceeded");
    }
    let remaining = byteLength;
    while (remaining > 0) {
      const chunk = Math.min(remaining, 512 * 1024);
      try { this.options.reserve(chunk); } catch { throw new Error("capture_budget_exceeded"); }
      remaining -= chunk;
    }
  }
}

function validateOptions(options: PublicAuditCdpObservationOptionsV2): void {
  if (!isRecord(options) || !UUID.test(options.analysisId) || !UUID.test(options.runId) || !UUID.test(options.requestId) ||
      new Set([options.analysisId, options.runId, options.requestId]).size !== 3 || !isHostname(options.requestedHostname) ||
      !isOneOf(["reject", "accept_withdraw"], options.branch) ||
      !isOneOf(["before_consent", "rejected", "accepted", "after_withdrawal"], options.phase) ||
      !isOneOf(["initial", "after_action", "after_reload"], options.checkpoint) ||
      !options.session || typeof options.session.send !== "function" || typeof options.session.on !== "function" ||
      typeof options.session.off !== "function" || typeof options.reserve !== "function" ||
      typeof options.tlsVerificationEnabled !== "boolean" ||
      !options.rowBudget || options.rowBudget.analysisId !== options.analysisId ||
      typeof options.rowBudget.reserveNavigationEvent !== "function" ||
      typeof options.rowBudget.reserveSourceRow !== "function" ||
      options.phase === "before_consent" && options.checkpoint !== "initial" ||
      options.phase !== "before_consent" && options.checkpoint === "initial" ||
      options.branch === "reject" && !["before_consent", "rejected"].includes(options.phase) ||
      options.branch === "accept_withdraw" && options.phase === "rejected") invalid("options");
}

function getMainFrameId(value: unknown): string {
  if (!isRecord(value) || !isRecord(value.frameTree) || !isRecord(value.frameTree.frame) ||
      typeof value.frameTree.frame.id !== "string" || value.frameTree.frame.id.length === 0) invalid("frame_tree");
  return value.frameTree.frame.id;
}

function parseOrigin(rawUrl: string): { hostname: string; scheme: "http" | "https" } | null {
  if (Buffer.byteLength(rawUrl, "utf8") > MAX_FIELD_BYTES) return null;
  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol) || url.username || url.password) return null;
    const hostname = normalizeHostname(url.hostname);
    return { hostname, scheme: url.protocol === "https:" || url.protocol === "wss:" ? "https" : "http" };
  } catch { return null; }
}

function normalizeHttpMethod(value: unknown): PublicAuditCaptureNetworkFactV2["method"] | null {
  if (typeof value !== "string" || value.length > 64 || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/u.test(value)) return null;
  switch (value) {
    case "GET": case "HEAD": case "POST": case "PUT": case "PATCH": case "DELETE": case "OPTIONS":
      return value;
    default:
      return "OTHER";
  }
}

function projectHeaders(raw: unknown, scheme: "http" | "https"): NonNullable<PublicAuditCaptureNetworkFactV2["securityHeaders"]> | null {
  if (scheme !== "https" || !isRecord(raw) || Object.keys(raw).length > 200) return null;
  const allowed = new Set(["strict-transport-security", "x-content-type-options", "x-frame-options", "content-security-policy", "referrer-policy"]);
  const recognized: Record<string, string> = {};
  let totalBytes = 0;
  for (const [key, value] of Object.entries(raw)) {
    if (key.length > 256 || typeof value !== "string") return null;
    totalBytes += Buffer.byteLength(key, "utf8") + Buffer.byteLength(value, "utf8");
    if (totalBytes > MAX_FIELD_BYTES) return null;
    if (allowed.has(key.toLowerCase())) recognized[key] = value;
  }
  const assessment = assessSecurityHeaders(recognized, scheme);
  return assessment.evidence ? {
    hsts: assessment.evidence.hsts,
    nosniff: assessment.evidence.nosniff,
    frameProtection: assessment.evidence.frameProtection,
    referrerPolicy: assessment.evidence.referrerPolicy,
    csp: assessment.evidence.csp,
  } : null;
}

function certificateMatchesHost(security: Record<string, unknown>, hostname: string): "match" | "mismatch" | "unknown" {
  const sans = security.sanList;
  if (!Array.isArray(sans) || sans.length === 0 || sans.length > 100 || sans.some((item) => typeof item !== "string" || item.length > 253)) return "unknown";
  return sans.some((san) => matchesSan(san as string, hostname)) ? "match" : "mismatch";
}

function matchesSan(san: string, hostname: string): boolean {
  const normalized = san.toLowerCase().replace(/\.$/u, "");
  if (normalized === hostname) return true;
  if (!normalized.startsWith("*.")) return false;
  const suffix = normalized.slice(2);
  if (!isHostname(suffix)) return false;
  const prefix = hostname.slice(0, -(suffix.length + 1));
  return prefix.length > 0 && !prefix.includes(".") && hostname.endsWith(`.${suffix}`);
}

function mapResourceType(value: string): PublicAuditCaptureNetworkFactV2["resourceType"] {
  const mapping: Record<string, PublicAuditCaptureNetworkFactV2["resourceType"]> = {
    Document: "document", Stylesheet: "stylesheet", Image: "image", Media: "media", Font: "font",
    Script: "script", TextTrack: "texttrack", XHR: "xhr", Fetch: "fetch", EventSource: "eventsource",
    WebSocket: "websocket", Manifest: "manifest",
  };
  return mapping[value] ?? "other";
}

function mapProtocol(value: string): PublicAuditCaptureTlsFactV2["protocol"] {
  if (value === "TLS 1.0") return "TLSv1";
  if (value === "TLS 1.1") return "TLSv1.1";
  if (value === "TLS 1.2") return "TLSv1.2";
  if (value === "TLS 1.3") return "TLSv1.3";
  return "other";
}

function initiator(value: unknown): NonNullable<NavigationFact["initiatorType"]> {
  if (!isRecord(value) || typeof value.type !== "string") return "unknown";
  if (value.type === "script" || value.type === "parser") return value.type;
  return "other";
}

function attributionOf(value: PublicAuditCdpObservationAttributionV2) {
  return {
    analysisId: value.analysisId,
    runId: value.runId,
    requestId: value.requestId,
    requestedHostname: value.requestedHostname,
    branch: value.branch,
    phase: value.phase,
    checkpoint: value.checkpoint,
  };
}

function navigationAttributionOf(value: PublicAuditCdpObservationAttributionV2) {
  return { branch: value.branch, phase: value.phase, checkpoint: value.checkpoint };
}

function isHttpStatusRecord(value: unknown): value is Record<string, unknown> & { status: number } {
  return isRecord(value) && isInteger(value.status, 100, 599);
}
function isInteger(value: unknown, min: number, max: number): value is number { return Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max; }
function isHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { return normalizeHostname(value) === value; } catch { return false; }
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T { return typeof value === "string" && values.includes(value as T); }
function invalid(code: string): never { throw new Error(`public_audit_cdp_observation_v2_${code}`); }
