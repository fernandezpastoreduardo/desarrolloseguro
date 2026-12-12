import { normalizeHostname } from "@desarrolloseguro/core";
import {
  PublicAuditCdpObservationV2,
  type PublicAuditCdpObservationAttributionV2,
  type PublicAuditCdpObservationSnapshotV2,
  type PublicAuditCdpObservationSessionV2,
} from "./public-audit-cdp-observation-v2.js";
import type { PublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";

export type PublicAuditCapturePlaywrightCdpSessionV2 = PublicAuditCdpObservationSessionV2 & {
  detach(): Promise<void>;
};

export type PublicAuditCapturePlaywrightPageV2 = {
  context(): {
    newCDPSession(page: PublicAuditCapturePlaywrightPageV2): Promise<PublicAuditCapturePlaywrightCdpSessionV2>;
  };
};

export type PublicAuditCapturePlaywrightCdpAdapterOptionsV2 = Pick<
  PublicAuditCdpObservationAttributionV2,
  "analysisId" | "runId" | "requestId" | "requestedHostname" | "branch"
> & {
  page: PublicAuditCapturePlaywrightPageV2;
  rowBudget: PublicAuditCaptureFactsRowBudgetV2;
  reserve(byteLength: number): void;
  /** Must be true only for a trusted BrowserContext using normal TLS verification. */
  tlsVerificationEnabled: boolean;
  signal: AbortSignal;
  now?: () => Date;
};

export type PublicAuditCapturePlaywrightCdpWindowV2 = {
  snapshot(): Promise<PublicAuditCdpObservationSnapshotV2>;
  close(): Promise<void>;
};

export type PublicAuditCapturePlaywrightCdpAdapterV2 = {
  begin(attribution: Pick<PublicAuditCdpObservationAttributionV2, "branch" | "phase" | "checkpoint">): Promise<PublicAuditCapturePlaywrightCdpWindowV2>;
  close(): Promise<void>;
};

type Attribution = Pick<PublicAuditCdpObservationAttributionV2, "branch" | "phase" | "checkpoint">;
type WindowState = "observing" | "closing" | "closed";
type OpeningCancelReason = "capture_cancelled" | "capture_protocol_failed";
type OpeningAttempt = {
  cancelReason: OpeningCancelReason | null;
  cancelled: Promise<OpeningCancelReason>;
  resolveCancelled(reason: OpeningCancelReason): void;
  sessionCreationPending: boolean;
  session: PublicAuditCapturePlaywrightCdpSessionV2 | null;
  observer: PublicAuditCdpObservationV2 | null;
  observerStarted: boolean;
  startPromise: Promise<void> | null;
  terminalCleanupPromise: Promise<void> | null;
  detachPromise: Promise<void> | null;
  cleanupFailed: boolean;
};

const CHECKPOINTS: readonly Attribution[] = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "reject", phase: "rejected", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" },
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

/** Binds one Playwright page to one CDP observer window at a time; it never navigates or interacts. */
export function createPublicAuditCapturePlaywrightCdpAdapterV2(
  options: PublicAuditCapturePlaywrightCdpAdapterOptionsV2,
): PublicAuditCapturePlaywrightCdpAdapterV2 {
  validateOptions(options);
  let closed = false;
  let active: WindowController | null = null;
  let activeToken: object | null = null;
  let opening: OpeningAttempt | null = null;
  let closePromise: Promise<void> | null = null;
  let closeFailure: Error | null = null;

  const adapter: PublicAuditCapturePlaywrightCdpAdapterV2 = {
    async begin(attribution) {
      throwIfAborted(options.signal);
      if (closed || closePromise || active || opening || !isAttributionForBranch(attribution, options.branch)) fail("capture_protocol_failed");
      const safeAttribution: Attribution = {
        branch: attribution.branch,
        phase: attribution.phase,
        checkpoint: attribution.checkpoint,
      };
      const attempt = createOpeningAttempt();
      opening = attempt;
      let cleanupCommandFailed = false;
      try {
        const openingSession = Promise.resolve().then(() => options.page.context().newCDPSession(options.page));
        attempt.sessionCreationPending = true;
        void openingSession.then((lateSession) => {
          attempt.sessionCreationPending = false;
          attempt.session = lateSession;
          if (attempt.cancelReason) {
            void detachOpeningSession(attempt).then(() => {
              if (opening === attempt) opening = null;
            }, () => { attempt.cleanupFailed = true; });
          }
        }, () => {
          attempt.sessionCreationPending = false;
          if (attempt.cancelReason && opening === attempt) opening = null;
        });
        const session = await raceOpening(openingSession, attempt);
        if (closed) cancelOpening(attempt, "capture_protocol_failed");
        throwIfOpeningCancelled(attempt);
        const observer = new PublicAuditCdpObservationV2({
          analysisId: options.analysisId,
          runId: options.runId,
          requestId: options.requestId,
          requestedHostname: options.requestedHostname,
          ...safeAttribution,
          session: {
            send: async (method, params) => {
              try { return await session!.send(method, params); }
              catch (error) {
                if (method === "Network.disable" || method === "Page.disable") cleanupCommandFailed = true;
                throw error;
              }
            },
            on: (eventName, listener) => session!.on(eventName, listener),
            off: (eventName, listener) => {
              try { session!.off(eventName, listener); }
              catch (error) { cleanupCommandFailed = true; throw error; }
            },
          },
          tlsVerificationEnabled: true,
          rowBudget: options.rowBudget,
          reserve: options.reserve,
          now: options.now,
        });
        attempt.session = session;
        attempt.observer = observer;
        attempt.startPromise = observer.start();
        void attempt.startPromise.catch(() => {});
        await raceOpening(attempt.startPromise, attempt);
        attempt.observerStarted = true;
        throwIfOpeningCancelled(attempt);
      } catch (error) {
        let cleanupFailed = cleanupCommandFailed || attempt.cleanupFailed;
        if (attempt.cancelReason) {
          if (attempt.session) {
            try { await detachOpeningSession(attempt); } catch { cleanupFailed = true; }
          }
          if (attempt.terminalCleanupPromise) {
            try { await attempt.terminalCleanupPromise; } catch { cleanupFailed = true; }
          }
          if (attempt.session || !attempt.sessionCreationPending) {
            if (opening === attempt) opening = null;
          }
          if (cleanupFailed) fail("capture_cleanup_failed");
          const safeCause = new Error(attempt.cancelReason);
          const propagated = new Error(attempt.cancelReason, { cause: error });
          Object.defineProperty(propagated, "cause", { value: safeCause, configurable: true });
          throw propagated;
        }
        // start() owns cleanup when it rejects; snapshot() is valid only after
        // start completed successfully.
        if (attempt.observer && attempt.observerStarted) {
          try { await attempt.observer.close(); } catch { cleanupFailed = true; }
        }
        if (attempt.session) {
          try { await detachOpeningSession(attempt); } catch { cleanupFailed = true; }
        }
        if (opening === attempt) opening = null;
        if (cleanupFailed) fail("capture_cleanup_failed");
        const safeCause = stableObserverError(error, options.signal);
        const propagated = new Error(safeCause.message, { cause: error });
        Object.defineProperty(propagated, "cause", { value: safeCause, configurable: true });
        throw propagated;
      }

      const token = {};
      const controller = createWindowController(attempt.observer!, attempt.session!, safeAttribution, options.signal, (failure) => {
        if (failure) closeFailure = failure;
        if (activeToken === token) {
          active = null;
          activeToken = null;
        }
      });
      if (opening === attempt) opening = null;
      active = controller;
      activeToken = token;
      return controller.publicWindow;
    },

    close() {
      closePromise ??= (async () => {
        closed = true;
        options.signal.removeEventListener("abort", onAbort);
        if (opening) {
          const openingAttempt = opening;
          cancelOpening(openingAttempt, "capture_protocol_failed");
          if (openingAttempt.detachPromise) {
            try { await openingAttempt.detachPromise; } catch { closeFailure = new Error("capture_cleanup_failed"); }
          } else if (openingAttempt.sessionCreationPending) {
            fail("capture_cleanup_failed");
          }
          if (openingAttempt.terminalCleanupPromise) {
            try { await openingAttempt.terminalCleanupPromise; }
            catch { closeFailure = new Error("capture_cleanup_failed"); }
          }
        }
        if (active) await active.close();
        if (closeFailure) throw closeFailure;
      })().catch((error: unknown) => {
        closeFailure = stableObserverError(error, options.signal);
        throw closeFailure;
      });
      return closePromise;
    },
  };

  const onAbort = (): void => {
    if (opening) {
      cancelOpening(opening, "capture_cancelled");
      return;
    }
    if (active) void active.close().catch((error: unknown) => { closeFailure = stableObserverError(error, options.signal); });
  };
  options.signal.addEventListener("abort", onAbort, { once: true });
  if (options.signal.aborted) onAbort();
  return adapter;
}

type WindowController = {
  publicWindow: PublicAuditCapturePlaywrightCdpWindowV2;
  close(): Promise<void>;
};

function createWindowController(
  observer: PublicAuditCdpObservationV2,
  session: PublicAuditCapturePlaywrightCdpSessionV2,
  attribution: Attribution,
  signal: AbortSignal,
  onClosed: (failure: Error | null) => void,
): WindowController {
  let observerRef: PublicAuditCdpObservationV2 | null = observer;
  let sessionRef: PublicAuditCapturePlaywrightCdpSessionV2 | null = session;
  let state: WindowState = "observing";
  let finalization: Promise<PublicAuditCdpObservationSnapshotV2 | undefined> | null = null;
  let finalizationFailure: Error | null = null;

  const finalize = (returnSnapshot: boolean): Promise<PublicAuditCdpObservationSnapshotV2 | undefined> => {
    if (finalization) return finalization;
    if (state !== "observing") return Promise.reject(new Error("capture_protocol_failed"));
    state = "closing";
    const operation = (async () => {
      let snapshot: PublicAuditCdpObservationSnapshotV2 | undefined;
      let observerFailure: Error | null = null;
      let detachFailure = false;
      try {
        if (returnSnapshot) {
          if (!observerRef) fail("capture_protocol_failed");
          snapshot = await observerRef.snapshot();
        } else if (observerRef) await observerRef.close();
      }
      catch (error) { observerFailure = stableObserverError(error, signal); }
      try { if (sessionRef) await sessionRef.detach(); } catch { detachFailure = true; }
      state = "closed";
      observerRef = null;
      sessionRef = null;
      if (detachFailure || observerFailure?.message === "capture_cleanup_failed") {
        finalizationFailure = new Error("capture_cleanup_failed");
        onClosed(finalizationFailure);
        throw finalizationFailure;
      }
      if (observerFailure) {
        finalizationFailure = observerFailure;
        onClosed(finalizationFailure);
        throw observerFailure;
      }
      onClosed(null);
      return returnSnapshot && !signal.aborted ? snapshot : undefined;
    })();
    finalization = operation;
    void operation.then(
      () => { if (finalization === operation) finalization = null; },
      () => { if (finalization === operation) finalization = null; },
    );
    return operation;
  };

  const publicWindow: PublicAuditCapturePlaywrightCdpWindowV2 = {
    async snapshot() {
      if (signal.aborted) {
        try { await finalize(false); } catch (error) { throw stableObserverError(error, signal); }
        if (finalizationFailure) throw finalizationFailure;
        fail("capture_cancelled");
      }
      if (state !== "observing") fail("capture_protocol_failed");
      const snapshot = await finalize(true);
      if (signal.aborted) {
        if (finalizationFailure) throw finalizationFailure;
        fail("capture_cancelled");
      }
      if (!snapshot) fail("capture_protocol_failed");
      return snapshot;
    },
    async close() {
      if (signal.aborted && state !== "closed") {
        try { await finalize(false); } catch (error) { throw stableObserverError(error, signal); }
        if (finalizationFailure) throw finalizationFailure;
        return;
      }
      if (state === "closed") {
        if (finalizationFailure) throw finalizationFailure;
        return;
      }
      try { await finalize(false); }
      catch (error) { throw stableObserverError(error, signal); }
      if (signal.aborted && finalizationFailure) throw finalizationFailure;
    },
  };
  return { publicWindow, close: publicWindow.close };
}

function validateOptions(options: PublicAuditCapturePlaywrightCdpAdapterOptionsV2): void {
  if (!isRecord(options) || !UUID.test(options.analysisId) || !UUID.test(options.runId) || !UUID.test(options.requestId) ||
      new Set([options.analysisId, options.runId, options.requestId]).size !== 3 ||
      !isRecord(options.page) || typeof options.page.context !== "function" ||
      !isRecord(options.rowBudget) || options.rowBudget.analysisId !== options.analysisId ||
      typeof options.rowBudget.reserveNavigationEvent !== "function" || typeof options.rowBudget.reserveSourceRow !== "function" ||
      typeof options.reserve !== "function" || options.tlsVerificationEnabled !== true ||
      !isAbortSignal(options.signal) || !isCanonicalHostname(options.requestedHostname) ||
      options.branch !== "reject" && options.branch !== "accept_withdraw" ||
      options.now !== undefined && typeof options.now !== "function") {
    throw new Error("public_audit_capture_playwright_cdp_adapter_v2_configuration_invalid");
  }
  try {
    const context = options.page.context();
    if (!isRecord(context) || typeof context.newCDPSession !== "function") throw new Error("invalid");
  } catch {
    throw new Error("public_audit_capture_playwright_cdp_adapter_v2_configuration_invalid");
  }
}

function isAttributionForBranch(value: unknown, branch: "reject" | "accept_withdraw"): value is Attribution {
  if (!isRecord(value) || !hasExactKeys(value, ["branch", "phase", "checkpoint"]) || !CHECKPOINTS.some((row) => row.branch === branch &&
      row.phase === value.phase && row.checkpoint === value.checkpoint)) return false;
  return value.branch === branch;
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Reflect.ownKeys(value);
  return keys.length === expected.length && keys.every((key) => typeof key === "string" && expected.includes(key));
}

function createOpeningAttempt(): OpeningAttempt {
  let resolveCancelled!: (reason: OpeningCancelReason) => void;
  const cancelled = new Promise<OpeningCancelReason>((resolve) => { resolveCancelled = resolve; });
  return {
    cancelReason: null,
    cancelled,
    resolveCancelled,
    sessionCreationPending: false,
    session: null,
    observer: null,
    observerStarted: false,
    startPromise: null,
    terminalCleanupPromise: null,
    detachPromise: null,
    cleanupFailed: false,
  };
}

function cancelOpening(attempt: OpeningAttempt, reason: OpeningCancelReason): void {
  if (attempt.cancelReason) return;
  attempt.cancelReason = reason;
  attempt.resolveCancelled(reason);
  if (attempt.session) {
    void detachOpeningSession(attempt).catch(() => { attempt.cleanupFailed = true; });
  }
  if (attempt.startPromise && attempt.observer) {
    const observer = attempt.observer;
    attempt.terminalCleanupPromise ??= attempt.startPromise.then(
      async () => observer.close(),
      (error: unknown) => {
        if (isCleanupFailure(error)) throw new Error("capture_cleanup_failed");
      },
    );
    void attempt.terminalCleanupPromise.catch(() => { attempt.cleanupFailed = true; });
  }
}

function isCleanupFailure(error: unknown): boolean {
  return error instanceof Error && ["capture_cleanup_failed", "public_audit_cdp_observation_cleanup_failed"].includes(error.message);
}

function detachOpeningSession(attempt: OpeningAttempt): Promise<void> {
  if (!attempt.session) return Promise.resolve();
  attempt.detachPromise ??= attempt.session.detach();
  return attempt.detachPromise;
}

function raceOpening<T>(operation: Promise<T>, attempt: OpeningAttempt): Promise<T> {
  return Promise.race([
    operation,
    attempt.cancelled.then((reason) => { throw new Error(reason); }),
  ]);
}

function throwIfOpeningCancelled(attempt: OpeningAttempt): void {
  if (attempt.cancelReason) throw new Error(attempt.cancelReason);
}

function isCanonicalHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { return normalizeHostname(value) === value; } catch { return false; }
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return isRecord(value) && typeof value.aborted === "boolean" &&
    typeof value.addEventListener === "function" && typeof value.removeEventListener === "function";
}

function stableObserverError(error: unknown, signal: AbortSignal): Error {
  if (error instanceof Error && ["capture_timeout", "capture_cancelled", "capture_budget_exceeded", "capture_protocol_failed", "capture_observation_incomplete", "capture_cleanup_failed"].includes(error.message)) {
    return new Error(error.message);
  }
  if (error instanceof Error && error.message === "public_audit_cdp_observation_cleanup_failed") return new Error("capture_cleanup_failed");
  if (signal.aborted) return new Error("capture_cancelled");
  return new Error("capture_protocol_failed");
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) fail("capture_cancelled");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(code: "capture_timeout" | "capture_cancelled" | "capture_budget_exceeded" | "capture_protocol_failed" | "capture_observation_incomplete" | "capture_cleanup_failed"): never {
  throw new Error(code);
}
