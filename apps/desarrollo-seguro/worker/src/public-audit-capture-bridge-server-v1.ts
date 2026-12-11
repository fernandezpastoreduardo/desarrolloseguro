import { randomUUID, createHash } from "node:crypto";
import { chmod, lstat, stat, unlink } from "node:fs/promises";
import { dirname } from "node:path";
import { createServer, type Server, type Socket } from "node:net";
import {
  type PublicAuditCaptureBridgeSessionV1 as RendezvousBridgeSessionV1,
  type PublicAuditCaptureRendezvousRegistryV1,
} from "./public-audit-capture-rendezvous-registry-v1.js";
import {
  createPublicAuditCaptureBridgeByteBudgetV1,
  encodePublicAuditCaptureBridgeTerminalFrameV1,
  type PublicAuditCaptureBridgeByteBudgetV1,
  createPublicAuditCaptureBridgeFrameDecoderV1,
  encodePublicAuditCaptureBridgeFrameV1,
  type PublicAuditCaptureBridgeFrameV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import {
  parsePublicAuditCaptureBridgeActionResultV1,
  parsePublicAuditCaptureBridgeCloseV1,
  parsePublicAuditCaptureBridgeDecisionV1,
  parsePublicAuditCaptureBridgeIncompleteV1,
  parsePublicAuditCaptureBridgeSnapshotV1,
  parsePublicAuditCaptureBridgeStartV1,
  PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
  type PublicAuditCaptureBridgeActionResultV1,
  type PublicAuditCaptureBridgeDecisionV1,
  type PublicAuditCaptureBridgePhaseV1,
  type PublicAuditCaptureBridgeSessionCommandV1,
  type PublicAuditCaptureBridgeScenarioV1,
  type PublicAuditCaptureBridgeSnapshotV1,
} from "./public-audit-capture-bridge-protocol-v1.js";
import {
  createPublicAuditCaptureSessionBranchResultV1,
  aggregatePublicAuditCaptureSessionBranchResultsV1,
  validatePublicAuditCaptureSessionBranchResultV1,
  validatePublicAuditCaptureSessionResultV1,
  type PublicAuditCaptureSessionBranchResultV1,
  type PublicAuditCaptureSessionResultV1,
} from "./public-audit-capture-session-facts-v1.js";

const DEFAULT_MAX_CONNECTIONS = 1;
const DEFAULT_SESSION_TIMEOUT_MS = 120_000;
const MAX_DNS_ATTEMPTS_PER_BRANCH = 300;
const MAX_DNS_ATTEMPTS_PER_ANALYSIS = 400;
const MAX_REMEMBERED_ANALYSIS_IDS = 10_000;
const MAX_INITIAL_CONTROL_FRAME_BYTES = 4 + 1 + 64 * 1024;
const SOCKET_MODE = 0o660;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export type PublicAuditCaptureBridgeSnapshotInputV1 = {
  phase: PublicAuditCaptureBridgePhaseV1;
  turnId: PublicAuditCaptureBridgeSnapshotV1["turnId"];
  viewport: PublicAuditCaptureBridgeSnapshotV1["viewport"];
  nodes: PublicAuditCaptureBridgeSnapshotV1["nodes"];
  png: Buffer;
};

export type PublicAuditCaptureBridgeActionOutcomeV1 = {
  status: "applied" | "not_applied" | "uncertain";
  causeCode: string | null;
};

export type PublicAuditCaptureBridgeSessionV1 = {
  captureSnapshot(signal: AbortSignal): Promise<PublicAuditCaptureBridgeSnapshotInputV1>;
  apply(command: PublicAuditCaptureBridgeSessionCommandV1, signal: AbortSignal): Promise<PublicAuditCaptureBridgeActionOutcomeV1>;
  finish?(causeCode?: "capture_budget_exceeded"): Promise<PublicAuditCaptureSessionBranchResultV1>;
  close(): Promise<void>;
};

export type PublicAuditCaptureSessionOpenInputV1 = {
  analysisId: string;
  hostname: string;
  targetUrl: string;
  runId: string;
  requestId: string;
  scenario: PublicAuditCaptureBridgeScenarioV1;
  deadlineAt: number;
  signal: AbortSignal;
  byteBudget: PublicAuditCaptureBridgeByteBudgetV1;
  dnsMaxAttempts: number;
};

export type PublicAuditCaptureBridgeServerV1Options = {
  socketPath: string;
  socketUid: number;
  socketGid: number;
  authorizeHostname: (hostname: string, signal: AbortSignal) => Promise<void>;
  rendezvousRegistry: PublicAuditCaptureRendezvousRegistryV1;
  createSession: (input: PublicAuditCaptureSessionOpenInputV1) => Promise<PublicAuditCaptureBridgeSessionV1>;
  onCaptureResult?: (result: PublicAuditCaptureSessionResultV1) => void | Promise<void>;
  onDiagnostic?: (event: PublicAuditCaptureBridgeServerDiagnosticV1) => void;
  maxConnections?: number;
  sessionTimeoutMs?: number;
};

export type PublicAuditCaptureBridgeServerDiagnosticV1 = {
  stage: "start_validation" | "destination_authorization" | "session_setup" | "snapshot_capture" | "decision" | "transport" | "cleanup" | "result_persistence";
  causeCode: "capture_protocol_failed" | "capture_budget_exceeded" | "capture_network_failed" | "capture_observation_incomplete" | "capture_timeout" | "capture_cleanup_failed" | "capture_result_persistence_failed";
  stateReason?: "initial_scenario_required" | "analysis_context_capacity" | "analysis_complete" | "session_active" |
    "analysis_aborted" | "scenario_out_of_order" | "deadline_expired" | "run_id_reused" | "request_id_reused" |
    "analysis_context_released" | "analysis_not_claimed" | "concurrent_connection_limit" | "branch_identity_mismatch";
};

type PublicAuditCaptureBridgeAnalysisContextV1 = {
  analysisId: string;
  hostname: string;
  targetUrl: string;
  budget: ReturnType<typeof createPublicAuditCaptureBridgeByteBudgetV1> | undefined;
  deadlineAt: number;
  seenRunIds: Set<string> | undefined;
  seenRequestIds: Set<string> | undefined;
  nextScenario: PublicAuditCaptureBridgeScenarioV1 | "complete";
  branchResults: PublicAuditCaptureSessionBranchResultV1[];
  rejectionComplete: boolean;
  acceptanceComplete: boolean;
  complete: boolean;
  active: boolean;
  abortActive?: () => void;
  expireActive?: () => void;
  aborted: boolean;
  expiryTimer?: ReturnType<typeof setTimeout>;
};

type ScenarioSessionProgressV1 = {
  scenario: PublicAuditCaptureBridgeScenarioV1;
  appliedCommands: Set<PublicAuditCaptureBridgeSessionCommandV1["kind"]>;
  finalSnapshot?: PublicAuditCaptureBridgeSnapshotV1;
};

/** Serves bounded, ephemeral capture sessions over a dedicated protected Unix socket. */
export async function listenPublicAuditCaptureBridgeServerV1(
  options: PublicAuditCaptureBridgeServerV1Options,
): Promise<{ close: () => Promise<void> }> {
  validateOptions(options);
  await assertPrivateDirectory(options.socketPath, options.socketUid, options.socketGid);
  const server = createServer({ allowHalfOpen: true });
  const clients = new Set<Socket>();
  const tasks = new Set<Promise<void>>();
  const analysisContexts = new Map<string, PublicAuditCaptureBridgeAnalysisContextV1>();
  let activeConnections = 0;
  let closing = false;
  const maxConnections = options.maxConnections ?? DEFAULT_MAX_CONNECTIONS;
  const sessionTimeoutMs = options.sessionTimeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS;
  let endpointIdentity: { dev: number; ino: number } | undefined;

  server.on("connection", (socket) => {
    if (closing || activeConnections >= maxConnections) {
      reportDiagnostic(options, "transport", "capture_protocol_failed", "concurrent_connection_limit");
      socket.destroy();
      return;
    }
    activeConnections += 1;
    clients.add(socket);
    let slotReleased = false;
    const releaseActiveSlot = (cleanupSucceeded = true) => {
      if (slotReleased) return;
      slotReleased = true;
      if (cleanupSucceeded) activeConnections -= 1;
    };
    socket.once("close", () => clients.delete(socket));
    const task = handleConnection(socket, options, sessionTimeoutMs, analysisContexts, releaseActiveSlot).finally(() => {
      releaseActiveSlot();
      tasks.delete(task);
    });
    tasks.add(task);
  });

  await listen(server, options.socketPath);
  try {
    await chmod(options.socketPath, SOCKET_MODE);
    const socket = await lstat(options.socketPath);
    if (!socket.isSocket() || socket.uid !== options.socketUid || socket.gid !== options.socketGid ||
        (socket.mode & 0o777) !== SOCKET_MODE) throw new Error("socket_untrusted");
    endpointIdentity = { dev: socket.dev, ino: socket.ino };
  } catch {
    await closeServer(server);
    await unlinkOwnedSocket(options.socketPath, endpointIdentity);
    throw new Error("public_audit_capture_bridge_socket_setup_failed");
  }

  return {
    close: async () => {
      if (closing) return;
      closing = true;
      for (const context of analysisContexts.values()) {
        if (context.expiryTimer) clearTimeout(context.expiryTimer);
        context.expiryTimer = undefined;
        context.aborted = true;
        context.abortActive?.();
      }
      for (const client of clients) client.destroy();
      await closeServer(server);
      await Promise.allSettled([...tasks]);
      await unlinkOwnedSocket(options.socketPath, endpointIdentity);
      analysisContexts.clear();
    },
  };
}

async function handleConnection(
  socket: Socket,
  options: PublicAuditCaptureBridgeServerV1Options,
  sessionTimeoutMs: number,
  analysisContexts: Map<string, PublicAuditCaptureBridgeAnalysisContextV1>,
  releaseActiveSlot: (cleanupSucceeded?: boolean) => void,
): Promise<void> {
  const controller = new AbortController();
  let context: PublicAuditCaptureBridgeAnalysisContextV1 | undefined;
  let reader: BridgeFrameReaderV1 | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  let session: PublicAuditCaptureBridgeSessionV1 | undefined;
  let rendezvousSession: RendezvousBridgeSessionV1 | undefined;
  let rendezvousGenericRequestId: string | undefined;
  let rendezvousCleanupRegistered = false;
  let rendezvousAbortListener: (() => void) | undefined;
  let terminal = false;
  let quotaTerminal = false;
  let quotaTerminalSource: "worker" | "coordinator" | undefined;
  let quotaBlockedFrameBytes: number | undefined;
  let terminalStart: ReturnType<typeof parsePublicAuditCaptureBridgeStartV1> | undefined;
  let cleanupSucceeded = true;
  let analysisBudget: PublicAuditCaptureBridgeByteBudgetV1 | undefined;
  let aggregateResult: PublicAuditCaptureSessionResultV1 | undefined;
  let currentStage: PublicAuditCaptureBridgeServerDiagnosticV1["stage"] = "start_validation";
  let failureCode: PublicAuditCaptureBridgeServerDiagnosticV1["causeCode"] = "capture_protocol_failed";
  let progress: ScenarioSessionProgressV1 | undefined;
  const onClose = () => controller.abort();
  socket.once("close", onClose);

  try {
    timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
      socket.destroy();
    }, sessionTimeoutMs);
    const rawStartFrame = await readInitialControlFrame(socket);
    const rawStart = parseInitialStart(rawStartFrame.frameBytes);
    if (!isRecord(rawStart) || typeof rawStart.analysisId !== "string") throw protocolFailure();
    let start: ReturnType<typeof parsePublicAuditCaptureBridgeStartV1>;
    try { start = parsePublicAuditCaptureBridgeStartV1(rawStart, rawStart.analysisId); } catch {
      const knownContext = analysisContexts.get(rawStart.analysisId);
      if (knownContext) abortContext(knownContext);
      throw protocolFailure();
    }
    terminalStart = start;
    rendezvousSession = options.rendezvousRegistry.acceptBridge(start.analysisId, start.hostname) ?? undefined;
    if (!rendezvousSession) {
      reportDiagnostic(options, "start_validation", "capture_protocol_failed", "analysis_not_claimed");
      throw protocolFailure();
    }
    rendezvousGenericRequestId = rendezvousSession.getContext().genericRequestId;
    if (start.requestId !== rendezvousGenericRequestId) {
      reportDiagnostic(options, "start_validation", "capture_protocol_failed", "branch_identity_mismatch");
      throw protocolFailure();
    }
    rendezvousAbortListener = () => {
      controller.abort();
      socket.destroy();
    };
    rendezvousSession.signal.addEventListener("abort", rendezvousAbortListener, { once: true });
    if (rendezvousSession.signal.aborted) rendezvousAbortListener();
    context = registerStart(
      start,
      analysisContexts,
      sessionTimeoutMs,
      rendezvousSession.getContext().deadlineAt,
      options.rendezvousRegistry,
      options.onDiagnostic,
    );
    context.abortActive = () => controller.abort();
    context.expireActive = () => {
      timedOut = true;
      controller.abort();
      socket.destroy();
    };
    progress = { scenario: start.scenario, appliedCommands: new Set() };
    const budget = requireBudget(context);
    analysisBudget = budget;
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(budget, "worker");
    reader = new BridgeFrameReaderV1(socket, decoder, rawStartFrame.seedBytes);
    if (rawStartFrame.unbufferedBytes > 0) budget.charge(rawStartFrame.unbufferedBytes);
    if (rawStartFrame.trailingBytes > 0 || rawStartFrame.unbufferedBytes > 0) {
      context.aborted = true;
      throw protocolFailure();
    }
    const startFrame = await reader.readFrame();
    if (startFrame.type !== "control") throw protocolFailure();
    const parsedStart = parsePublicAuditCaptureBridgeStartV1(parseJson(startFrame.payload), start.analysisId);
    if (parsedStart.scenario !== start.scenario || parsedStart.runId !== start.runId || parsedStart.requestId !== start.requestId ||
        parsedStart.hostname !== start.hostname || parsedStart.targetUrl !== start.targetUrl || reader.hasQueuedFrame()) throw protocolFailure();

    clearTimeout(timeout);
    const remainingMs = context.deadlineAt - Date.now();
    if (remainingMs <= 0) {
      timedOut = true;
      context.aborted = true;
      throw new Error("public_audit_capture_bridge_timeout");
    }
    timeout = setTimeout(() => {
      timedOut = true;
      context!.aborted = true;
      controller.abort();
      socket.destroy();
    }, remainingMs);

    currentStage = "destination_authorization";
    failureCode = "capture_network_failed";
    await options.authorizeHostname(start.hostname, controller.signal);
    if (controller.signal.aborted || context.aborted) throw protocolFailure();
    currentStage = "session_setup";
    failureCode = "capture_observation_incomplete";
    const dnsMaxAttempts = dnsAttemptLimitForScenario(context, start.scenario);
    session = await options.createSession({
      analysisId: start.analysisId,
      hostname: start.hostname,
      targetUrl: start.targetUrl,
      runId: start.runId,
      requestId: start.requestId,
      scenario: start.scenario,
      deadlineAt: context.deadlineAt,
      signal: controller.signal,
      byteBudget: budget,
      dnsMaxAttempts,
    });
    rendezvousSession.setCleanup(async () => {
      if (!terminal) {
        await session!.close();
        return;
      }
      if (!session!.finish) {
        await session!.close();
        return;
      }
      let result: PublicAuditCaptureSessionBranchResultV1;
      try {
        result = await session!.finish(quotaTerminal ? "capture_budget_exceeded" : undefined);
      } catch (error) {
        const causeCode = error instanceof Error && error.message === "public_audit_capture_session_facts_invalid"
          ? "capture_protocol_failed"
          : "capture_cleanup_failed";
        reportDiagnostic(options, "cleanup", causeCode);
        throw error;
      }
      validatePublicAuditCaptureSessionBranchResultV1(result, {
        analysisId: start.analysisId,
        runId: start.runId,
        requestId: start.requestId,
        hostname: start.hostname,
      });
      if (result.branch !== start.scenario || result.dnsAttemptsConsumed > dnsMaxAttempts) {
        throw new Error("public_audit_capture_session_facts_invalid");
      }
      if (result.deterministicFacts.captureCauseCode === "capture_budget_exceeded") {
        if (quotaTerminalSource === undefined) {
          if (!analysisBudget?.hasRejectedCharge) throw new Error("public_audit_capture_session_facts_invalid");
          quotaTerminalSource = "coordinator";
        }
        quotaTerminal = true;
        terminal = true;
      }
      context!.branchResults.push(result);
      if (quotaTerminal && start.scenario === "reject") {
        context!.branchResults.push(createPublicAuditCaptureSessionBranchResultV1({
          analysisId: start.analysisId,
          runId: start.runId,
          requestId: start.requestId,
          hostname: start.hostname,
        }, "accept_withdraw", [], "capture_budget_exceeded"));
      }
      if (start.scenario === "accept_withdraw" || quotaTerminal) {
        const aggregate = aggregatePublicAuditCaptureSessionBranchResultsV1(context!.branchResults);
        validatePublicAuditCaptureSessionResultV1(aggregate, {
          analysisId: start.analysisId,
          runId: start.runId,
          requestId: start.requestId,
          hostname: start.hostname,
        });
        aggregateResult = aggregate;
      }
    });
    rendezvousCleanupRegistered = true;
    if (controller.signal.aborted || context.aborted) throw protocolFailure();

    const ids = { analysisId: start.analysisId, runId: start.runId, requestId: start.requestId };
    currentStage = "snapshot_capture";
    failureCode = "capture_observation_incomplete";
    let snapshot = await captureAndSendSnapshot(session, ids, socket, budget, controller.signal, {
      phase: "before_consent", turnId: 1,
    });
    progress.finalSnapshot = snapshot;
    while (true) {
      const frame = await reader.readFrame();
      if (frame.type !== "control") throw protocolFailure();
      const input = parseJson(frame.payload);
      if (isCaptureIncomplete(input)) {
        const incomplete = parsePublicAuditCaptureBridgeIncompleteV1(input, ids, start.scenario, {
          source: "worker",
          coordinatorRemainingBytes: budget.remainingBytes,
        });
        if (reader.hasQueuedFrame()) throw protocolFailure();
        quotaTerminal = true;
        quotaTerminalSource = "worker";
        quotaBlockedFrameBytes = incomplete.blockedFrameBytes;
        terminal = true;
        break;
      }
      if (isRecord(input) && input.kind === "close") {
        parsePublicAuditCaptureBridgeCloseV1(input, snapshot);
        if (reader.hasQueuedFrame()) throw protocolFailure();
        terminal = true;
        break;
      }

      currentStage = "decision";
      failureCode = "capture_protocol_failed";
      const decision = parsePublicAuditCaptureBridgeDecisionV1(input, snapshot);
      assertAllowedCommand(start.scenario, snapshot, decision.command);
      const outcome = await session.apply(decision.command, controller.signal);
      if (controller.signal.aborted) throw protocolFailure();
      const result = createActionResult(decision, outcome);
      const parsedResult = parsePublicAuditCaptureBridgeActionResultV1(result, snapshot, decision.command);
      await writeFrame(socket, "control", parsedResult, budget);
      if (parsedResult.status !== "applied") {
        terminal = true;
        break;
      }
      progress.appliedCommands.add(decision.command.kind);
      const expected = nextSnapshotTransition(start.scenario, snapshot, decision.command);
      currentStage = "snapshot_capture";
      failureCode = "capture_observation_incomplete";
      snapshot = await captureAndSendSnapshot(session, ids, socket, budget, controller.signal, expected);
      progress.finalSnapshot = snapshot;
    }
  } catch (error) {
    const code = error instanceof Error && [
      "public_audit_capture_bridge_budget_exceeded",
      "public_audit_capture_duplex_shared_budget_exceeded",
    ].includes(error.message)
      ? "capture_budget_exceeded"
      : timedOut ? "capture_timeout" : failureCode;
    const stage = controller.signal.aborted && !timedOut ? "transport" : currentStage;
    reportDiagnostic(options, stage, code);
    if (code === "capture_budget_exceeded" && analysisBudget?.hasRejectedCharge && context && session &&
        rendezvousSession && rendezvousCleanupRegistered) {
      quotaTerminal = true;
      quotaTerminalSource = "coordinator";
      terminal = true;
    } else if (context) context.aborted = true;
  } finally {
    if (timeout) clearTimeout(timeout);
    socket.removeListener("close", onClose);
    if (rendezvousSession && rendezvousAbortListener) {
      rendezvousSession.signal.removeEventListener("abort", rendezvousAbortListener);
    }
    if (!terminal) controller.abort();
    if (session && !rendezvousCleanupRegistered) {
      try { await session.close(); } catch {
        cleanupSucceeded = false;
        reportDiagnostic(options, "cleanup", "capture_cleanup_failed");
        terminal = false;
        if (context) context.aborted = true;
        context?.abortActive?.();
      }
    }
    if (context) {
      if (terminal && progress && rendezvousSession && rendezvousCleanupRegistered && cleanupSucceeded) {
        let rendezvousTransitionSucceeded = true;
        try {
          await rendezvousSession.complete();
        } catch {
          rendezvousTransitionSucceeded = false;
          cleanupSucceeded = false;
          context.aborted = true;
          reportDiagnostic(options, "cleanup", "capture_cleanup_failed");
        }
        if (rendezvousTransitionSucceeded) finishScenario(context, progress, quotaTerminal);
        if (rendezvousTransitionSucceeded && context.nextScenario === "complete" && rendezvousGenericRequestId) {
          rendezvousTransitionSucceeded = await options.rendezvousRegistry.markBridgeTerminal(
            context.analysisId,
            rendezvousGenericRequestId,
          ).catch(() => false);
          if (!rendezvousTransitionSucceeded) {
            context.aborted = true;
            reportDiagnostic(options, "transport", "capture_protocol_failed", "analysis_context_released");
          }
        }
        if (!rendezvousTransitionSucceeded) {
          terminal = false;
          await abortRendezvous(options, context.analysisId, rendezvousGenericRequestId);
        }
      } else {
        abortContext(context);
        await abortRendezvous(options, context.analysisId, rendezvousGenericRequestId);
      }
      context.active = false;
      context.abortActive = undefined;
      context.expireActive = undefined;
      if (context.nextScenario === "complete" || context.aborted) releaseContextDetails(context);
    } else if (rendezvousSession) {
      await abortRendezvous(
        options,
        rendezvousSession.getContext().analysisId,
        rendezvousGenericRequestId,
      );
    }
    releaseActiveSlot(cleanupSucceeded);
    controller.abort();
    if (terminal && aggregateResult) {
      try {
        await options.onCaptureResult?.(aggregateResult);
      } catch {
        terminal = false;
        if (context) context.aborted = true;
        reportDiagnostic(options, "result_persistence", "capture_result_persistence_failed");
      }
    }
    if (terminal && quotaTerminal && quotaTerminalSource === "coordinator" &&
        !analysisBudget?.hasRejectedCharge) {
      terminal = false;
      if (context) context.aborted = true;
      reportDiagnostic(options, "transport", "capture_protocol_failed");
    }
    if (terminal && quotaTerminal && terminalStart && analysisBudget) {
      try {
        const payload = Buffer.from(JSON.stringify({
          protocolVersion: 1,
          kind: "capture_incomplete",
          analysisId: terminalStart.analysisId,
          runId: terminalStart.runId,
          requestId: terminalStart.requestId,
          scenario: terminalStart.scenario,
          causeCode: "capture_budget_exceeded",
          ...(quotaTerminalSource === "worker" && quotaBlockedFrameBytes !== undefined
            ? { blockedFrameBytes: quotaBlockedFrameBytes } : {}),
        }), "utf8");
        await writeBuffer(socket, encodePublicAuditCaptureBridgeTerminalFrameV1(payload, "coordinator", analysisBudget));
      } catch {
        terminal = false;
        if (context) context.aborted = true;
        reportDiagnostic(options, "transport", "capture_protocol_failed");
      }
    }
    if (terminal) socket.end();
    else socket.destroy();
  }
}

function registerStart(
  start: ReturnType<typeof parsePublicAuditCaptureBridgeStartV1>,
  contexts: Map<string, PublicAuditCaptureBridgeAnalysisContextV1>,
  sessionTimeoutMs: number,
  rendezvousDeadlineAt: number,
  rendezvousRegistry: PublicAuditCaptureRendezvousRegistryV1,
  onDiagnostic?: (event: PublicAuditCaptureBridgeServerDiagnosticV1) => void,
): PublicAuditCaptureBridgeAnalysisContextV1 {
  const reportStartReason = (stateReason: NonNullable<PublicAuditCaptureBridgeServerDiagnosticV1["stateReason"]>) => {
    try { onDiagnostic?.({ stage: "start_validation", causeCode: "capture_protocol_failed", stateReason }); } catch { /* Diagnostics cannot affect protocol state. */ }
  };
  pruneInactiveContexts(contexts, rendezvousRegistry);
  let context = contexts.get(start.analysisId);
  if (!context) {
    if (contexts.size >= MAX_REMEMBERED_ANALYSIS_IDS) {
      reportStartReason("analysis_context_capacity");
      throw protocolFailure();
    }
    if (start.scenario !== "reject") {
      reportStartReason("initial_scenario_required");
      context = {
        analysisId: start.analysisId,
        hostname: start.hostname,
        targetUrl: start.targetUrl,
        budget: undefined,
        deadlineAt: Math.min(Date.now() + sessionTimeoutMs, rendezvousDeadlineAt),
        seenRunIds: undefined,
        seenRequestIds: undefined,
        nextScenario: "complete",
        branchResults: [],
        rejectionComplete: false,
        acceptanceComplete: false,
        complete: false,
        active: false,
        aborted: true,
      };
      contexts.set(start.analysisId, context);
      throw protocolFailure();
    }
    context = {
      analysisId: start.analysisId,
      hostname: start.hostname,
      targetUrl: start.targetUrl,
      budget: createPublicAuditCaptureBridgeByteBudgetV1(),
      deadlineAt: Math.min(Date.now() + sessionTimeoutMs, rendezvousDeadlineAt),
      seenRunIds: new Set(),
      seenRequestIds: new Set(),
      nextScenario: "reject",
      branchResults: [],
      rejectionComplete: false,
      acceptanceComplete: false,
      complete: false,
      active: false,
      aborted: false,
    };
    contexts.set(start.analysisId, context);
    context.expiryTimer = setTimeout(() => {
      context!.aborted = true;
      if (context!.active) context!.expireActive?.();
      else releaseContextDetails(context!);
    }, Math.max(1, context.deadlineAt - Date.now()));
    context.expiryTimer.unref?.();
  }

  if (context.targetUrl !== start.targetUrl) {
    reportStartReason("branch_identity_mismatch");
    abortContext(context);
    throw protocolFailure();
  }
  if (context.complete) {
    reportStartReason("analysis_complete");
    throw protocolFailure();
  }
  if (context.active) {
    reportStartReason("session_active");
    abortContext(context);
    throw protocolFailure();
  }
  if (context.aborted) {
    reportStartReason("analysis_aborted");
    abortContext(context);
    throw protocolFailure();
  }
  if (context.nextScenario !== start.scenario) {
    reportStartReason("scenario_out_of_order");
    abortContext(context);
    throw protocolFailure();
  }
  if (Date.now() >= context.deadlineAt) {
    reportStartReason("deadline_expired");
    abortContext(context);
    throw protocolFailure();
  }
  const branchIdentityMatches = start.scenario === "reject"
    ? context.seenRunIds?.size === 0 && context.seenRequestIds?.size === 0
    : context.seenRunIds?.size === 1 && context.seenRunIds.has(start.runId) &&
      context.seenRequestIds?.size === 1 && context.seenRequestIds.has(start.requestId);
  if (!branchIdentityMatches) {
    reportStartReason("branch_identity_mismatch");
    abortContext(context);
    throw protocolFailure();
  }
  if (!context.seenRunIds || !context.seenRequestIds) {
    reportStartReason("analysis_context_released");
    abortContext(context);
    throw protocolFailure();
  }
  if (start.scenario === "reject" && context.budget?.bytesUsed === 0) context.budget.enableTerminalReserve();
  if (start.scenario === "reject") {
    context.seenRunIds?.add(start.runId);
    context.seenRequestIds?.add(start.requestId);
  }
  context.active = true;
  return context;
}

function assertAllowedCommand(
  scenario: PublicAuditCaptureBridgeScenarioV1,
  snapshot: PublicAuditCaptureBridgeSnapshotV1,
  command: PublicAuditCaptureBridgeSessionCommandV1,
): void {
  const allowed = scenario === "reject"
    ? snapshot.phase === "before_consent" && snapshot.turnId === 1 && command.kind === "reject"
    : snapshot.phase === "before_consent" && snapshot.turnId === 1 && command.kind === "accept" ||
      snapshot.phase === "accepted" && snapshot.turnId === 2 && command.kind === "reload_after_accept" ||
      snapshot.phase === "accepted" && snapshot.turnId === 3 && command.kind === "withdraw" ||
      snapshot.phase === "after_withdrawal" && snapshot.turnId === 4 && command.kind === "reload_after_withdrawal";
  if (!allowed) throw protocolFailure();
}

function dnsAttemptLimitForScenario(
  context: PublicAuditCaptureBridgeAnalysisContextV1,
  scenario: PublicAuditCaptureBridgeScenarioV1,
): number {
  if (scenario === "reject") return MAX_DNS_ATTEMPTS_PER_BRANCH;
  const reject = context.branchResults.find((result) => result.branch === "reject");
  if (!reject) throw new Error("public_audit_capture_session_facts_invalid");
  return Math.min(
    MAX_DNS_ATTEMPTS_PER_BRANCH,
    MAX_DNS_ATTEMPTS_PER_ANALYSIS - reject.dnsAttemptsConsumed,
  );
}

function nextSnapshotTransition(
  scenario: PublicAuditCaptureBridgeScenarioV1,
  current: PublicAuditCaptureBridgeSnapshotV1,
  command: PublicAuditCaptureBridgeSessionCommandV1,
): { phase: PublicAuditCaptureBridgePhaseV1; turnId: number } {
  if (scenario === "reject" && command.kind === "reject" && current.turnId === 1) {
    return { phase: "rejected", turnId: 2 };
  }
  if (scenario === "accept_withdraw") {
    if (command.kind === "accept" && current.turnId === 1) return { phase: "accepted", turnId: 2 };
    if (command.kind === "reload_after_accept" && current.turnId === 2) return { phase: "accepted", turnId: 3 };
    if (command.kind === "withdraw" && current.turnId === 3) return { phase: "after_withdrawal", turnId: 4 };
    if (command.kind === "reload_after_withdrawal" && current.turnId === 4) {
      return { phase: "after_withdrawal_reload", turnId: 5 };
    }
  }
  throw protocolFailure();
}

function finishScenario(
  context: PublicAuditCaptureBridgeAnalysisContextV1,
  progress: ScenarioSessionProgressV1,
  quotaTerminal = false,
): void {
  const finalSnapshot = progress.finalSnapshot;
  if (quotaTerminal) {
    context.rejectionComplete = false;
    context.acceptanceComplete = false;
    context.complete = false;
    context.nextScenario = "complete";
    return;
  }
  if (progress.scenario === "reject") {
    context.rejectionComplete = progress.appliedCommands.has("reject") &&
      finalSnapshot?.phase === "rejected" && finalSnapshot.turnId === 2;
    context.nextScenario = "accept_withdraw";
    return;
  }

  context.acceptanceComplete = progress.appliedCommands.has("accept") &&
    progress.appliedCommands.has("reload_after_accept") &&
    progress.appliedCommands.has("withdraw") &&
    progress.appliedCommands.has("reload_after_withdrawal") &&
    finalSnapshot?.phase === "after_withdrawal_reload" && finalSnapshot.turnId === 5;
  context.complete = context.rejectionComplete && context.acceptanceComplete;
  context.nextScenario = "complete";
}

function requireBudget(context: PublicAuditCaptureBridgeAnalysisContextV1) {
  if (!context.budget) throw protocolFailure();
  return context.budget;
}

function abortContext(context: PublicAuditCaptureBridgeAnalysisContextV1): void {
  context.aborted = true;
  context.abortActive?.();
  if (!context.active) releaseContextDetails(context);
}

async function abortRendezvous(
  options: PublicAuditCaptureBridgeServerV1Options,
  analysisId: string,
  genericRequestId: string | undefined,
): Promise<void> {
  if (!genericRequestId) return;
  await options.rendezvousRegistry.abort(analysisId, genericRequestId).catch(() => false);
}

function releaseContextDetails(context: PublicAuditCaptureBridgeAnalysisContextV1): void {
  if (context.expiryTimer) clearTimeout(context.expiryTimer);
  context.expiryTimer = undefined;
  context.budget = undefined;
  context.seenRunIds?.clear();
  context.seenRunIds = undefined;
  context.seenRequestIds?.clear();
  context.seenRequestIds = undefined;
  context.branchResults.length = 0;
}

function pruneInactiveContexts(
  contexts: Map<string, PublicAuditCaptureBridgeAnalysisContextV1>,
  rendezvousRegistry: PublicAuditCaptureRendezvousRegistryV1,
): void {
  const now = Date.now();
  for (const [analysisId, context] of contexts) {
    const expired = now >= context.deadlineAt;
    if (!context.active && (context.complete || context.aborted || expired) &&
        !rendezvousRegistry.isActivePublicAudit(analysisId, context.hostname)) {
      releaseContextDetails(context);
      contexts.delete(analysisId);
    }
  }
}

type InitialControlFrameV1 = {
  frameBytes: Buffer;
  seedBytes: Buffer;
  trailingBytes: number;
  unbufferedBytes: number;
};

/** Reads only the bounded initial control frame before selecting its shared analysis budget. */
function readInitialControlFrame(socket: Socket): Promise<InitialControlFrameV1> {
  return new Promise((resolve, reject) => {
    let captured = Buffer.alloc(0);
    let observedBytes = 0;
    let expectedFrameBytes: number | undefined;
    let settled = false;
    const cleanup = () => {
      socket.removeListener("data", onData);
      socket.removeListener("error", onError);
      socket.removeListener("close", onClose);
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(protocolFailure());
    };
    const onError = () => fail();
    const onClose = () => fail();
    const onData = (chunk: Buffer | string) => {
      const bytes = Buffer.from(chunk);
      observedBytes += bytes.byteLength;
      const remaining = MAX_INITIAL_CONTROL_FRAME_BYTES - captured.byteLength;
      if (remaining > 0) captured = Buffer.concat([captured, bytes.subarray(0, remaining)]);
      if (captured.byteLength >= 4 && expectedFrameBytes === undefined) {
        const bodyBytes = captured.readUInt32BE(0);
        if (bodyBytes < 2 || bodyBytes > 64 * 1024 + 1) return fail();
        expectedFrameBytes = 4 + bodyBytes;
      }
      if (expectedFrameBytes !== undefined && captured.byteLength >= expectedFrameBytes) {
        if (captured[4] !== 0x01) return fail();
        settled = true;
        cleanup();
        socket.pause();
        resolve({
          frameBytes: captured.subarray(0, expectedFrameBytes),
          seedBytes: captured,
          trailingBytes: Math.max(0, captured.byteLength - expectedFrameBytes),
          unbufferedBytes: Math.max(0, observedBytes - captured.byteLength),
        });
      }
    };
    socket.on("data", onData);
    socket.once("error", onError);
    socket.once("close", onClose);
    socket.resume();
  });
}

function parseInitialStart(frame: Buffer): unknown {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(frame.subarray(5));
    return JSON.parse(text) as unknown;
  } catch { throw protocolFailure(); }
}

async function captureAndSendSnapshot(
  session: PublicAuditCaptureBridgeSessionV1,
  ids: { analysisId: string; runId: string; requestId: string },
  socket: Socket,
  budget: ReturnType<typeof createPublicAuditCaptureBridgeByteBudgetV1>,
  signal: AbortSignal,
  expected: { phase: PublicAuditCaptureBridgePhaseV1; turnId: number },
): Promise<PublicAuditCaptureBridgeSnapshotV1> {
  const captured = await session.captureSnapshot(signal);
  if (signal.aborted || !Buffer.isBuffer(captured.png) || captured.png.byteLength < PNG_SIGNATURE.byteLength ||
      !captured.png.subarray(0, PNG_SIGNATURE.byteLength).equals(PNG_SIGNATURE)) throw protocolFailure();
  const snapshot = parsePublicAuditCaptureBridgeSnapshotV1({
    protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
    kind: "snapshot",
    ...ids,
    turnId: captured.turnId,
    snapshotId: randomUUID(),
    phase: captured.phase,
    viewport: captured.viewport,
    nodes: captured.nodes,
    screenshotBytes: captured.png.byteLength,
    screenshotSha256: createHash("sha256").update(captured.png).digest("hex"),
  }, ids);
  if (snapshot.phase !== expected.phase || snapshot.turnId !== expected.turnId) throw protocolFailure();
  await writeFrame(socket, "control", snapshot, budget);
  await writeBytesFrame(socket, captured.png, budget);
  return snapshot;
}

function createActionResult(
  decision: PublicAuditCaptureBridgeDecisionV1,
  outcome: PublicAuditCaptureBridgeActionOutcomeV1,
): PublicAuditCaptureBridgeActionResultV1 {
  return {
    protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
    kind: "action_result",
    analysisId: decision.analysisId,
    runId: decision.runId,
    requestId: decision.requestId,
    turnId: decision.turnId,
    snapshotId: decision.snapshotId,
    phase: decision.phase,
    commandKind: decision.command.kind,
    status: outcome.status,
    causeCode: outcome.causeCode,
  };
}

async function writeFrame(
  socket: Socket,
  type: "control",
  value: unknown,
  budget: ReturnType<typeof createPublicAuditCaptureBridgeByteBudgetV1>,
): Promise<void> {
  let payload: Buffer;
  try { payload = Buffer.from(JSON.stringify(value), "utf8"); } catch { throw protocolFailure(); }
  await writeBuffer(socket, encodePublicAuditCaptureBridgeFrameV1(type, payload, budget));
}

async function writeBytesFrame(
  socket: Socket,
  payload: Buffer,
  budget: ReturnType<typeof createPublicAuditCaptureBridgeByteBudgetV1>,
): Promise<void> {
  await writeBuffer(socket, encodePublicAuditCaptureBridgeFrameV1("png", payload, budget));
}

function writeBuffer(socket: Socket, buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.destroyed) return reject(protocolFailure());
    socket.write(buffer, (error) => error ? reject(protocolFailure()) : resolve());
  });
}

class BridgeFrameReaderV1 {
  private readonly queue: PublicAuditCaptureBridgeFrameV1[] = [];
  private readonly waiters: Array<{ resolve: (frame: PublicAuditCaptureBridgeFrameV1) => void; reject: (error: Error) => void }> = [];
  private failure: Error | undefined;

  constructor(
    socket: Socket,
    decoder: ReturnType<typeof createPublicAuditCaptureBridgeFrameDecoderV1>,
    seedBytes: Buffer,
  ) {
    socket.on("data", (chunk: Buffer | string) => {
      try {
        this.queue.push(...decoder.feed(Buffer.from(chunk)));
        this.flush();
      } catch (error) {
        const budgetExceeded = error instanceof Error && error.message === "public_audit_capture_bridge_budget_exceeded";
        this.fail(budgetExceeded ? error : protocolFailure());
        if (budgetExceeded) socket.pause();
        else socket.destroy();
      }
    });
    socket.once("end", () => {
      try { decoder.finish(); } catch { this.fail(protocolFailure()); return; }
      this.fail(protocolFailure());
    });
    socket.once("error", () => this.fail(protocolFailure()));
    socket.once("close", () => this.fail(protocolFailure()));
    if (seedBytes.byteLength > 0) {
      this.queue.push(...decoder.feed(seedBytes));
      this.flush();
    }
    socket.resume();
  }

  readFrame(): Promise<PublicAuditCaptureBridgeFrameV1> {
    const queued = this.queue.shift();
    if (queued) return Promise.resolve(queued);
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }));
  }

  hasQueuedFrame(): boolean { return this.queue.length > 0; }

  private flush(): void {
    while (this.queue.length > 0 && this.waiters.length > 0) {
      const waiter = this.waiters.shift();
      const frame = this.queue.shift();
      if (waiter && frame) waiter.resolve(frame);
    }
  }

  private fail(error: Error): void {
    if (this.failure) return;
    this.failure = error;
    for (const waiter of this.waiters.splice(0)) waiter.reject(error);
  }
}

function parseJson(payload: Buffer): unknown {
  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(payload);
    return JSON.parse(decoded) as unknown;
  } catch { throw protocolFailure(); }
}

function isCaptureIncomplete(value: unknown): boolean {
  return isRecord(value) && value.kind === "capture_incomplete";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function protocolFailure(): Error { return new Error("public_audit_capture_bridge_protocol_failed"); }

function reportDiagnostic(
  options: PublicAuditCaptureBridgeServerV1Options,
  stage: PublicAuditCaptureBridgeServerDiagnosticV1["stage"],
  causeCode: PublicAuditCaptureBridgeServerDiagnosticV1["causeCode"],
  stateReason?: PublicAuditCaptureBridgeServerDiagnosticV1["stateReason"],
): void {
  try { options.onDiagnostic?.({ stage, causeCode, ...(stateReason ? { stateReason } : {}) }); } catch { /* Diagnostics cannot affect cleanup. */ }
}

function validateOptions(options: PublicAuditCaptureBridgeServerV1Options): void {
  if (process.platform === "win32" || options.socketPath.length === 0 ||
      !Number.isSafeInteger(options.socketUid) || options.socketUid < 0 ||
      !Number.isSafeInteger(options.socketGid) || options.socketGid < 0 ||
      !Number.isSafeInteger(options.maxConnections ?? DEFAULT_MAX_CONNECTIONS) ||
      (options.maxConnections ?? DEFAULT_MAX_CONNECTIONS) < 1 ||
      !Number.isSafeInteger(options.sessionTimeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS) ||
      (options.sessionTimeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS) < 1 ||
      typeof options.authorizeHostname !== "function" ||
      typeof options.rendezvousRegistry?.acceptBridge !== "function" ||
      typeof options.rendezvousRegistry?.isActivePublicAudit !== "function" ||
      typeof options.rendezvousRegistry?.markBridgeTerminal !== "function" ||
      typeof options.rendezvousRegistry?.abort !== "function" ||
      typeof options.createSession !== "function") throw new Error("public_audit_capture_bridge_config_invalid");
}

async function assertPrivateDirectory(socketPath: string, expectedUid: number, expectedGid: number): Promise<void> {
  let directory;
  try { directory = await stat(dirname(socketPath)); } catch { throw new Error("public_audit_capture_bridge_socket_untrusted"); }
  if (!directory.isDirectory() || directory.uid !== expectedUid || directory.gid !== expectedGid ||
      (directory.mode & 0o027) !== 0) throw new Error("public_audit_capture_bridge_socket_untrusted");
}

function listen(server: Server, socketPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = () => { server.removeListener("listening", onListening); reject(new Error("public_audit_capture_bridge_socket_setup_failed")); };
    const onListening = () => { server.removeListener("error", onError); resolve(); };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(socketPath);
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
  });
}

async function unlinkOwnedSocket(
  socketPath: string,
  expected: { dev: number; ino: number } | undefined,
): Promise<void> {
  if (!expected) return;
  const current = await lstat(socketPath).catch(() => null);
  if (current?.isSocket() && current.dev === expected.dev && current.ino === expected.ino) {
    await unlink(socketPath).catch(() => undefined);
  }
}
