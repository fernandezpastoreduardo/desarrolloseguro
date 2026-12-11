import {
  createPublicAuditCaptureBridgeByteBudgetV1,
  type PublicAuditCaptureBridgeByteBudgetV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import {
  runPublicAuditCaptureBridgeClientV1,
  type PublicAuditCaptureBridgeClientOptionsV1,
  type PublicAuditCaptureBridgeClientResultV1,
} from "./public-audit-capture-bridge-client-v1.js";
import type {
  PublicAuditCaptureBridgeScenarioV1,
  PublicAuditCaptureBridgeSessionCommandV1,
  PublicAuditCaptureBridgeSnapshotV1,
} from "./public-audit-capture-bridge-protocol-v1.js";

export type PublicAuditCaptureBridgeAnalysisBranchResultV1 = {
  scenario: PublicAuditCaptureBridgeScenarioV1;
  status: "complete" | "incomplete" | "failed";
  causeCode: string | null;
};

export type PublicAuditCaptureBridgeAnalysisResultV1 = {
  analysisId: string;
  status: "complete" | "incomplete" | "failed";
  scenarios: {
    reject: PublicAuditCaptureBridgeAnalysisBranchResultV1;
    accept_withdraw: PublicAuditCaptureBridgeAnalysisBranchResultV1;
  };
  bytesUsed: number;
};

export type PublicAuditCaptureBridgeAnalysisDecisionV1 = (
  scenario: PublicAuditCaptureBridgeScenarioV1,
  snapshot: PublicAuditCaptureBridgeSnapshotV1,
  png: Buffer,
  signal: AbortSignal,
) => Promise<unknown>;

export type PublicAuditCaptureBridgeAnalysisSessionOptionsV1 = {
  scenario: PublicAuditCaptureBridgeScenarioV1;
  analysisId: string;
  runId: string;
  requestId: string;
  hostname: string;
  targetUrl: string;
  signal: AbortSignal;
  timeoutMs: number;
  byteBudget: PublicAuditCaptureBridgeByteBudgetV1;
  onSnapshot: (snapshot: PublicAuditCaptureBridgeSnapshotV1, png: Buffer, signal: AbortSignal) => Promise<unknown>;
};

export type PublicAuditCaptureBridgeAnalysisOptionsV1 = Pick<
  PublicAuditCaptureBridgeClientOptionsV1,
  "socketPath" | "expectedSocketUid" | "expectedSocketGid" | "analysisId" | "runId" | "requestId" |
  "hostname" | "targetUrl" | "signal" | "timeoutMs"
> & {
  onSnapshot: PublicAuditCaptureBridgeAnalysisDecisionV1;
  /** Test seam for deterministic session ordering and failure injection. */
  runSession?: (options: PublicAuditCaptureBridgeAnalysisSessionOptionsV1) => Promise<PublicAuditCaptureBridgeClientResultV1>;
  /** One shared wire budget across both sequential sessions. */
  byteBudget?: PublicAuditCaptureBridgeByteBudgetV1;
  /** Monotonic clock seam for deadline tests. */
  now?: () => number;
};

const DEFAULT_ANALYSIS_TIMEOUT_MS = 120_000;

const FATAL_CAUSES = new Set([
  "request_aborted",
  "capture_timeout",
  "capture_socket_untrusted",
  "capture_socket_unavailable",
  "capture_configuration_invalid",
  "capture_protocol_failed",
  "capture_cleanup_failed",
  "capture_budget_exceeded",
  "request_budget_exceeded",
  "public_audit_capture_bridge_budget_exceeded",
]);

const BRANCH_FAILURE_CAUSES = new Set([
  "capture_navigation_failed",
  "capture_tls_failed",
  "capture_proxy_tunnel_failed",
  "capture_dns_failed",
  "capture_network_failed",
  "capture_observation_incomplete",
]);

/** Runs the rejection branch and then the independent acceptance/withdrawal branch. */
export async function runPublicAuditCaptureBridgeAnalysisV1(
  options: PublicAuditCaptureBridgeAnalysisOptionsV1,
): Promise<PublicAuditCaptureBridgeAnalysisResultV1> {
  validateOptions(options);
  const byteBudget = options.byteBudget ?? createPublicAuditCaptureBridgeByteBudgetV1();
  if (byteBudget.bytesUsed === 0) byteBudget.enableTerminalReserve();
  const now = options.now ?? Date.now;
  const analysisTimeoutMs = options.timeoutMs ?? DEFAULT_ANALYSIS_TIMEOUT_MS;
  const deadlineAt = now() + analysisTimeoutMs;
  const runSession = options.runSession ?? (async (sessionOptions) =>
    runPublicAuditCaptureBridgeClientV1({
      socketPath: options.socketPath,
      expectedSocketUid: options.expectedSocketUid,
      expectedSocketGid: options.expectedSocketGid,
      analysisId: options.analysisId,
      runId: options.runId,
      requestId: options.requestId,
      hostname: options.hostname,
      targetUrl: options.targetUrl,
      scenario: sessionOptions.scenario,
      signal: options.signal,
      byteBudget: sessionOptions.byteBudget,
      timeoutMs: sessionOptions.timeoutMs,
      onSnapshot: async (snapshot, png, signal) => sessionOptions.onSnapshot(snapshot, png, signal),
    }));

  const scenarios = {} as PublicAuditCaptureBridgeAnalysisResultV1["scenarios"];
  for (const scenario of ["reject", "accept_withdraw"] as const) {
    if (options.signal.aborted) throw new Error("request_aborted");
    try {
      scenarios[scenario] = await runScenario({
        scenario,
        analysisId: options.analysisId,
        runId: options.runId,
        requestId: options.requestId,
        hostname: options.hostname,
        targetUrl: options.targetUrl,
        signal: options.signal,
        byteBudget,
        onDecision: options.onSnapshot,
        runSession,
        now,
        deadlineAt,
      });
      if (scenarios[scenario].status === "incomplete" && scenarios[scenario].causeCode === "capture_budget_exceeded") {
        if (scenario === "reject") {
          scenarios.accept_withdraw = { scenario: "accept_withdraw", status: "incomplete", causeCode: "capture_budget_exceeded" };
        }
        break;
      }
    } catch (error) {
      const causeCode = safeCauseCode(error);
      if (FATAL_CAUSES.has(causeCode)) throw new Error(causeCode, { cause: error });
      if (!BRANCH_FAILURE_CAUSES.has(causeCode)) throw new Error("capture_protocol_failed", { cause: error });
      scenarios[scenario] = { scenario, status: "failed", causeCode };
    }
  }

  const branchResults = [scenarios.reject, scenarios.accept_withdraw];
  const status = branchResults.some((branch) => branch.status === "failed") ? "failed"
    : branchResults.every((branch) => branch.status === "complete") ? "complete" : "incomplete";
  return {
    analysisId: options.analysisId,
    status,
    scenarios,
    bytesUsed: byteBudget.bytesUsed,
  };
}

async function runScenario(options: {
  scenario: PublicAuditCaptureBridgeScenarioV1;
  analysisId: string;
  runId: string;
  requestId: string;
  hostname: string;
  targetUrl: string;
  signal: AbortSignal;
  byteBudget: PublicAuditCaptureBridgeByteBudgetV1;
  onDecision: PublicAuditCaptureBridgeAnalysisDecisionV1;
  runSession: NonNullable<PublicAuditCaptureBridgeAnalysisOptionsV1["runSession"]>;
  now: () => number;
  deadlineAt: number;
}): Promise<PublicAuditCaptureBridgeAnalysisBranchResultV1> {
  const state = { baseline: false, reject: false, rejected: false, accepted: false, acceptedReload: false, withdraw: false, withdrawn: false, withdrawalReload: false };
  let incompleteCause: string | null = null;

  const clientResult = await options.runSession({
    scenario: options.scenario,
    analysisId: options.analysisId,
    runId: options.runId,
    requestId: options.requestId,
    hostname: options.hostname,
    targetUrl: options.targetUrl,
    signal: options.signal,
    timeoutMs: remainingTime(options.deadlineAt, options.now),
    byteBudget: options.byteBudget,
    onSnapshot: async (snapshot, png, signal) => {
      if (signal.aborted) throw new Error("request_aborted");
      if (snapshot.analysisId !== options.analysisId) throw new Error("capture_protocol_failed");

      if (options.scenario === "reject") {
        if (snapshot.phase === "before_consent" && snapshot.turnId === 1 && !state.baseline) {
          state.baseline = true;
          const choice = await options.onDecision(options.scenario, snapshot, png, signal);
          const kind = readCommandKind(choice);
          if (kind === "close") {
            incompleteCause = "capture_observation_incomplete";
            return choice;
          }
          if (kind !== "reject") throw new Error("capture_protocol_failed");
          state.reject = true;
          return choice;
        }
        if (snapshot.phase === "rejected" && snapshot.turnId === 2 && state.reject) {
          state.rejected = true;
          return closeCommand();
        }
        throw new Error("capture_protocol_failed");
      }

      if (snapshot.phase === "before_consent" && snapshot.turnId === 1 && !state.baseline) {
        state.baseline = true;
        const choice = await options.onDecision(options.scenario, snapshot, png, signal);
        const kind = readCommandKind(choice);
        if (kind === "close") {
          incompleteCause = "capture_observation_incomplete";
          return choice;
        }
        if (kind !== "accept") throw new Error("capture_protocol_failed");
        state.accepted = true;
        return choice;
      }
      if (snapshot.phase === "accepted" && snapshot.turnId === 2 && state.accepted && !state.acceptedReload) {
        state.acceptedReload = true;
        return reloadAfterAcceptCommand(snapshot);
      }
      if (snapshot.phase === "accepted" && snapshot.turnId === 3 && state.acceptedReload) {
        const choice = await options.onDecision(options.scenario, snapshot, png, signal);
        const kind = readCommandKind(choice);
        if (kind === "close") {
          incompleteCause = "capture_observation_incomplete";
          return choice;
        }
        if (kind !== "withdraw") throw new Error("capture_protocol_failed");
        state.withdraw = true;
        return choice;
      }
      if (snapshot.phase === "after_withdrawal" && snapshot.turnId === 4 && state.withdraw && !state.withdrawalReload) {
        state.withdrawn = true;
        state.withdrawalReload = true;
        return reloadAfterWithdrawalCommand(snapshot);
      }
      if (snapshot.phase === "after_withdrawal_reload" && snapshot.turnId === 5 && state.withdrawalReload) {
        return closeCommand();
      }
      throw new Error("capture_protocol_failed");
    },
  });

  if (options.signal.aborted) throw new Error("request_aborted");
  if (clientResult.status !== "closed") {
    return {
      scenario: options.scenario,
      status: "incomplete",
      causeCode: clientResult.causeCode,
    };
  }
  const complete = options.scenario === "reject"
    ? state.baseline && state.reject && state.rejected
    : state.baseline && state.accepted && state.acceptedReload && state.withdraw && state.withdrawn && state.withdrawalReload;
  if (!complete) {
    return {
      scenario: options.scenario,
      status: "incomplete",
      causeCode: incompleteCause ?? "capture_observation_incomplete",
    };
  }
  return { scenario: options.scenario, status: "complete", causeCode: null };
}

function closeCommand(): { kind: "close" } {
  return { kind: "close" };
}

function reloadAfterAcceptCommand(snapshot: PublicAuditCaptureBridgeSnapshotV1): PublicAuditCaptureBridgeSessionCommandV1 {
  return {
    protocolVersion: 1,
    kind: "reload_after_accept",
    requestId: snapshot.requestId,
    turnId: 2,
    snapshotId: snapshot.snapshotId,
    phase: "accepted",
  };
}

function reloadAfterWithdrawalCommand(snapshot: PublicAuditCaptureBridgeSnapshotV1): PublicAuditCaptureBridgeSessionCommandV1 {
  return {
    protocolVersion: 1,
    kind: "reload_after_withdrawal",
    requestId: snapshot.requestId,
    turnId: 4,
    snapshotId: snapshot.snapshotId,
    phase: "after_withdrawal",
  };
}

function readCommandKind(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !Object.hasOwn(value, "kind")) return null;
  return (value as { kind?: unknown }).kind as string | null;
}

function safeCauseCode(error: unknown): string {
  if (error instanceof Error && /^[a-z][a-z0-9]*(?:_[a-z0-9]+){0,15}$/u.test(error.message)) return error.message;
  return "capture_protocol_failed";
}

function remainingTime(deadlineAt: number, now: () => number): number {
  const remaining = deadlineAt - now();
  if (!Number.isSafeInteger(remaining) || remaining < 1) throw new Error("capture_timeout");
  return remaining;
}

function validateOptions(options: PublicAuditCaptureBridgeAnalysisOptionsV1): void {
  if (!options || typeof options.analysisId !== "string" || typeof options.runId !== "string" ||
      typeof options.requestId !== "string" || typeof options.hostname !== "string" || typeof options.targetUrl !== "string" ||
      !(options.signal instanceof AbortSignal) || typeof options.onSnapshot !== "function" ||
      typeof options.socketPath !== "string" || options.socketPath.length === 0 ||
      !Number.isSafeInteger(options.expectedSocketUid) || options.expectedSocketUid < 0 ||
      !Number.isSafeInteger(options.expectedSocketGid) || options.expectedSocketGid < 0 ||
      (options.timeoutMs !== undefined && (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1))) {
    throw new Error("capture_configuration_invalid");
  }
}
