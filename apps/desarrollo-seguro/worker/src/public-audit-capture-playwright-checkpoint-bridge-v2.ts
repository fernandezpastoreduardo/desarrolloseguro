import { normalizeHostname, parseScanTargetUrl } from "@desarrolloseguro/core";
import {
  producePublicAuditCaptureCheckpointV2,
  type PublicAuditCaptureProducerSnapshotV2,
} from "./public-audit-capture-producer-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";
import type {
  PublicAuditCaptureAttributionV2,
  PublicAuditCaptureBranchV2,
} from "./public-audit-capture-session-v2.js";
import type {
  PublicAuditCapturePlaywrightCdpAdapterV2,
  PublicAuditCapturePlaywrightCdpWindowV2,
  PublicAuditCapturePlaywrightPageV2,
} from "./public-audit-capture-playwright-cdp-adapter-v2.js";
import { createPublicAuditCapturePlaywrightCdpAdapterV2 } from "./public-audit-capture-playwright-cdp-adapter-v2.js";
import type { PublicAuditCdpObservationSnapshotV2 } from "./public-audit-cdp-observation-v2.js";
import type { PublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";
import type { PublicAuditCaptureCheckpointAggregationDependenciesV2 } from "./public-audit-capture-checkpoints-v2.js";
import type { PublicAuditCaptureBrowserAdapterV2 } from "./docker-public-audit-capture-session-opener-v2.js";

const CHECKPOINT: Readonly<PublicAuditCaptureAttributionV2> = Object.freeze({
  branch: "reject", phase: "before_consent", checkpoint: "initial",
});
const MAX_NAVIGATION_TIMEOUT_MS = 12_000;
const CLEANUP_TIMEOUT_MS = 3_000;
const INPUT_KEYS = [
  "page", "analysisId", "runId", "requestId", "requestedHostname", "targetUrl", "branch", "deadlineAt",
  "signal", "rowBudget", "reserve", "allocate", "now", "nowDate",
];
const ATTRIBUTION_KEYS = ["branch", "phase", "checkpoint"];
const OBSERVATION_KEYS = [
  "analysisId", "runId", "requestId", "requestedHostname", "branch", "phase", "checkpoint",
  "observedAt", "network", "tls", "headers", "navigationFacts",
];
const DNS_KEYS = ["branch", "phase", "checkpoint", "coverage", "facts", "aaaaObserved"];
const DNS_CAUSES = [
  "dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked",
  "capture_observation_incomplete", "capture_protocol_failed", "capture_budget_exceeded",
];
const NETWORK_FACT_KEYS = [
  "branch", "sequence", "documentSequence", "connectionSequence", "phaseAtStart", "checkpoint", "responsePhase",
  "hostname", "scheme", "method", "resourceType", "isMainDocument", "outcome", "statusCode", "redirect", "securityHeaders", "observedAt",
];
const REDIRECT_KEYS = ["toHostname", "toScheme", "followed"];
const SECURITY_HEADERS_KEYS = ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"];
const TLS_FACT_KEYS = ["branch", "connectionSequence", "hostname", "observedPhase", "checkpoint", "protocol", "certificate", "hostnameMatch", "observedAt"];
const NAVIGATION_KEYS = ["contractVersion", "analysisId", "runId", "requestId", "requestedHostname", "coverage", "events"];
const NAVIGATION_COVERAGE_KEYS = ["branch", "phase", "checkpoint", "status", "causeCode"];
const NAVIGATION_EVENT_KEYS = [
  "branch", "phase", "checkpoint", "sequence", "kind", "observedAt", "responseObservedAt", "destinationStatusCode",
  "destinationObservedAt", "fromHostname", "fromScheme", "toHostname", "toScheme", "statusCode", "initiatorType",
  "sourceSequence", "destinationSequence",
];
const PROJECTION_ENVELOPE_BYTES = 2_048;
const PROJECTION_BYTES_PER_ROW = 1_024;
const MAX_RESERVATION_CHUNK_BYTES = 512 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export type PublicAuditCapturePlaywrightNavigationResponseV2 = { status(): number };

export type PublicAuditCapturePlaywrightCheckpointPageV2 = PublicAuditCapturePlaywrightPageV2 & {
  url(): string;
  goto(
    url: string,
    options: { waitUntil: "domcontentloaded"; timeout: number },
  ): Promise<PublicAuditCapturePlaywrightNavigationResponseV2 | null>;
  close(): Promise<void>;
};

export type PublicAuditCapturePlaywrightCheckpointBridgeOptionsV2 = {
  page: PublicAuditCapturePlaywrightCheckpointPageV2;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  targetUrl: string;
  branch: PublicAuditCaptureBranchV2;
  deadlineAt: number;
  signal: AbortSignal;
  rowBudget: PublicAuditCaptureFactsRowBudgetV2;
  reserve(byteLength: number): void;
  allocate: PublicAuditCaptureCheckpointAggregationDependenciesV2["allocate"];
  now(): number;
  nowDate(): Date;
};

type CaptureScope = {
  signal: AbortSignal;
  interruption(): "capture_cancelled" | "capture_timeout" | null;
  wait<T>(operation: Promise<T>): Promise<{ status: "resolved"; value: T } | { status: "rejected" }>;
  dispose(): void;
};

/** Bridges one initial Playwright navigation to CDP and the strict checkpoint producer. */
export function createPublicAuditCapturePlaywrightCheckpointBridgeV2(
  options: PublicAuditCapturePlaywrightCheckpointBridgeOptionsV2,
): PublicAuditCaptureBrowserAdapterV2 {
  validateOptions(options);
  let state: "ready" | "capturing" | "captured" | "closed" = "ready";
  let activeAdapter: PublicAuditCapturePlaywrightCdpAdapterV2 | undefined;
  let activeWindow: PublicAuditCapturePlaywrightCdpWindowV2 | undefined;
  let pendingObservation: object | undefined;
  let pendingNavigationStatus: number | null = null;
  let composed = false;
  let pageClosePromise: Promise<void> | undefined;
  let adapterClosePromise: Promise<void> | undefined;
  let closePromise: Promise<void> | undefined;

  const closePage = (): Promise<void> => {
    pageClosePromise ??= withCleanupTimeout(Promise.resolve().then(() => options.page.close()));
    return pageClosePromise;
  };

  const closeWindow = async (): Promise<void> => {
    const window = activeWindow;
    activeWindow = undefined;
    if (window) await withCleanupTimeout(window.close());
  };

  const closeAdapter = (): Promise<void> => {
    adapterClosePromise ??= activeAdapter
      ? withCleanupTimeout(activeAdapter.close())
      : Promise.resolve();
    return adapterClosePromise;
  };

  const cleanup = async (): Promise<void> => {
    const failures: PromiseSettledResult<void>[] = await Promise.allSettled([
      closeWindow(), closeAdapter(), closePage(),
    ]);
    if (failures.some((result) => result.status === "rejected")) {
      throw new Error("capture_cleanup_failed");
    }
    state = "closed";
  };

  const onParentAbort = (): void => {
    void closePage().catch(() => {});
  };
  options.signal.addEventListener("abort", onParentAbort, { once: true });

  return {
    async captureCheckpoint(attribution, context) {
      validateCaptureInput(attribution, context, options, state);
      state = "capturing";
      const timeoutMs = Math.min(MAX_NAVIGATION_TIMEOUT_MS, Math.floor(options.deadlineAt - safeNow(options.now)));
      if (timeoutMs < 1) {
        state = "closed";
        await cleanupOrThrow(cleanup);
        throw new Error("capture_timeout");
      }

      const scope = createCaptureScope(context.signal, timeoutMs, closePage);
      let navigationPromise: Promise<PublicAuditCapturePlaywrightNavigationResponseV2 | null> | undefined;
      let successful = false;
      let navigationStatus: number | null = null;
      try {
        activeAdapter = createPublicAuditCapturePlaywrightCdpAdapterV2({
          page: options.page,
          analysisId: options.analysisId,
          runId: options.runId,
          requestId: options.requestId,
          requestedHostname: options.requestedHostname,
          branch: options.branch,
          rowBudget: options.rowBudget,
          reserve: context.reserve,
          tlsVerificationEnabled: true,
          signal: scope.signal,
          now: options.nowDate,
        });
        const opening = scope.wait(activeAdapter.begin(CHECKPOINT));
        const opened = await opening;
        if (opened.status === "rejected") throw new Error("capture_observation_failed");
        activeWindow = opened.value;
        throwIfInterrupted(scope, options);

        navigationPromise = Promise.resolve().then(() => options.page.goto(options.targetUrl, {
          waitUntil: "domcontentloaded",
          timeout: timeoutMs,
        }));
        const navigation = await scope.wait(navigationPromise);
        throwIfInterrupted(scope, options);
        if (navigation.status === "resolved" && navigation.value !== null) {
          navigationStatus = safeResponseStatus(navigation.value);
        }

        const snapshot = await scope.wait(activeWindow.snapshot());
        throwIfInterrupted(scope, options);
      if (snapshot.status === "rejected" || !isObservationSnapshot(snapshot.value)) {
          throw new Error("capture_observation_failed");
        }
        pendingObservation = snapshot.value;
        pendingNavigationStatus = navigationStatus;
        await closeWindow();
        await closeAdapter();
        state = "captured";
        successful = true;
        return snapshot.value;
      } catch (error) {
        const failure = scope.interruption() ?? stableCaptureError(error);
        const cleanupFailed = await cleanupAfterFailure(cleanup, navigationPromise);
        if (cleanupFailed) {
          const propagated = new Error("capture_cleanup_failed", { cause: error });
          Object.defineProperty(propagated, "cause", { value: new Error("capture_cleanup_failed"), configurable: true });
          throw propagated;
        }
        const propagated = new Error(failure, { cause: error });
        Object.defineProperty(propagated, "cause", { value: new Error(failure), configurable: true });
        throw propagated;
      } finally {
        scope.dispose();
        if (!successful) state = "closed";
      }
    },

    composeCheckpoint(attribution, observation, dnsFacts): PublicAuditCaptureCheckpointResultV2 {
      if (options.signal.aborted) throw new Error("capture_cancelled");
      if (safeNow(options.now) >= options.deadlineAt) throw new Error("capture_timeout");
      if (state !== "captured" || composed || !sameAttribution(attribution, CHECKPOINT) ||
          observation !== pendingObservation || !isObservationSnapshot(observation) ||
          !isDnsEnvelope(dnsFacts) || !sameAttribution(dnsFacts, CHECKPOINT) ||
          observation.analysisId !== options.analysisId || observation.runId !== options.runId ||
          observation.requestId !== options.requestId || observation.requestedHostname !== options.requestedHostname ||
          observation.branch !== CHECKPOINT.branch || observation.phase !== CHECKPOINT.phase ||
          observation.checkpoint !== CHECKPOINT.checkpoint) {
        throw new Error("capture_protocol_failed");
      }
      composed = true;
      try {
        reserveProjection(options.reserve, observation, dnsFacts);
        const producerSnapshot = options.allocate(() => ({
          analysisId: options.analysisId,
          runId: options.runId,
          requestId: options.requestId,
          requestedHostname: options.requestedHostname,
          branch: CHECKPOINT.branch,
          phase: CHECKPOINT.phase,
          checkpoint: CHECKPOINT.checkpoint,
          observedAt: observation.observedAt,
          network: {
            coverage: observation.network.coverage,
            events: observation.network.events.map((event) => ({
              sequence: event.sequence,
              hostname: event.hostname,
              scheme: event.scheme,
              method: event.method,
              resourceType: event.resourceType,
              isMainDocument: event.isMainDocument,
              outcome: event.outcome,
              statusCode: event.statusCode,
              responsePhase: event.responsePhase,
              documentSequence: event.documentSequence,
              connectionSequence: event.connectionSequence,
              redirect: event.redirect,
              securityHeaders: event.securityHeaders,
            })),
          },
          tls: {
            coverage: observation.tls.coverage,
            facts: observation.tls.facts.map((fact) => ({
              connectionSequence: fact.connectionSequence,
              hostname: fact.hostname,
              protocol: fact.protocol,
              certificate: fact.certificate,
              hostnameMatch: fact.hostnameMatch,
            })),
          },
          headers: observation.headers,
          navigationFacts: observation.navigationFacts,
          dns: {
            coverage: dnsFacts.coverage,
            facts: dnsFacts.facts,
            aaaaObserved: dnsFacts.aaaaObserved,
          },
        })) as PublicAuditCaptureProducerSnapshotV2;
        const result = producePublicAuditCaptureCheckpointV2(producerSnapshot, {
          reserve: options.reserve,
          allocate: options.allocate,
        });
        assertNavigationResponseStatus(result, pendingNavigationStatus);
        pendingObservation = undefined;
        return result;
      } catch (error) {
        const failure = stableCaptureError(error);
        const propagated = new Error(failure, { cause: error });
        Object.defineProperty(propagated, "cause", { value: new Error(failure), configurable: true });
        throw propagated;
      }
    },

    close(signal) {
      if (!isAbortSignal(signal)) return Promise.reject(new Error("capture_protocol_failed"));
      closePromise ??= cleanup().finally(() => {
        options.signal.removeEventListener("abort", onParentAbort);
      });
      return closePromise;
    },
  };
}

function validateOptions(options: PublicAuditCapturePlaywrightCheckpointBridgeOptionsV2): void {
  if (!isRecord(options) || !exactKeys(options, INPUT_KEYS) ||
      !isPage(options.page) || !UUID.test(options.analysisId) || !UUID.test(options.runId) ||
      !UUID.test(options.requestId) || new Set([options.analysisId, options.runId, options.requestId]).size !== 3 ||
      normalizeSafeHost(options.requestedHostname) !== options.requestedHostname ||
      options.branch !== "reject" || !Number.isFinite(options.deadlineAt) || !isAbortSignal(options.signal) ||
      !isRecord(options.rowBudget) || options.rowBudget.analysisId !== options.analysisId ||
      typeof options.rowBudget.reserveNavigationEvent !== "function" ||
      typeof options.rowBudget.reserveSourceRow !== "function" || typeof options.rowBudget.snapshot !== "function" ||
      typeof options.reserve !== "function" || typeof options.allocate !== "function" ||
      typeof options.now !== "function" || typeof options.nowDate !== "function") {
    invalid();
  }
  let parsed: ReturnType<typeof parseScanTargetUrl>;
  try { parsed = parseScanTargetUrl(options.targetUrl); } catch { return invalid(); }
  if (parsed.targetUrl !== options.targetUrl || parsed.hostname !== options.requestedHostname) invalid();
  try {
    if (options.page.url() !== "about:blank") invalid();
    if (!Number.isFinite(options.now())) invalid();
  } catch { invalid(); }
}

function isObservationSnapshot(input: unknown): input is PublicAuditCdpObservationSnapshotV2 {
  if (!isRecord(input) || !exactKeys(input, OBSERVATION_KEYS) ||
      !isRecord(input.network) || !exactKeys(input.network, ["coverage", "events"]) ||
      !isCoverage(input.network.coverage) || !Array.isArray(input.network.events) ||
      !isRecord(input.tls) || !exactKeys(input.tls, ["coverage", "facts"]) ||
      !isCoverage(input.tls.coverage) || !Array.isArray(input.tls.facts) || !isCoverage(input.headers) ||
      !isRecord(input.navigationFacts) || !exactKeys(input.navigationFacts, NAVIGATION_KEYS) ||
      !Array.isArray(input.navigationFacts.coverage) || !Array.isArray(input.navigationFacts.events)) return false;
  if (input.network.events.some((event) => !isRecord(event) || !exactKeys(event, NETWORK_FACT_KEYS) ||
      event.redirect !== null && (!isRecord(event.redirect) || !exactKeys(event.redirect, REDIRECT_KEYS)) ||
      event.securityHeaders !== null && (!isRecord(event.securityHeaders) || !exactKeys(event.securityHeaders, SECURITY_HEADERS_KEYS)))) return false;
  if (input.tls.facts.some((fact) => !isRecord(fact) || !exactKeys(fact, TLS_FACT_KEYS))) return false;
  if (input.navigationFacts.coverage.some((fact) => !isRecord(fact) || !exactKeys(fact, NAVIGATION_COVERAGE_KEYS))) return false;
  return input.navigationFacts.events.every((event) => isRecord(event) && exactKeys(event, NAVIGATION_EVENT_KEYS));
}

function isCoverage(input: unknown): input is { status: "complete" | "incomplete"; causeCode: string | null } {
  return isRecord(input) && exactKeys(input, ["status", "causeCode"]) &&
    (input.status === "complete" && input.causeCode === null ||
      input.status === "incomplete" && typeof input.causeCode === "string");
}

function reserveProjection(
  reserve: (byteLength: number) => void,
  observation: PublicAuditCdpObservationSnapshotV2,
  dnsFacts: unknown,
): void {
  const dnsFactCount = isRecord(dnsFacts) && Array.isArray(dnsFacts.facts) ? dnsFacts.facts.length : 0;
  const rowCount = observation.network.events.length + observation.tls.facts.length +
    observation.navigationFacts.events.length + dnsFactCount;
  const byteLength = PROJECTION_ENVELOPE_BYTES + rowCount * PROJECTION_BYTES_PER_ROW;
  for (let offset = 0; offset < byteLength; offset += MAX_RESERVATION_CHUNK_BYTES) {
    reserve(Math.min(MAX_RESERVATION_CHUNK_BYTES, byteLength - offset));
  }
}

function validateCaptureInput(
  attribution: PublicAuditCaptureAttributionV2,
  context: unknown,
  options: PublicAuditCapturePlaywrightCheckpointBridgeOptionsV2,
  state: string,
): void {
  if (state !== "ready" || !isRecord(attribution) || !exactKeys(attribution, ATTRIBUTION_KEYS) ||
      !sameAttribution(attribution, CHECKPOINT) || !isRecord(context) ||
      !exactKeys(context, ["signal", "reserve"]) || context.signal !== options.signal ||
      context.reserve !== options.reserve || !isAbortSignal(options.signal)) invalid();
  if (options.signal.aborted) throw new Error("capture_cancelled");
  if (safeNow(options.now) >= options.deadlineAt) throw new Error("capture_timeout");
}

function createCaptureScope(
  parentSignal: AbortSignal,
  timeoutMs: number,
  onInterrupt: () => Promise<void>,
): CaptureScope {
  const controller = new AbortController();
  let interruption: "capture_cancelled" | "capture_timeout" | null = null;
  let resolveInterrupted!: (value: "capture_cancelled" | "capture_timeout") => void;
  const interrupted = new Promise<"capture_cancelled" | "capture_timeout">((resolve) => { resolveInterrupted = resolve; });
  const interrupt = (cause: "capture_cancelled" | "capture_timeout"): void => {
    if (interruption) return;
    interruption = cause;
    controller.abort(cause);
    void onInterrupt();
    resolveInterrupted(cause);
  };
  const onParentAbort = (): void => interrupt("capture_cancelled");
  parentSignal.addEventListener("abort", onParentAbort, { once: true });
  if (parentSignal.aborted) onParentAbort();
  const timer = setTimeout(() => interrupt("capture_timeout"), timeoutMs);
  return {
    signal: controller.signal,
    interruption: () => interruption,
    async wait<T>(operation: Promise<T>) {
      const observed = operation.then(
        (value) => ({ status: "resolved" as const, value }),
        () => ({ status: "rejected" as const }),
      );
      const result = await Promise.race([
        observed,
        interrupted.then((cause) => ({ status: "interrupted" as const, cause })),
      ]);
      if (result.status === "interrupted") throw new Error(result.cause);
      return result;
    },
    dispose() {
      clearTimeout(timer);
      parentSignal.removeEventListener("abort", onParentAbort);
    },
  };
}

async function cleanupAfterFailure(
  cleanup: () => Promise<void>,
  navigation: Promise<unknown> | undefined,
): Promise<boolean> {
  try { await cleanup(); } catch { return true; }
  if (!navigation) return false;
  try {
    await withCleanupTimeout(Promise.allSettled([navigation]).then(() => undefined));
    return false;
  } catch { return true; }
}

async function cleanupOrThrow(cleanup: () => Promise<void>): Promise<void> {
  try { await cleanup(); } catch { throw new Error("capture_cleanup_failed"); }
}

async function withCleanupTimeout(operation: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("capture_cleanup_timeout")), CLEANUP_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function throwIfInterrupted(scope: CaptureScope, options: PublicAuditCapturePlaywrightCheckpointBridgeOptionsV2): void {
  const interrupted = scope.interruption();
  if (interrupted) throw new Error(interrupted);
  if (options.signal.aborted) throw new Error("capture_cancelled");
  if (safeNow(options.now) >= options.deadlineAt) throw new Error("capture_timeout");
}

function assertNavigationResponseStatus(
  result: PublicAuditCaptureCheckpointResultV2,
  navigationStatus: number | null,
): void {
  if (navigationStatus === null) return;
  let finalStatus: number | null = null;
  for (const event of result.deterministic.events) {
    if (event.isMainDocument) finalStatus = event.statusCode;
  }
  if (finalStatus !== navigationStatus) invalid();
}

function safeResponseStatus(response: PublicAuditCapturePlaywrightNavigationResponseV2): number | null {
  try {
    const status = response.status();
    return Number.isSafeInteger(status) && status >= 100 && status <= 599 ? status : null;
  } catch { return null; }
}

function stableCaptureError(error: unknown): string {
  if (error instanceof Error && ["capture_cancelled", "capture_timeout", "capture_budget_exceeded", "capture_cleanup_failed", "capture_protocol_failed"].includes(error.message)) {
    return error.message;
  }
  return "capture_observation_failed";
}

function isDnsEnvelope(input: unknown): input is {
  branch: "reject"; phase: "before_consent"; checkpoint: "initial";
  coverage: { status: "complete" | "incomplete"; causeCode: string | null };
  facts: unknown[]; aaaaObserved: boolean;
} {
  if (!isRecord(input) || !exactKeys(input, DNS_KEYS) || !sameAttribution(input, CHECKPOINT) ||
      !isRecord(input.coverage) || !exactKeys(input.coverage, ["status", "causeCode"]) ||
      !["complete", "incomplete"].includes(String(input.coverage.status)) ||
      !(input.coverage.causeCode === null || DNS_CAUSES.includes(String(input.coverage.causeCode))) ||
      !Array.isArray(input.facts) || typeof input.aaaaObserved !== "boolean") return false;
  return true;
}

function sameAttribution(input: unknown, expected: PublicAuditCaptureAttributionV2): boolean {
  return isRecord(input) && input.branch === expected.branch && input.phase === expected.phase && input.checkpoint === expected.checkpoint;
}

function normalizeSafeHost(input: unknown): string | null {
  try {
    if (typeof input !== "string") return null;
    const normalized = normalizeHostname(input);
    return normalized === input ? normalized : null;
  } catch { return null; }
}

function safeNow(now: () => number): number {
  try {
    const value = now();
    return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
  } catch { return Number.POSITIVE_INFINITY; }
}

function isPage(input: unknown): input is PublicAuditCapturePlaywrightCheckpointPageV2 {
  if (!isObject(input) || typeof input.url !== "function" || typeof input.goto !== "function" || typeof input.close !== "function" ||
      typeof input.context !== "function") return false;
  try {
    const context = input.context();
    return isObject(context) && typeof context.newCDPSession === "function";
  } catch { return false; }
}

function isAbortSignal(input: unknown): input is AbortSignal {
  return isObject(input) && typeof input.aborted === "boolean" && typeof input.addEventListener === "function" &&
    typeof input.removeEventListener === "function";
}

function isRecord(input: unknown): input is Record<string, unknown> {
  if (!isObject(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

function isObject(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function exactKeys(input: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(input);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(input, key));
}

function invalid(): never {
  throw new Error("capture_protocol_failed");
}
