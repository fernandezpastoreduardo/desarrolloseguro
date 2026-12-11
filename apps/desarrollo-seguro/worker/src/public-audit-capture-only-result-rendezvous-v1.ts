import {
  parsePublicAuditCaptureOnlyRequestV1,
  parsePublicAuditCaptureOnlyResultV1,
  type PublicAuditCaptureOnlyRequestV1,
} from "./public-audit-capture-only-protocol-v1.js";
import type { PublicAuditCaptureRendezvousRegistryV1 } from "./public-audit-capture-rendezvous-registry-v1.js";
import type { PublicAuditCaptureSessionResultV1 } from "./public-audit-capture-session-facts-v1.js";

export type PublicAuditCaptureOnlyResultRendezvousV1 = {
  session: {
    waitForResult(signal: AbortSignal): Promise<PublicAuditCaptureSessionResultV1>;
    close(): Promise<void>;
  };
  resolveCaptureResult(result: unknown): Promise<void>;
};

export type PublicAuditCaptureOnlyResultRendezvousOptionsV1 = {
  request: unknown;
  signal: AbortSignal;
  rendezvousRegistry: PublicAuditCaptureRendezvousRegistryV1;
  now?: () => number;
};

type State = "waiting" | "delivered" | "failed" | "closed";

/** Binds one capture result to the exact public request and its existing bridge rendezvous. */
export function createPublicAuditCaptureOnlyResultRendezvousV1(
  options: PublicAuditCaptureOnlyResultRendezvousOptionsV1,
): PublicAuditCaptureOnlyResultRendezvousV1 {
  validateOptions(options);
  const now = options.now ?? Date.now;
  const request: PublicAuditCaptureOnlyRequestV1 = parsePublicAuditCaptureOnlyRequestV1(options.request, { now });
  if (options.signal.aborted) throw new Error("public_audit_capture_result_rendezvous_cancelled");

  // Use an internal signal so cancellation can be detached after successful delivery.
  const registrationSignal = new AbortController();
  const registration = options.rendezvousRegistry.register({
    analysisId: request.analysisId,
    hostname: request.requestedHostname,
    genericRequestId: request.requestId,
    signal: registrationSignal.signal,
    deadlineAt: request.deadlineAt,
  });
  if (!registration) throw new Error("public_audit_capture_result_rendezvous_unavailable");
  registration.markGenericTerminal();
  const registeredContext = registration.getContext();
  if (!registeredContext.genericRequestComplete || registeredContext.signal.aborted ||
      registeredContext.state === "expired" || registeredContext.state === "aborted" || now() >= request.deadlineAt) {
    void registration.abort();
    throw new Error("public_audit_capture_result_rendezvous_unavailable");
  }

  let state: State = "waiting";
  let deliveredResult: PublicAuditCaptureSessionResultV1 | undefined;
  let waiter: {
    resolve(result: PublicAuditCaptureSessionResultV1): void;
    reject(error: Error): void;
    signal: AbortSignal;
    onAbort: () => void;
  } | undefined;
  let abortPromise: Promise<void> | undefined;
  let waitStarted = false;

  const removeWaiter = (): void => {
    if (!waiter) return;
    waiter.signal.removeEventListener("abort", waiter.onAbort);
    waiter = undefined;
  };

  const removeCancellationListeners = (): void => {
    options.signal.removeEventListener("abort", onExternalAbort);
    registration.getContext().signal.removeEventListener("abort", onRegistrationAbort);
  };

  const abortRendezvous = (): Promise<void> => {
    if (abortPromise) return abortPromise;
    abortPromise = Promise.resolve().then(() => registration.abort()).catch(() => undefined);
    registrationSignal.abort();
    return abortPromise;
  };

  const fail = (code: string): void => {
    if (state === "delivered" || state === "closed") return;
    if (state === "failed") {
      void abortRendezvous();
      return;
    }
    state = "failed";
    removeCancellationListeners();
    const currentWaiter = waiter;
    removeWaiter();
    currentWaiter?.reject(new Error(code));
    // Do not await bridge cleanup from the bridge's own onCaptureResult callback.
    // session.close() awaits this promise at the coordinator's cleanup boundary.
    void abortRendezvous();
  };

  const onExternalAbort = (): void => { void fail("public_audit_capture_result_rendezvous_cancelled"); };
  const onRegistrationAbort = (): void => {
    if (state === "waiting") void fail("public_audit_capture_result_rendezvous_expired");
  };
  options.signal.addEventListener("abort", onExternalAbort, { once: true });
  registration.getContext().signal.addEventListener("abort", onRegistrationAbort, { once: true });
  if (options.signal.aborted || registration.getContext().signal.aborted) onExternalAbort();

  const session: PublicAuditCaptureOnlyResultRendezvousV1["session"] = {
    waitForResult(signal) {
      if (!(signal instanceof AbortSignal)) {
        return Promise.reject(new Error("public_audit_capture_result_rendezvous_signal_invalid"));
      }
      if (waitStarted) return Promise.reject(new Error("public_audit_capture_result_rendezvous_wait_duplicate"));
      waitStarted = true;
      if (state === "delivered" && deliveredResult) return Promise.resolve(deliveredResult);
      if (state === "failed") return Promise.reject(new Error("public_audit_capture_result_rendezvous_failed"));
      if (state === "closed") return Promise.reject(new Error("public_audit_capture_result_rendezvous_closed"));
      if (signal.aborted) {
        fail("public_audit_capture_result_rendezvous_cancelled");
        return Promise.reject(new Error("public_audit_capture_result_rendezvous_cancelled"));
      }
      return new Promise<PublicAuditCaptureSessionResultV1>((resolve, reject) => {
        const onAbort = (): void => { fail("public_audit_capture_result_rendezvous_cancelled"); };
        waiter = { resolve, reject, signal, onAbort };
        signal.addEventListener("abort", onAbort, { once: true });
        if (signal.aborted) onAbort();
      });
    },
    async close() {
      if (state === "delivered") {
        state = "closed";
        removeCancellationListeners();
        removeWaiter();
        return;
      }
      if (state === "closed") return;
      if (state === "waiting") fail("public_audit_capture_result_rendezvous_closed");
      else await abortRendezvous();
      if (state === "failed") await abortRendezvous();
      state = "closed";
      removeCancellationListeners();
      removeWaiter();
    },
  };

  const resolveCaptureResult = async (input: unknown): Promise<void> => {
      if (state === "delivered") throw new Error("public_audit_capture_result_rendezvous_duplicate");
      if (state !== "waiting" || options.signal.aborted || registration.getContext().signal.aborted || now() >= request.deadlineAt) {
        fail("public_audit_capture_result_rendezvous_late");
        throw new Error("public_audit_capture_result_rendezvous_late");
      }

      let parsed: ReturnType<typeof parsePublicAuditCaptureOnlyResultV1>;
      try {
        parsed = parsePublicAuditCaptureOnlyResultV1({
          protocolVersion: request.protocolVersion,
          kind: "result",
          analysisId: request.analysisId,
          runId: request.runId,
          requestId: request.requestId,
          requestedHostname: request.requestedHostname,
          captureResult: input,
        }, request, { now });
      } catch {
        fail("public_audit_capture_result_rendezvous_crossed");
        throw new Error("public_audit_capture_result_rendezvous_crossed");
      }

      deliveredResult = parsed.captureResult;
      state = "delivered";
      removeCancellationListeners();
      const currentWaiter = waiter;
      removeWaiter();
      currentWaiter?.resolve(deliveredResult);
    };

  return {
    session,
    resolveCaptureResult,
  };

  function validateOptions(value: PublicAuditCaptureOnlyResultRendezvousOptionsV1): void {
    if (!value || !(value.signal instanceof AbortSignal) ||
        !value.rendezvousRegistry || typeof value.rendezvousRegistry.register !== "function" ||
        value.now !== undefined && typeof value.now !== "function") {
      throw new Error("public_audit_capture_result_rendezvous_configuration_invalid");
    }
  }
}
