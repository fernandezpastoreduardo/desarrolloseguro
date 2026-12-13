import {
  createPublicAuditCaptureExecutorHostStateMachineV2,
  type PublicAuditCaptureExecutorHostReceiveOutcomeV2,
  type PublicAuditCaptureExecutorHostStateMachineV2,
  type PublicAuditCaptureExecutorHostTransportBudgetV2,
  type PublicAuditCaptureUntrustedConsentPromptV1,
} from "./public-audit-capture-executor-host-v2.js";
import {
  openPublicAuditCaptureDuplexProcessV2,
  type PublicAuditCaptureDuplexProcessOptionsV2,
  type PublicAuditCaptureDuplexProcessV2,
} from "./public-audit-capture-duplex-process-v2.js";
import {
  createPublicAuditCaptureExecutorHostTransportBudgetV2,
  type PublicAuditCaptureCheckpointOutcomeV2,
} from "./public-audit-capture-executor-host-v2.js";
import type {
  PublicAuditCaptureConsentActionResultMetadataV2,
  PublicAuditCaptureFrameHeaderV2,
  PublicAuditCaptureFrameIdentityV2,
  PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";

export type PublicAuditCaptureDockerExecutorBridgeEventV2 =
  | { kind: "checkpoint_fact"; frame: PublicAuditCaptureFrameV2 }
  | { kind: "consent_prompt"; prompt: PublicAuditCaptureUntrustedConsentPromptV1 }
  /** `receiveNext()` transfers exclusive ownership of the decoder-owned bytes to its caller. */
  | { kind: "consent_image"; promptId: string; payload: Uint8Array }
  | { kind: "consent_action_mismatch" }
  | { kind: "consent_action_result"; result: PublicAuditCaptureConsentActionResultMetadataV2 }
  | { kind: "checkpoint_complete"; checkpoint: PublicAuditCaptureCheckpointOutcomeV2 }
  | { kind: "discarded_row_limit"; checkpointIndex: number; source: string }
  | { kind: "executor_error" };

export type PublicAuditCaptureDockerExecutorBridgeOptionsV2 = {
  identity: PublicAuditCaptureFrameIdentityV2;
  requestedHostname: string;
  targetUrl: string;
  deadlineAt: number;
  proxyUrl: string;
  profileVersion: "public-audit-v1";
  branch: "reject" | "accept_withdraw";
  signal: AbortSignal;
  /** Shared analysis ledger. Throws when the monotonic quota cannot reserve bytes. */
  reserveBytes(byteLength: number): void;
  /** Share one instance across the sequential branch processes of an analysis. */
  transportBudget?: PublicAuditCaptureExecutorHostTransportBudgetV2;
  process: Omit<PublicAuditCaptureDuplexProcessOptionsV2, "authorizeHeader" | "signal" | "deadlineAt">;
  now?: () => number;
  turnTimeoutMs?: number;
  /** Test seam; production defaults to the Docker CLI duplex process. */
  openProcess?: (authorizeHeader: (header: PublicAuditCaptureFrameHeaderV2, encodedHeaderBytes: number) => boolean) =>
    Promise<PublicAuditCaptureDuplexProcessV2>;
};

export type PublicAuditCaptureDockerExecutorBridgeV2 = {
  /** Opens/attaches the Docker CLI process without sending protocol bytes. */
  attach(): Promise<void>;
  /** Executes the caller-owned Docker inspection and records its successful authorization. */
  verifyRuntimeTopology(verify: () => Promise<boolean>): Promise<void>;
  /** Sends protocol start only after `verifyRuntimeTopology` succeeds. */
  start(): Promise<void>;
  captureCheckpoint(checkpointIndex: number): Promise<void>;
  receiveNext(): Promise<PublicAuditCaptureDockerExecutorBridgeEventV2>;
  decideConsent(decision: Parameters<PublicAuditCaptureExecutorHostStateMachineV2["decideConsent"]>[0]): Promise<void>;
  close(confirmRuntimeCleanup: () => Promise<boolean>): Promise<void>;
  abort(causeCode?: Parameters<PublicAuditCaptureExecutorHostStateMachineV2["abort"]>[0]): Promise<void>;
  checkpointOutcomes(): readonly PublicAuditCaptureCheckpointOutcomeV2[];
};

/** Couples one V2 executor process to one host state machine without exposing decoder admission. */
export function createPublicAuditCaptureDockerExecutorBridgeV2(
  options: PublicAuditCaptureDockerExecutorBridgeOptionsV2,
): PublicAuditCaptureDockerExecutorBridgeV2 {
  validateOptions(options);
  const transportBudget = options.transportBudget ??
    createPublicAuditCaptureExecutorHostTransportBudgetV2(options.identity.analysisId);
  const machine = createPublicAuditCaptureExecutorHostStateMachineV2({
    identity: options.identity,
    requestedHostname: options.requestedHostname,
    targetUrl: options.targetUrl,
    deadlineAt: options.deadlineAt,
    proxyUrl: options.proxyUrl,
    profileVersion: options.profileVersion,
    branch: options.branch,
    transportBudget,
  });
  let process: PublicAuditCaptureDuplexProcessV2 | null = null;
  let attached = false;
  let runtimeTopologyVerified = false;
  let started = false;
  let terminal = false;
  let admissionFailure: "capture_budget_exceeded" | null = null;
  let pendingReceipt: { headerSignature: string; encodedHeaderBytes: number } | null = null;

  const openProcess = options.openProcess ?? ((authorizeHeader) => openPublicAuditCaptureDuplexProcessV2({
    ...options.process,
    deadlineAt: options.deadlineAt,
    signal: options.signal,
    now: options.now,
    turnTimeoutMs: options.turnTimeoutMs,
    authorizeHeader,
  }));

  const reserve = (byteLength: number): boolean => {
    try {
      options.reserveBytes(byteLength);
      return true;
    } catch {
      return false;
    }
  };

  const authorizeHeader = (header: PublicAuditCaptureFrameHeaderV2, encodedHeaderBytes: number): boolean => {
    if (terminal || options.signal.aborted || admissionFailure !== null) return false;
    if (!machine.authorizeIncomingHeader(header, encodedHeaderBytes)) return false;
    if (header.payloadBytes > 0) {
      if (!reserve(header.payloadBytes)) {
        admissionFailure = "capture_budget_exceeded";
        return false;
      }
    }
    pendingReceipt = { headerSignature: signatureOfHeader(header), encodedHeaderBytes };
    return true;
  };

  const requireProcess = (): PublicAuditCaptureDuplexProcessV2 => {
    if (terminal || !process) throw new Error("capture_protocol_failed");
    if (options.signal.aborted) throw new Error("capture_cancelled");
    if ((options.now?.() ?? performance.now()) >= options.deadlineAt) throw new Error("capture_timeout");
    return process;
  };

  const send = async (frame: PublicAuditCaptureFrameV2): Promise<void> => {
    try {
      await requireProcess().sendFrame(frame);
    } catch (error) {
      throw new Error(errorCode(error, admissionFailure, options.signal), { cause: error });
    }
  };

  const failAndTerminate = async (code: string): Promise<never> => {
    terminal = true;
    if (process) {
      try { await process.terminate(); } catch { /* Runtime owner performs scoped container cleanup. */ }
    }
    throw new Error(allowlistedFailure(code));
  };

  const receiveFrame = async (): Promise<{ frame: PublicAuditCaptureFrameV2; encodedHeaderBytes: number }> => {
    let frame: PublicAuditCaptureFrameV2 | null;
    try {
      frame = await requireProcess().receiveFrame();
    } catch (error) {
      return failAndTerminate(errorCode(error, admissionFailure, options.signal));
    }
    if (!frame) return failAndTerminate("capture_protocol_failed");
    const receipt = pendingReceipt;
    pendingReceipt = null;
    if (!receipt || receipt.headerSignature !== signatureOfHeader(headerFromFrame(frame))) {
      return failAndTerminate("capture_protocol_failed");
    }
    return { frame, encodedHeaderBytes: receipt.encodedHeaderBytes };
  };

  const accept = (frame: PublicAuditCaptureFrameV2, encodedHeaderBytes: number): PublicAuditCaptureExecutorHostReceiveOutcomeV2 => {
    // The decoder has already admitted this exact header and charged its limits.
    // The additional reserve is monotonic and precedes host-side JSON parsing.
    if (frame.payloadBytes > 0 && (frame.kind === "consent_prompt" || frame.kind === "checkpoint_fact") &&
        !reserve(frame.payloadBytes)) {
      admissionFailure = "capture_budget_exceeded";
      throw new Error("capture_budget_exceeded");
    }
    return machine.receive(frame, encodedHeaderBytes);
  };

  const nextEvent = async (): Promise<PublicAuditCaptureDockerExecutorBridgeEventV2> => {
    while (true) {
      const { frame, encodedHeaderBytes } = await receiveFrame();
      let outcome: PublicAuditCaptureExecutorHostReceiveOutcomeV2;
      try {
        outcome = accept(frame, encodedHeaderBytes);
      } catch {
        return failAndTerminate(admissionFailure ?? "capture_protocol_failed");
      }
      if (outcome.status === "executor_error") return failAndTerminate("capture_protocol_failed");
      if (outcome.status === "consent_action_mismatch") {
        await send(outcome.reply);
        return { kind: "consent_action_mismatch" };
      }
      if (outcome.status === "consent_action_result") return { kind: "consent_action_result", result: outcome.result };
      if (frame.kind === "ready") return failAndTerminate("capture_protocol_failed");
      if (frame.kind === "closed") return failAndTerminate("capture_protocol_failed");
      if (frame.kind === "budget_reserve") {
        const byteLength = Number(frame.metadata.byteLength);
        const granted = Number.isSafeInteger(byteLength) && byteLength > 0 && reserve(byteLength);
        const grant = machine.grantBudget(granted);
        await send(grant);
        if (!granted) return failAndTerminate("capture_budget_exceeded");
        continue;
      }
      if (outcome.status === "discarded_row_limit") {
        return { kind: "discarded_row_limit", checkpointIndex: outcome.checkpointIndex, source: outcome.source };
      }
      if (outcome.status === "consent_prompt") return { kind: "consent_prompt", prompt: outcome.untrustedPrompt };
      if (frame.kind === "consent_image") {
        return { kind: "consent_image", promptId: String(frame.metadata.promptId), payload: frame.payload };
      }
      if (frame.kind === "checkpoint_fact") return { kind: "checkpoint_fact", frame };
      if (frame.kind === "checkpoint_complete") {
        const outcomes = machine.checkpointOutcomes();
        const checkpoint = outcomes[outcomes.length - 1];
        if (!checkpoint) return failAndTerminate("capture_protocol_failed");
        return { kind: "checkpoint_complete", checkpoint };
      }
      return failAndTerminate("capture_protocol_failed");
    }
  };

  return {
    async attach() {
      if (attached || started || terminal || options.signal.aborted) throw new Error("capture_protocol_failed");
      try {
        process = await openProcess(authorizeHeader);
        attached = true;
      } catch (error) {
        return failAndTerminate(errorCode(error, admissionFailure, options.signal));
      }
    },
    async verifyRuntimeTopology(verify) {
      if (!attached || runtimeTopologyVerified || started || terminal || typeof verify !== "function" || options.signal.aborted) {
        throw new Error("capture_protocol_failed");
      }
      try {
        if (!await verify()) return failAndTerminate("capture_protocol_failed");
        if (options.signal.aborted || (options.now?.() ?? performance.now()) >= options.deadlineAt) {
          return failAndTerminate(options.signal.aborted ? "capture_cancelled" : "capture_timeout");
        }
        runtimeTopologyVerified = true;
      } catch (error) {
        if (terminal) throw error;
        return failAndTerminate(errorCode(error, admissionFailure, options.signal));
      }
    },
    async start() {
      if (!attached || !runtimeTopologyVerified || started || terminal || options.signal.aborted) {
        throw new Error("capture_protocol_failed");
      }
      try {
        started = true;
        await send(machine.start());
        const { frame, encodedHeaderBytes } = await receiveFrame();
        const outcome = accept(frame, encodedHeaderBytes);
        if (frame.kind !== "ready" || outcome.status !== "accepted") {
          return failAndTerminate("capture_protocol_failed");
        }
      } catch (error) {
        const code = errorCode(error, admissionFailure, options.signal);
        return failAndTerminate(code);
      }
    },
    async captureCheckpoint(checkpointIndex) {
      if (!started || terminal) throw new Error("capture_protocol_failed");
      try { await send(machine.captureCheckpoint(checkpointIndex)); }
      catch (error) { return failAndTerminate(errorCode(error, admissionFailure, options.signal)); }
    },
    receiveNext: nextEvent,
    async decideConsent(decision) {
      if (!started || terminal) throw new Error("capture_protocol_failed");
      try { await send(machine.decideConsent(decision)); }
      catch (error) { return failAndTerminate(errorCode(error, admissionFailure, options.signal)); }
    },
    async close(confirmRuntimeCleanup) {
      if (!started || terminal) throw new Error("capture_protocol_failed");
      try {
        await send(machine.close());
        const { frame, encodedHeaderBytes } = await receiveFrame();
        const outcome = accept(frame, encodedHeaderBytes);
        if (frame.kind !== "closed" || outcome.status !== "accepted") {
          return failAndTerminate("capture_protocol_failed");
        }
        const exit = await requireProcess().close();
        let runtimeCleanupConfirmed: boolean;
        try { runtimeCleanupConfirmed = await confirmRuntimeCleanup(); }
        catch { return failAndTerminate("capture_cleanup_failed"); }
        const result = machine.completeProcess({
          eofAtFrameBoundary: exit.eofAtFrameBoundary,
          exitCode: exit.exitCode,
          cleanupConfirmed: runtimeCleanupConfirmed,
        });
        if (result !== "succeeded") return failAndTerminate("capture_cleanup_failed");
        terminal = true;
      } catch (error) {
        return failAndTerminate(errorCode(error, admissionFailure, options.signal));
      }
    },
    async abort(causeCode = "capture_protocol_failed") {
      if (terminal) return;
      terminal = true;
      if (!process) return;
      if (started) {
        try { await process.sendFrame(machine.abort(causeCode)); } catch { /* Process termination is the fallback. */ }
      }
      try { await process.terminate(); } catch { throw new Error("capture_cleanup_failed"); }
    },
    checkpointOutcomes: () => machine.checkpointOutcomes(),
  };
}

function signatureOfHeader(header: PublicAuditCaptureFrameHeaderV2): string {
  return JSON.stringify(header);
}

function headerFromFrame(frame: PublicAuditCaptureFrameV2): PublicAuditCaptureFrameHeaderV2 {
  return {
    protocolVersion: frame.protocolVersion,
    kind: frame.kind,
    sequence: frame.sequence,
    payloadBytes: frame.payloadBytes,
    identity: frame.identity,
    attribution: frame.attribution,
    metadata: frame.metadata,
  };
}

function allowlistedFailure(input: string): string {
  return ["capture_cancelled", "capture_timeout", "capture_budget_exceeded", "capture_cleanup_failed"].includes(input)
    ? input
    : "capture_protocol_failed";
}

function errorCode(error: unknown, admissionFailure: string | null, signal: AbortSignal): string {
  if (admissionFailure) return admissionFailure;
  if (signal.aborted) return "capture_cancelled";
  if (error instanceof Error && ["capture_cancelled", "capture_timeout", "capture_budget_exceeded", "capture_cleanup_failed"].includes(error.message)) {
    return error.message;
  }
  return "capture_protocol_failed";
}

function validateOptions(options: PublicAuditCaptureDockerExecutorBridgeOptionsV2): void {
  if (!options || !(options.signal instanceof AbortSignal) ||
      typeof options.reserveBytes !== "function" || options.profileVersion !== "public-audit-v1" ||
      options.transportBudget && options.transportBudget.analysisId !== options.identity?.analysisId ||
      !options.process || !Array.isArray(options.process.args)) {
    throw new Error("capture_protocol_failed");
  }
  const now = options.now?.() ?? performance.now();
  if (!Number.isFinite(now) || !Number.isFinite(options.deadlineAt) || options.deadlineAt <= now) {
    throw new Error("capture_protocol_failed");
  }
}
