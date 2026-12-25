import { normalizeHostname, PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2 } from "@desarrolloseguro/core";

export type PublicAuditNavigationBranchV2 = "reject" | "accept_withdraw";
export type PublicAuditNavigationPhaseV2 = "before_consent" | "rejected" | "accepted" | "after_withdrawal";
export type PublicAuditNavigationCheckpointV2 = "initial" | "after_action" | "after_reload";
export type PublicAuditNavigationInitiatorV2 = "script" | "parser" | "other" | "unknown";
export type PublicAuditNavigationCauseV2 = "capture_observation_incomplete" | "capture_protocol_failed" | "capture_budget_exceeded"
  | "accept_withdraw_not_executed_in_version";

type Attribution = {
  branch: PublicAuditNavigationBranchV2;
  phase: PublicAuditNavigationPhaseV2;
  checkpoint: PublicAuditNavigationCheckpointV2;
};

type Coverage = Attribution & { status: "complete" | "incomplete"; causeCode: PublicAuditNavigationCauseV2 | null };

type NavigationFact = Attribution & {
  sequence: number;
  kind: "requested_document" | "http_redirect" | "document_navigation";
  observedAt: string;
  responseObservedAt: string | null;
  destinationStatusCode: number | null;
  destinationObservedAt: string | null;
  fromHostname: string | null;
  fromScheme: "http" | "https" | null;
  toHostname: string | null;
  toScheme: "http" | "https" | null;
  statusCode: number | null;
  initiatorType: PublicAuditNavigationInitiatorV2 | null;
  sourceSequence: number | null;
  destinationSequence: number | null;
};

export type PublicAuditNavigationFactsV2 = {
  contractVersion: 2;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  coverage: Coverage[];
  events: NavigationFact[];
};

export interface PublicAuditNavigationCdpSessionV2 {
  send(method: string, params: Record<string, unknown>): Promise<unknown>;
  on(eventName: string, listener: (payload: unknown) => void): void;
  off(eventName: string, listener: (payload: unknown) => void): void;
}

export type PublicAuditNavigationCaptureOptionsV2 = Attribution & {
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  session: PublicAuditNavigationCdpSessionV2;
  now?: () => Date;
};

type Hop = { sequence: number; hostname: string; scheme: "http" | "https"; loaderId: string };
type Listener = { name: string; handler: (value: unknown) => void };
const MAX_DOCUMENT_REQUESTS = 400;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const COVERAGE: readonly Attribution[] = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "reject", phase: "rejected", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" },
];

/** Observes top-level CDP document transitions and drops all raw CDP IDs and URLs at snapshot time. */
export class PublicAuditNavigationFactsCaptureV2 {
  private readonly options: PublicAuditNavigationCaptureOptionsV2;
  private readonly session: PublicAuditNavigationCdpSessionV2;
  private readonly listeners: Listener[] = [];
  private readonly hops = new Map<string, Hop>();
  private readonly facts: NavigationFact[] = [];
  private readonly coverage: Coverage;
  private readonly now: () => Date;
  private mainFrameId: string | null = null;
  private currentDocument: Hop | null = null;
  private nextSequence = 0;
  private started = false;
  private closed = false;
  private causeCode: PublicAuditNavigationCauseV2 | null = null;
  private lastObservedAt: string | null = null;

  constructor(options: PublicAuditNavigationCaptureOptionsV2) {
    this.options = options;
    this.session = options.session;
    this.now = options.now ?? (() => new Date());
    this.coverage = { branch: options.branch, phase: options.phase, checkpoint: options.checkpoint,
      status: "incomplete", causeCode: "capture_observation_incomplete" };
    validateOptions(options);
  }

  async start(): Promise<void> {
    if (this.started || this.closed) throw new Error("public_audit_navigation_facts_v2_state_invalid");
    this.started = true;
    try {
      await this.session.send("Page.enable", {});
      const tree = await this.session.send("Page.getFrameTree", {});
      this.mainFrameId = getMainFrameId(tree);
      this.listen("Network.requestWillBeSent", (value) => this.onRequest(value));
      this.listen("Network.responseReceived", (value) => this.onResponse(value));
      this.listen("Network.loadingFailed", (value) => this.onLoadingFailed(value));
      await this.session.send("Network.enable", {});
    } catch {
      this.markIncomplete("capture_protocol_failed");
      throw new Error("public_audit_navigation_facts_v2_start_failed");
    }
  }

  snapshot(): PublicAuditNavigationFactsV2 {
    if (this.facts.length > 0 && this.facts.every((fact) => fact.kind === "requested_document"
        ? fact.statusCode !== null
        : fact.kind === "http_redirect"
          ? fact.destinationStatusCode !== null
          : fact.statusCode !== null) && this.causeCode === null) {
      this.coverage.status = "complete";
      this.coverage.causeCode = null;
    } else {
      this.coverage.status = "incomplete";
      this.coverage.causeCode ??= "capture_observation_incomplete";
    }
    return parsePublicAuditNavigationFactsV2({
      contractVersion: 2,
      analysisId: this.options.analysisId,
      runId: this.options.runId,
      requestId: this.options.requestId,
      requestedHostname: this.options.requestedHostname,
      coverage: [this.coverage],
      events: this.facts,
    });
  }

  async close(): Promise<PublicAuditNavigationFactsV2> {
    if (!this.closed) {
      this.closed = true;
      for (const listener of this.listeners.splice(0)) this.session.off(listener.name, listener.handler);
      if (this.started) {
        await Promise.allSettled([
          this.session.send("Network.disable", {}),
          this.session.send("Page.disable", {}),
        ]);
      }
      this.hops.clear();
      this.currentDocument = null;
    }
    return this.snapshot();
  }

  private listen(name: string, handler: (value: unknown) => void): void {
    this.session.on(name, handler);
    this.listeners.push({ name, handler });
  }

  private onRequest(value: unknown): void {
    if (!isRecord(value) || value.type !== "Document") return;
    if (typeof value.frameId !== "string") { this.markIncomplete("capture_observation_incomplete"); return; }
    if (value.frameId !== this.mainFrameId) return;
    if (typeof value.requestId !== "string" || typeof value.loaderId !== "string" || !isRecord(value.request) ||
        typeof value.request.url !== "string") { this.markIncomplete("capture_observation_incomplete"); return; }
    const target = parseSafeOrigin(value.request.url);
    if (!target) { this.markIncomplete("capture_observation_incomplete"); return; }
    if (!this.currentDocument && !this.hops.has(value.requestId) && target.hostname !== this.options.requestedHostname) {
      this.markIncomplete("capture_observation_incomplete");
      return;
    }
    if (!this.currentDocument && !this.hops.has(value.requestId) && this.options.phase === "before_consent" &&
        target.scheme !== "https") {
      this.markIncomplete("capture_observation_incomplete");
      return;
    }
    if (this.nextSequence >= MAX_DOCUMENT_REQUESTS) { this.markIncomplete("capture_budget_exceeded"); return; }

    const observedAt = this.timestamp();
    if (!observedAt) return;
    const previous = this.hops.get(value.requestId);
    const sequence = ++this.nextSequence;
    if (previous && value.redirectResponse !== undefined) {
      if (!isRecord(value.redirectResponse) || !isHttpStatus(value.redirectResponse.status)) {
        this.markIncomplete("capture_observation_incomplete");
        return;
      }
      this.completePriorResponse(previous.sequence, value.redirectResponse.status, observedAt);
      this.facts.push(this.fact({
        sequence, kind: "http_redirect", observedAt, responseObservedAt: observedAt,
        destinationStatusCode: null, destinationObservedAt: null,
        fromHostname: previous.hostname, fromScheme: previous.scheme, toHostname: target.hostname, toScheme: target.scheme,
        statusCode: value.redirectResponse.status, initiatorType: null,
        sourceSequence: previous.sequence, destinationSequence: sequence,
      }));
    } else if (previous) {
      this.markIncomplete("capture_observation_incomplete");
      return;
    } else if (!this.currentDocument) {
      this.facts.push(this.fact({
        sequence, kind: "requested_document", observedAt, responseObservedAt: null,
        destinationStatusCode: null, destinationObservedAt: null,
        fromHostname: target.hostname, fromScheme: target.scheme, toHostname: null, toScheme: null,
        statusCode: null, initiatorType: null, sourceSequence: null, destinationSequence: null,
      }));
    } else if (value.loaderId !== this.currentDocument.loaderId) {
      const initiatorType = parseInitiator(value.initiator);
      this.facts.push(this.fact({
        sequence, kind: "document_navigation", observedAt, responseObservedAt: null,
        destinationStatusCode: null, destinationObservedAt: null,
        fromHostname: this.currentDocument.hostname, fromScheme: this.currentDocument.scheme,
        toHostname: target.hostname, toScheme: target.scheme, statusCode: null, initiatorType,
        sourceSequence: this.currentDocument.sequence, destinationSequence: sequence,
      }));
    } else {
      this.markIncomplete("capture_observation_incomplete");
      return;
    }
    const hop = { sequence, hostname: target.hostname, scheme: target.scheme, loaderId: value.loaderId };
    this.hops.set(value.requestId, hop);
  }

  private onResponse(value: unknown): void {
    if (!isRecord(value) || value.type !== "Document" || typeof value.frameId !== "string" ||
        value.frameId !== this.mainFrameId) return;
    if (typeof value.requestId !== "string" || !isRecord(value.response) || !isHttpStatus(value.response.status)) {
      this.markIncomplete("capture_observation_incomplete");
      return;
    }
    const hop = this.hops.get(value.requestId);
    if (!hop) { this.markIncomplete("capture_observation_incomplete"); return; }
    const observedAt = this.timestamp();
    if (!observedAt) return;
    const requested = this.facts.find((fact) => fact.kind === "requested_document" && fact.sequence === hop.sequence);
    const navigation = this.facts.find((fact) => fact.kind === "document_navigation" && fact.sequence === hop.sequence);
    const redirect = this.facts.find((fact) => fact.kind === "http_redirect" && fact.destinationSequence === hop.sequence);
    if (requested) {
      requested.statusCode = value.response.status;
      requested.responseObservedAt = observedAt;
    } else if (navigation) {
      navigation.statusCode = value.response.status;
      navigation.responseObservedAt = observedAt;
    } else if (redirect) {
      redirect.destinationStatusCode = value.response.status;
      redirect.destinationObservedAt = observedAt;
    } else {
      this.markIncomplete("capture_observation_incomplete");
      return;
    }
    this.currentDocument = hop;
  }

  private onLoadingFailed(value: unknown): void {
    if (!isRecord(value) || typeof value.requestId !== "string") return;
    const hop = this.hops.get(value.requestId);
    if (hop && this.facts.some((fact) => fact.sequence === hop.sequence && fact.statusCode === null)) {
      this.markIncomplete("capture_observation_incomplete");
    }
  }

  private completePriorResponse(sequence: number, status: number, observedAt: string): void {
    const previous = this.facts.find((fact) => fact.sequence === sequence &&
      (fact.kind === "requested_document" || fact.kind === "document_navigation"));
    if (previous && previous.statusCode === null) {
      previous.statusCode = status;
      previous.responseObservedAt = observedAt;
    }
    const previousRedirect = this.facts.find((fact) => fact.kind === "http_redirect" && fact.destinationSequence === sequence);
    if (previousRedirect && previousRedirect.destinationStatusCode === null) {
      previousRedirect.destinationStatusCode = status;
      previousRedirect.destinationObservedAt = observedAt;
    }
  }

  private fact(fields: Omit<NavigationFact, keyof Attribution>): NavigationFact {
    return { ...this.attribution(), ...fields };
  }

  private attribution(): Attribution {
    return { branch: this.options.branch, phase: this.options.phase, checkpoint: this.options.checkpoint };
  }

  private timestamp(): string | null {
    const date = this.now();
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
      this.markIncomplete("capture_protocol_failed");
      return null;
    }
    const observedAt = date.toISOString();
    if (this.lastObservedAt !== null && observedAt < this.lastObservedAt) {
      this.markIncomplete("capture_observation_incomplete");
      return null;
    }
    this.lastObservedAt = observedAt;
    return observedAt;
  }

  private markIncomplete(cause: PublicAuditNavigationCauseV2): void {
    this.causeCode ??= cause;
  }
}

/** Strict parser for the sanitized V2 navigation envelope. */
export function parsePublicAuditNavigationFactsV2(input: unknown): PublicAuditNavigationFactsV2 {
  try {
    if (!isRecord(input) || !exactKeys(input, ["contractVersion", "analysisId", "runId", "requestId", "requestedHostname", "coverage", "events"]) ||
        input.contractVersion !== 2 || !validUuid(input.analysisId) || !validUuid(input.runId) || !validUuid(input.requestId) ||
        input.analysisId === input.runId || input.analysisId === input.requestId || input.runId === input.requestId ||
        !isHostname(input.requestedHostname) || !Array.isArray(input.coverage) || input.coverage.length < 1 ||
        input.coverage.length > COVERAGE.length || !Array.isArray(input.events) || input.events.length > MAX_DOCUMENT_REQUESTS) invalid();
    const coverage = input.coverage.map(parseCoverage);
    const keys = new Set<string>();
    for (const item of coverage) {
      const key = attributionKey(item);
      if (keys.has(key)) invalid();
      keys.add(key);
    }
    const events = input.events.map((row) => parseFact(row, keys));
    validateEventCorrelations(events, input.requestedHostname);
    for (const item of coverage.filter((row) => row.status === "complete")) {
      const attributable = events.filter((event) => attributionKey(event) === attributionKey(item));
      if (!attributable.some((event) => event.kind === "requested_document") ||
          attributable.some((event) => event.kind === "requested_document" && event.statusCode === null) ||
          attributable.some((event) => event.kind === "http_redirect" && event.destinationStatusCode === null) ||
          attributable.some((event) => event.kind === "document_navigation" && event.statusCode === null)) invalid();
    }
    return { contractVersion: 2, analysisId: input.analysisId, runId: input.runId, requestId: input.requestId,
      requestedHostname: input.requestedHostname, coverage, events };
  } catch {
    throw new Error("public_audit_navigation_facts_v2_invalid");
  }
}

/** `accept_withdraw` no se ejecuta en esta versión: solo sus fases accepted y after_withdrawal admiten la causa propia. */
function isNotExecutedCoverage(value: Record<string, unknown>): boolean {
  return value.causeCode === PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2 && value.branch === "accept_withdraw" &&
    (value.phase === "accepted" || value.phase === "after_withdrawal");
}

function parseCoverage(value: unknown): Coverage {
  if (!isRecord(value) || !exactKeys(value, ["branch", "phase", "checkpoint", "status", "causeCode"]) ||
      !isOneOf(["reject", "accept_withdraw"], value.branch) ||
      !isOneOf(["before_consent", "rejected", "accepted", "after_withdrawal"], value.phase) ||
      !isOneOf(["initial", "after_action", "after_reload"], value.checkpoint) ||
      !isOneOf(["complete", "incomplete"], value.status) ||
      !isOneOf(["capture_observation_incomplete", "capture_protocol_failed", "capture_budget_exceeded"], value.causeCode) &&
        value.causeCode !== null && !isNotExecutedCoverage(value) ||
      value.status === "complete" && value.causeCode !== null || value.status === "incomplete" && value.causeCode === null ||
      !COVERAGE.some((row) => attributionKey(row) === attributionKey(value as unknown as Attribution))) invalid();
  return value as unknown as Coverage;
}

function parseFact(value: unknown, coverageKeys: ReadonlySet<string>): NavigationFact {
  const keys = ["branch", "phase", "checkpoint", "sequence", "kind", "observedAt", "responseObservedAt",
    "destinationStatusCode", "destinationObservedAt", "fromHostname", "fromScheme", "toHostname", "toScheme",
    "statusCode", "initiatorType", "sourceSequence", "destinationSequence"];
  if (!isRecord(value) || !exactKeys(value, keys) || !isOneOf(["reject", "accept_withdraw"], value.branch) ||
      !isOneOf(["before_consent", "rejected", "accepted", "after_withdrawal"], value.phase) ||
      !isOneOf(["initial", "after_action", "after_reload"], value.checkpoint) ||
      !COVERAGE.some((row) => attributionKey(row) === attributionKey(value as unknown as Attribution)) ||
      !coverageKeys.has(attributionKey(value as unknown as Attribution)) ||
      !isInt(value.sequence, 1, MAX_DOCUMENT_REQUESTS) ||
      !isOneOf(["requested_document", "http_redirect", "document_navigation"], value.kind) ||
      !isUtc(value.observedAt) || value.responseObservedAt !== null && !isUtc(value.responseObservedAt) ||
      value.destinationStatusCode !== null && !isHttpStatus(value.destinationStatusCode) ||
      value.destinationObservedAt !== null && !isUtc(value.destinationObservedAt) ||
      value.fromHostname !== null && !isHostname(value.fromHostname) ||
      value.toHostname !== null && !isHostname(value.toHostname) ||
      value.fromScheme !== null && !isOneOf(["http", "https"], value.fromScheme) ||
      value.toScheme !== null && !isOneOf(["http", "https"], value.toScheme) ||
      value.statusCode !== null && !isHttpStatus(value.statusCode) ||
      value.initiatorType !== null && !isOneOf(["script", "parser", "other", "unknown"], value.initiatorType) ||
      value.sourceSequence !== null && !isInt(value.sourceSequence, 1, MAX_DOCUMENT_REQUESTS) ||
      value.destinationSequence !== null && !isInt(value.destinationSequence, 1, MAX_DOCUMENT_REQUESTS)) invalid();
  if ((value.statusCode === null) !== (value.responseObservedAt === null) ||
      (value.destinationStatusCode === null) !== (value.destinationObservedAt === null)) invalid();
  if (value.kind === "requested_document") {
    if (!isHostname(value.fromHostname) || !isOneOf(["http", "https"], value.fromScheme) ||
        value.toHostname !== null || value.toScheme !== null ||
        value.initiatorType !== null || value.sourceSequence !== null || value.destinationSequence !== null ||
        value.destinationStatusCode !== null) invalid();
  } else {
    if (!isHostname(value.fromHostname) || !isHostname(value.toHostname) ||
        !isOneOf(["http", "https"], value.fromScheme) || !isOneOf(["http", "https"], value.toScheme)) invalid();
    if (value.kind === "http_redirect") {
      if (value.statusCode === null || value.responseObservedAt === null || value.initiatorType !== null ||
          !isInt(value.sourceSequence, 1, value.sequence - 1) || value.destinationSequence !== value.sequence) invalid();
    } else if (!isInt(value.sourceSequence, 1, value.sequence - 1) || value.destinationSequence !== value.sequence ||
        value.destinationStatusCode !== null || value.statusCode !== null && value.responseObservedAt === null ||
        value.initiatorType === null) invalid();
  }
  return value as unknown as NavigationFact;
}

function validateEventCorrelations(events: NavigationFact[], requestedHostname: string): void {
  const streams = new Map<string, NavigationFact[]>();
  for (const fact of events) {
    const key = attributionKey(fact);
    const stream = streams.get(key) ?? [];
    stream.push(fact);
    streams.set(key, stream);
  }
  for (const stream of streams.values()) {
    const sequenceHost = new Map<number, string>();
    let previousSequence = 0;
    let previousTime = "";
    for (const fact of stream) {
      if (fact.sequence <= previousSequence || fact.observedAt < previousTime) invalid();
      previousSequence = fact.sequence;
      previousTime = fact.observedAt;
      if (fact.responseObservedAt !== null && fact.responseObservedAt < fact.observedAt) invalid();
      if (fact.destinationObservedAt !== null && fact.responseObservedAt !== null &&
          fact.destinationObservedAt < fact.responseObservedAt) invalid();
      if (fact.kind === "requested_document") {
        if (sequenceHost.size > 0 || fact.sequence !== 1 || fact.fromHostname !== requestedHostname ||
            fact.phase === "before_consent" && fact.checkpoint === "initial" && fact.fromScheme !== "https") invalid();
        sequenceHost.set(fact.sequence, fact.fromHostname!);
        continue;
      }
      if (fact.kind === "http_redirect") {
        const sourceHostname = sequenceHost.get(fact.sourceSequence!);
        if (sourceHostname !== fact.fromHostname || fact.destinationSequence !== fact.sequence) invalid();
        sequenceHost.set(fact.destinationSequence!, fact.toHostname!);
        continue;
      }
      if (fact.kind === "document_navigation") {
        if (sequenceHost.get(fact.sourceSequence!) !== fact.fromHostname || fact.destinationSequence !== fact.sequence) invalid();
        sequenceHost.set(fact.destinationSequence!, fact.toHostname!);
      }
    }
  }
}

function getMainFrameId(value: unknown): string {
  if (!isRecord(value) || !isRecord(value.frameTree) || !isRecord(value.frameTree.frame) ||
      typeof value.frameTree.frame.id !== "string") throw new Error("public_audit_navigation_main_frame_missing");
  return value.frameTree.frame.id;
}

function parseSafeOrigin(value: string): { hostname: string; scheme: "http" | "https" } | null {
  try {
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username !== "" || url.password !== "") return null;
    return { hostname: normalizeHostname(url.hostname), scheme: url.protocol.slice(0, -1) as "http" | "https" };
  } catch { return null; }
}

function parseInitiator(value: unknown): PublicAuditNavigationInitiatorV2 {
  if (!isRecord(value) || typeof value.type !== "string") return "unknown";
  if (value.type === "script" || value.type === "parser") return value.type;
  return value.type === "other" ? "other" : "unknown";
}

function validateOptions(options: PublicAuditNavigationCaptureOptionsV2): void {
  if (!validUuid(options.analysisId) || !validUuid(options.runId) || !validUuid(options.requestId) ||
      options.analysisId === options.runId || options.analysisId === options.requestId || options.runId === options.requestId ||
      !isHostname(options.requestedHostname) || !COVERAGE.some((row) => attributionKey(row) === attributionKey(options))) {
    throw new Error("public_audit_navigation_facts_v2_options_invalid");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
function isOneOf(values: readonly string[], value: unknown): boolean {
  return typeof value === "string" && values.includes(value);
}
function isInt(value: unknown, min: number, max: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
}
function isHttpStatus(value: unknown): value is number { return isInt(value, 100, 599); }
function isHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { return normalizeHostname(value) === value; } catch { return false; }
}
function validUuid(value: unknown): value is string { return typeof value === "string" && UUID.test(value); }
function isUtc(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
function attributionKey(value: Attribution): string { return `${value.branch}:${value.phase}:${value.checkpoint}`; }
function invalid(): never { throw new Error("public_audit_navigation_facts_v2_invalid"); }
