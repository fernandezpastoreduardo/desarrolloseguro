import {
  normalizeHostname,
  parsePublicAuditPublishedReportV1,
  parsePublicAuditRunV1,
  type PublicAuditPublishedReportV1,
  type PublicAuditRunV1,
  type PublicAuditSourceRegistryV1,
} from "@desarrolloseguro/core";
import {
  projectPublicAuditCaptureDeterministicObservationsV1,
  type PublicAuditCaptureDeterministicFactsV1,
  type PublicAuditCaptureDeterministicObservationsV1,
} from "./public-audit-capture-deterministic-observations-v1.js";
import type { PublicAuditLunaInvestigationFlowResultV1 } from "./public-audit-luna-investigation-flow-v1.js";
import {
  RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS,
  RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
} from "./runtime-coordinator-timeouts.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const PROCESSOR_PROFILE = "public-audit-v1" as const;
const PROCESSOR_HEARTBEAT_INTERVAL_MS = 10_000;
const PROCESSOR_CLEANUP_GRACE_MS = RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS - RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS;
const CAPTURE_CAUSES = ["capture_observation_incomplete", "capture_timeout", "capture_protocol_failed", "capture_budget_exceeded"] as const;
const PROGRESS_CODES = ["started", "completed", "partial", "unavailable", "failed"] as const;

export type PublicAuditProcessorClaimV1 = {
  analysisId: string;
  hostname: string;
  targetUrl: string;
  profileVersion: typeof PROCESSOR_PROFILE;
  leaseToken: string;
};

export type PublicAuditProcessorStageV1 =
  | "target_resolution" | "navigation" | "capture" | "consent"
  | "deterministic_checks" | "luna_analysis" | "persistence";

export type PublicAuditProcessorDiagnosticV1 = {
  stage: PublicAuditProcessorStageV1;
  code: "capture_protocol_failed" | "target_resolution_failed" | "deterministic_projection_failed"
    | "run_validation_failed" | "luna_interpretation_failed" | "report_validation_failed"
    | "lease_lost" | "processor_cancelled" | "processor_deadline_exceeded"
    | "capture_cleanup_failed" | "processor_cleanup_failed";
};

export type PublicAuditProcessorContextV1 = {
  analysisId: string;
  runId: string;
  requestId: string;
  hostname: string;
  targetUrl: string;
};

export type PublicAuditProcessorTargetV1 = {
  hostname: string;
  finalHostname: string;
  redirectChain: Array<{ fromHostname: string; toHostname: string; statusCode: number }>;
};

export type PublicAuditProcessorCaptureSessionV1 = {
  waitUntilReady(signal: AbortSignal): Promise<unknown>;
  finish(signal: AbortSignal): Promise<unknown>;
  close(): Promise<void>;
};

export type PublicAuditProcessorDependenciesV1 = {
  now(): string;
  createId(): string;
  startLease(input: { analysisId: string; leaseToken: string }, signal: AbortSignal): Promise<{
    signal: AbortSignal;
    renew(): Promise<boolean>;
    close(): Promise<void> | void;
  }>;
  resolveTarget(input: { hostname: string; targetUrl: string; signal: AbortSignal }): Promise<PublicAuditProcessorTargetV1>;
  capture: {
    open(input: PublicAuditProcessorContextV1 & {
      target: PublicAuditProcessorTargetV1;
      signal: AbortSignal;
      onProgress(stage: "capture" | "consent", code: (typeof PROGRESS_CODES)[number]): void;
    }): Promise<PublicAuditProcessorCaptureSessionV1>;
  };
  onProgress(input: { stage: PublicAuditProcessorStageV1; code: (typeof PROGRESS_CODES)[number] }): void;
  sources: PublicAuditSourceRegistryV1;
  interpret: {
    execute(run: PublicAuditRunV1, registry: PublicAuditSourceRegistryV1, signal: AbortSignal): Promise<PublicAuditLunaInvestigationFlowResultV1>;
  };
  assembleRun(input: {
    context: PublicAuditProcessorContextV1;
    target: PublicAuditProcessorTargetV1;
    deterministic: PublicAuditCaptureDeterministicObservationsV1;
    startedAt: string;
    completedAt: string;
    phase: "pre_luna" | "final";
    lunaResult: PublicAuditLunaInvestigationFlowResultV1 | null;
  }): unknown;
  assembleReport(input: {
    context: PublicAuditProcessorContextV1;
    target: PublicAuditProcessorTargetV1;
    capture: PublicAuditCaptureDeterministicFactsV1;
    deterministic: PublicAuditCaptureDeterministicObservationsV1;
    run: PublicAuditRunV1;
    lunaResult: PublicAuditLunaInvestigationFlowResultV1 | null;
  }): unknown;
};

export type PublicAuditProcessorResultV1 =
  | {
    outcome: "ready_for_persistence" | "incomplete";
    analysisId: string;
    runId: string;
    requestId: string;
    run: PublicAuditRunV1;
    report: PublicAuditPublishedReportV1;
  }
  | {
    outcome: "failed" | "lease_lost" | "cancelled";
    analysisId: string;
    runId: string;
    requestId: string;
    diagnostics: [PublicAuditProcessorDiagnosticV1];
  };

/** Orchestrates only the isolated public profile and returns validated in-memory DTOs. */
export function createPublicAuditProcessorV1(dependencies: PublicAuditProcessorDependenciesV1): {
  execute(claimInput: unknown, signal?: AbortSignal): Promise<PublicAuditProcessorResultV1>;
} {
  return {
    async execute(claimInput, externalSignal = new AbortController().signal) {
      const claim = parseClaim(claimInput);
      const runId = parseGeneratedId(dependencies.createId());
      const requestId = parseGeneratedId(dependencies.createId());
      if (runId === requestId) return failed(claim, runId, requestId, "capture", "capture_protocol_failed");
      const context: PublicAuditProcessorContextV1 = {
        analysisId: claim.analysisId,
        runId,
        requestId,
        hostname: claim.hostname,
        targetUrl: claim.targetUrl,
      };
      let terminalResult: PublicAuditProcessorResultV1 | undefined;
      let stage: PublicAuditProcessorStageV1 = "target_resolution";
      let lease: Awaited<ReturnType<PublicAuditProcessorDependenciesV1["startLease"]>> | undefined;
      let session: PublicAuditProcessorCaptureSessionV1 | undefined;
      let captureFinished = false;
      const linked = new AbortController();
      const abort = (code: "lease_lost" | "processor_cancelled" | "processor_deadline_exceeded") => {
        if (!linked.signal.aborted) linked.abort(code);
      };
      const onExternalAbort = () => abort("processor_cancelled");
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      const deadlineTimer = setTimeout(() => abort("processor_deadline_exceeded"), RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS);
      let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
      let renewalInFlight: Promise<boolean> | undefined;
      const abortForLeaseLoss = () => abort("lease_lost");
      const startRenewal = () => {
        if (!lease || linked.signal.aborted || renewalInFlight) return;
        const activeLease = lease;
        const renewal = Promise.resolve().then(() => activeLease.renew());
        renewalInFlight = renewal;
        void renewal.then(
          (renewed) => { if (!renewed) abortForLeaseLoss(); },
          () => abortForLeaseLoss(),
        ).finally(() => {
          if (renewalInFlight === renewal) renewalInFlight = undefined;
        });
      };
      const renewCurrentLease = async (currentStage: PublicAuditProcessorStageV1) => {
        if (!lease) return;
        if (linked.signal.aborted) throw abortError(linked.signal, currentStage);
        startRenewal();
        const renewal = renewalInFlight;
        if (!renewal) throw new ProcessorStageError(currentStage, "lease_lost");
        let renewed: boolean;
        try {
          renewed = await runCancelable(renewal, linked.signal, currentStage);
        } catch (error) {
          if (error instanceof ProcessorStageError) throw error;
          abortForLeaseLoss();
          throw new ProcessorStageError(currentStage, "lease_lost");
        }
        if (!renewed) {
          abortForLeaseLoss();
          throw new ProcessorStageError(currentStage, "lease_lost");
        }
        if (linked.signal.aborted) throw abortError(linked.signal, currentStage);
      };
      try {
        if (externalSignal.aborted) abort("processor_cancelled");
        if (linked.signal.aborted) throw abortError(linked.signal, stage);
        const openingLease = dependencies.startLease({ analysisId: claim.analysisId, leaseToken: claim.leaseToken }, linked.signal);
        const guardedLease = openingLease.then(async (openedLease) => {
          if (linked.signal.aborted) {
            await waitForCleanup(() => openedLease.close(), Date.now() + PROCESSOR_CLEANUP_GRACE_MS);
            throw abortError(linked.signal, stage);
          }
          return openedLease;
        });
        lease = await runCancelable(guardedLease, linked.signal, stage);
        lease.signal.addEventListener("abort", abortForLeaseLoss, { once: true });
        if (externalSignal.aborted) abort("processor_cancelled");
        if (lease.signal.aborted) abortForLeaseLoss();
        await renewCurrentLease(stage);
        heartbeatTimer = setInterval(startRenewal, PROCESSOR_HEARTBEAT_INTERVAL_MS);
        heartbeatTimer.unref?.();

        progress(dependencies, stage, "started");
        const startedAt = dependencies.now();
        const target = parseTarget(await runCancelable(
          dependencies.resolveTarget({ hostname: claim.hostname, targetUrl: claim.targetUrl, signal: linked.signal }), linked.signal, stage,
        ), claim.hostname);
        await renewCurrentLease(stage);
        progress(dependencies, stage, "completed");

        stage = "capture";
        progress(dependencies, stage, "started");
        const opening = dependencies.capture.open({
          ...context,
          target,
          signal: linked.signal,
          onProgress: (captureStage, code) => progress(dependencies, captureStage, code),
        });
        const guardedOpening = opening.then(async (openedSession) => {
          if (linked.signal.aborted) {
            await waitForCleanup(() => openedSession.close(), Date.now() + PROCESSOR_CLEANUP_GRACE_MS);
            throw abortError(linked.signal, stage);
          }
          return openedSession;
        });
        session = await runCancelable(guardedOpening, linked.signal, stage);
        const readiness = await runCancelable(session.waitUntilReady(linked.signal), linked.signal, stage);
        parseReadiness(readiness, context);
        await renewCurrentLease(stage);
        const terminal = parseTerminalCapture(await runCancelable(session.finish(linked.signal), linked.signal, stage), context);
        captureFinished = true;
        await renewCurrentLease(stage);
        progress(dependencies, "capture", terminal.facts.captureComplete ? "completed" : "partial");

        stage = "deterministic_checks";
        progress(dependencies, stage, "started");
        const deterministic = projectPublicAuditCaptureDeterministicObservationsV1(terminal.facts);
        await renewCurrentLease(stage);
        progress(dependencies, stage, deterministic.coverage.complete ? "completed" : "partial");

        let lunaResult: PublicAuditLunaInvestigationFlowResultV1 | null = null;
        let initialRun: PublicAuditRunV1 | undefined;
        if (deterministic.coverage.complete) {
          stage = "luna_analysis";
          progress(dependencies, stage, "started");
          const preLuna = parseBuiltRun(dependencies.assembleRun({
            context, target, deterministic,
            startedAt, completedAt: dependencies.now(),
            phase: "pre_luna", lunaResult: null,
          }), context, false);
          initialRun = preLuna;
          await renewCurrentLease(stage);
          lunaResult = await runCancelable(
            dependencies.interpret.execute(preLuna, dependencies.sources, linked.signal), linked.signal, stage,
          );
          await renewCurrentLease(stage);
          progress(dependencies, stage, "completed");
        }

        stage = "persistence";
        const run = parseBuiltRun(dependencies.assembleRun({
          context, target, deterministic,
          startedAt, completedAt: dependencies.now(),
          phase: "final", lunaResult,
        }), context, true);
        if (initialRun && run.runId !== initialRun.runId) throw stageError("run_validation_failed");
        const report = parseBuiltReport(dependencies.assembleReport({ context, target, capture: terminal.facts, deterministic, run, lunaResult }), context, run);
        await renewCurrentLease(stage);
        terminalResult = {
          outcome: run.status === "incomplete" ? "incomplete" : "ready_for_persistence",
          analysisId: claim.analysisId,
          runId,
          requestId,
          run,
          report,
        };
      } catch (error) {
        const code = linked.signal.aborted
          ? abortCode(linked.signal)
          : error instanceof ProcessorStageError ? error.code
          : stageToFailureCode(stage);
        const diagnosticStage = error instanceof ProcessorStageError && error.stage ? error.stage : stage;
        const outcome = code === "lease_lost" ? "lease_lost" : code === "processor_cancelled" ? "cancelled" : "failed";
        terminalResult = {
          outcome,
          analysisId: claim.analysisId,
          runId,
          requestId,
          diagnostics: [{ stage: diagnosticStage, code }],
        };
      } finally {
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        lease?.signal.removeEventListener("abort", abortForLeaseLoss);
        const cleanupDeadlineAt = Date.now() + PROCESSOR_CLEANUP_GRACE_MS;
        let cleanupFailureStage: PublicAuditProcessorStageV1 | undefined;
        if (session && !captureFinished) {
          if (!await waitForCleanup(() => session!.close(), cleanupDeadlineAt)) cleanupFailureStage = "capture";
        }
        if (lease) {
          if (!await waitForCleanup(() => lease!.close(), cleanupDeadlineAt)) cleanupFailureStage ??= "persistence";
        }
        if (cleanupFailureStage) {
          const code = cleanupFailureStage === "capture" ? "capture_cleanup_failed" : "processor_cleanup_failed";
          terminalResult = { outcome: "failed", analysisId: claim.analysisId, runId, requestId, diagnostics: [{ stage: cleanupFailureStage, code }] };
        } else if (linked.signal.aborted && terminalResult &&
            (terminalResult.outcome === "ready_for_persistence" || terminalResult.outcome === "incomplete")) {
          const code = abortCode(linked.signal);
          const outcome = code === "lease_lost" ? "lease_lost" : code === "processor_cancelled" ? "cancelled" : "failed";
          terminalResult = { outcome, analysisId: claim.analysisId, runId, requestId, diagnostics: [{ stage, code }] };
        }
        clearTimeout(deadlineTimer);
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
      return terminalResult ?? failed(claim, runId, requestId, stage, stageToFailureCode(stage));
    },
  };
}

function parseClaim(input: unknown): PublicAuditProcessorClaimV1 {
  if (!isRecord(input) || !exactKeys(input, ["analysisId", "hostname", "targetUrl", "profileVersion", "leaseToken"]) ||
      typeof input.analysisId !== "string" || !UUID.test(input.analysisId) ||
      typeof input.hostname !== "string" || normalizeSafeHostname(input.hostname) !== input.hostname ||
      input.profileVersion !== PROCESSOR_PROFILE || typeof input.leaseToken !== "string" || input.leaseToken.length < 1 || input.leaseToken.length > 512 ||
      typeof input.targetUrl !== "string" || !validTargetUrl(input.targetUrl, input.hostname)) {
    throw new Error("public_audit_claim_invalid");
  }
  return {
    analysisId: input.analysisId,
    hostname: input.hostname,
    targetUrl: input.targetUrl,
    profileVersion: PROCESSOR_PROFILE,
    leaseToken: input.leaseToken,
  };
}

function parseReadiness(input: unknown, context: PublicAuditProcessorContextV1): void {
  if (!isRecord(input) || !exactKeys(input, ["analysisId", "requestId"]) ||
      input.analysisId !== context.analysisId || input.requestId !== context.requestId) {
    throw new ProcessorStageError("capture", "capture_protocol_failed");
  }
}

function parseTerminalCapture(input: unknown, context: PublicAuditProcessorContextV1): {
  facts: PublicAuditCaptureDeterministicFactsV1;
} {
  if (!isRecord(input) || !exactKeys(input, ["contractVersion", "analysisId", "runId", "requestId", "requestedHostname", "deterministicFacts", "captureComplete", "captureCauseCode"]) ||
      input.contractVersion !== 1 || input.analysisId !== context.analysisId || input.runId !== context.runId ||
      input.requestId !== context.requestId || input.requestedHostname !== context.hostname ||
      typeof input.captureComplete !== "boolean" ||
      !oneOf(CAPTURE_CAUSES, input.captureCauseCode) && input.captureCauseCode !== null ||
      !isRecord(input.deterministicFacts) || input.deterministicFacts.requestId !== context.requestId ||
      input.deterministicFacts.requestedHostname !== context.hostname ||
      input.deterministicFacts.captureComplete !== input.captureComplete ||
      input.deterministicFacts.captureCauseCode !== input.captureCauseCode) {
    throw new ProcessorStageError("capture", "capture_protocol_failed");
  }
  return { facts: input.deterministicFacts as unknown as PublicAuditCaptureDeterministicFactsV1 };
}

function parseTarget(input: unknown, hostname: string): PublicAuditProcessorTargetV1 {
  if (!isRecord(input) || typeof input.hostname !== "string" || input.hostname !== hostname ||
      typeof input.finalHostname !== "string" || normalizeSafeHostname(input.finalHostname) !== input.finalHostname ||
      !Array.isArray(input.redirectChain) || input.redirectChain.length > 20) {
    throw new ProcessorStageError("target_resolution", "target_resolution_failed");
  }
  const redirectChain = input.redirectChain.map((item): PublicAuditProcessorTargetV1["redirectChain"][number] => {
    if (!isRecord(item) || !exactKeys(item, ["fromHostname", "toHostname", "statusCode"]) ||
        typeof item.fromHostname !== "string" || normalizeSafeHostname(item.fromHostname) !== item.fromHostname ||
        typeof item.toHostname !== "string" || normalizeSafeHostname(item.toHostname) !== item.toHostname ||
        typeof item.statusCode !== "number" || !Number.isInteger(item.statusCode) || item.statusCode < 300 || item.statusCode > 399) {
      throw new ProcessorStageError("navigation", "target_resolution_failed");
    }
    return { fromHostname: item.fromHostname, toHostname: item.toHostname, statusCode: item.statusCode };
  });
  if (redirectChain.length === 0 ? input.finalHostname !== hostname :
    redirectChain[0]?.fromHostname !== hostname || redirectChain.at(-1)?.toHostname !== input.finalHostname ||
    redirectChain.some((item, index) => index > 0 && redirectChain[index - 1]?.toHostname !== item.fromHostname)) {
    throw new ProcessorStageError("navigation", "target_resolution_failed");
  }
  return { hostname, finalHostname: input.finalHostname, redirectChain };
}

function parseBuiltRun(input: unknown, context: PublicAuditProcessorContextV1, final: boolean): PublicAuditRunV1 {
  try {
    const run = parsePublicAuditRunV1(input);
    if (run.runId !== context.runId || run.hostname !== context.hostname || run.profileVersion !== PROCESSOR_PROFILE ||
        final && run.status === "complete" && run.lunaModelVersion === null) throw new Error("invalid_run_binding");
    return run;
  } catch {
    throw new ProcessorStageError(final ? "persistence" : "luna_analysis", "run_validation_failed");
  }
}

function parseBuiltReport(input: unknown, context: PublicAuditProcessorContextV1, run: PublicAuditRunV1): PublicAuditPublishedReportV1 {
  try {
    const report = parsePublicAuditPublishedReportV1(input);
    if (report.runId !== context.runId || report.hostname !== context.hostname ||
        report.finalHostname !== run.finalHostname || report.profileVersion !== PROCESSOR_PROFILE ||
        report.status !== run.status) throw new Error("invalid_report_binding");
    return report;
  } catch {
    throw new ProcessorStageError("persistence", "report_validation_failed");
  }
}

async function runCancelable<T>(promise: Promise<T>, signal: AbortSignal, stage: PublicAuditProcessorStageV1): Promise<T> {
  if (signal.aborted) throw abortError(signal, stage);
  return await new Promise<T>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const onAbort = () => {
      cleanup();
      reject(abortError(signal, stage));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then((value) => { cleanup(); resolve(value); }, (error: unknown) => { cleanup(); reject(error); });
  });
}

function abortCode(signal: AbortSignal): "lease_lost" | "processor_cancelled" | "processor_deadline_exceeded" {
  return signal.reason === "lease_lost" || signal.reason === "processor_deadline_exceeded"
    ? signal.reason
    : "processor_cancelled";
}

function abortError(signal: AbortSignal, stage: PublicAuditProcessorStageV1): ProcessorStageError {
  return new ProcessorStageError(stage, abortCode(signal));
}

function progress(dependencies: PublicAuditProcessorDependenciesV1, stage: PublicAuditProcessorStageV1, code: (typeof PROGRESS_CODES)[number]): void {
  dependencies.onProgress({ stage, code });
}

function failed(claim: PublicAuditProcessorClaimV1, runId: string, requestId: string, stage: PublicAuditProcessorStageV1, code: PublicAuditProcessorDiagnosticV1["code"]): PublicAuditProcessorResultV1 {
  return { outcome: "failed", analysisId: claim.analysisId, runId, requestId, diagnostics: [{ stage, code }] };
}

function stageToFailureCode(stage: PublicAuditProcessorStageV1): PublicAuditProcessorDiagnosticV1["code"] {
  if (stage === "target_resolution" || stage === "navigation") return "target_resolution_failed";
  if (stage === "capture" || stage === "consent") return "capture_protocol_failed";
  if (stage === "deterministic_checks") return "deterministic_projection_failed";
  if (stage === "luna_analysis") return "luna_interpretation_failed";
  return "report_validation_failed";
}

function stageError(code: PublicAuditProcessorDiagnosticV1["code"]): ProcessorStageError {
  const stage = code === "run_validation_failed" ? "luna_analysis" : "persistence";
  return new ProcessorStageError(stage, code);
}

function normalizeSafeHostname(input: string): string {
  try {
    return normalizeHostname(input);
  } catch {
    return "";
  }
}

function validTargetUrl(input: string, hostname: string): boolean {
  try {
    const url = new URL(input);
    return url.protocol === "https:" && url.username === "" && url.password === "" && url.port === "" &&
      url.hostname === hostname && url.search === "" && url.hash === "";
  } catch {
    return false;
  }
}

function parseGeneratedId(input: string): string {
  if (!UUID.test(input)) throw new Error("public_audit_processor_id_invalid");
  return input;
}

async function waitForCleanup(operation: () => void | Promise<void>, deadlineAt: number): Promise<boolean> {
  const operationResult = Promise.resolve().then(operation).then(() => true, () => false);
  const remainingMs = deadlineAt - Date.now();
  if (remainingMs <= 0) return false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<boolean>((resolve) => {
    timeout = setTimeout(() => resolve(false), remainingMs);
  });
  try {
    return await Promise.race([operationResult, deadline]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function exactKeys(input: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(input).length === expected.length && expected.every((key) => Object.hasOwn(input, key));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function oneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input as T[number]);
}

class ProcessorStageError extends Error {
  constructor(readonly stage: PublicAuditProcessorStageV1, readonly code: PublicAuditProcessorDiagnosticV1["code"]) {
    super(code);
  }
}
