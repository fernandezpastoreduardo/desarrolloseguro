import { describe, expect, it, vi } from "vitest";
import { calculatePublicAuditRubricV1 } from "@desarrolloseguro/core";
import {
  createPublicAuditWorkerLoopV1,
  type PublicAuditWorkerLoopDependenciesV1,
} from "./public-audit-worker-loop-v1.js";
import type {
  PublicAuditProcessorClaimV1,
  PublicAuditProcessorDependenciesV1,
  PublicAuditProcessorResultV1,
} from "./public-audit-processor-v1.js";

const JOB_ID = "123e4567-e89b-42d3-a456-426614174220";
const LEASE_TOKEN = "123e4567-e89b-42d3-a456-426614174224";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174223";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174221";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174222";
const CLAIM = {
  jobId: JOB_ID,
  hostname: "example.org",
  profileVersion: "public-audit-v1" as const,
  targetUrl: "https://example.org/",
  leaseToken: LEASE_TOKEN,
};

describe("public audit worker loop v1", () => {
  it.each(["ready_for_persistence", "incomplete"] as const)("publishes %s through the atomic store only", async (outcome) => {
    const report = validReport(outcome === "incomplete" ? "incomplete" : "complete");
    const run = validRun(outcome === "incomplete" ? "incomplete" : "complete");
    const { dependencies, controller, processorInput, progress } = harness({
      executeResult: readyResult(outcome, run, report),
    });
    const publish = vi.fn().mockResolvedValue(REPORT_ID);
    dependencies.reportStore.publishUnderLease = publish;

    await runUntilIdle(dependencies, controller);

    expect(processorInput()).toEqual({
      analysisId: JOB_ID,
      hostname: CLAIM.hostname,
      targetUrl: CLAIM.targetUrl,
      profileVersion: CLAIM.profileVersion,
      leaseToken: LEASE_TOKEN,
    });
    expect(publish).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledWith(JOB_ID, LEASE_TOKEN, report);
    expect(dependencies.jobStore.fail).not.toHaveBeenCalled();
    expect(progress()).toEqual([]);
  });

  it("maps processor persistence progress to the public assembly stage and awaits it before publishing", async () => {
    let publish!: () => void;
    const publication = new Promise<string>((resolve) => { publish = () => resolve(REPORT_ID); });
    const { dependencies, controller } = harness({
      async execute(onProgress) {
        onProgress({ stage: "persistence", code: "started" });
        onProgress({ stage: "persistence", code: "completed" });
        return readyResult("ready_for_persistence");
      },
    });
    const progressWrites: Array<ReturnType<typeof deferred<boolean>>> = [];
    dependencies.jobStore.updateProgress = vi.fn(() => {
      const current = deferred<boolean>();
      progressWrites.push(current);
      return current.promise;
    });
    dependencies.reportStore.publishUnderLease = vi.fn().mockReturnValue(publication);

    const running = runUntilIdle(dependencies, controller);
    await tick();
    await vi.waitFor(() => expect(dependencies.jobStore.updateProgress).toHaveBeenCalledTimes(1));
    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
    progressWrites[0]!.resolve(true);
    await vi.waitFor(() => expect(dependencies.jobStore.updateProgress).toHaveBeenCalledTimes(2));
    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
    progressWrites[1]!.resolve(true);
    await vi.waitFor(() => expect(dependencies.reportStore.publishUnderLease).toHaveBeenCalledOnce());
    publish();
    await running;

    expect(dependencies.jobStore.updateProgress).toHaveBeenNthCalledWith(1, JOB_ID, LEASE_TOKEN, { stage: "assembly", code: "started" });
    expect(dependencies.jobStore.updateProgress).toHaveBeenNthCalledWith(2, JOB_ID, LEASE_TOKEN, { stage: "assembly", code: "completed" });
  });

  it("fails a processor error only after confirming the lease is still valid", async () => {
    const failure: PublicAuditProcessorResultV1 = {
      outcome: "failed",
      analysisId: JOB_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      diagnostics: [{ stage: "luna_analysis", code: "luna_interpretation_failed" }],
    };
    const { dependencies, controller } = harness({ executeResult: failure });
    const callOrder: string[] = [];
    dependencies.jobStore.renewLease = vi.fn(async () => { callOrder.push("renew"); return true; });
    dependencies.jobStore.fail = vi.fn(async () => { callOrder.push("fail"); return true; });

    await runUntilIdle(dependencies, controller);

    expect(callOrder).toEqual(["renew", "fail"]);
    expect(dependencies.jobStore.fail).toHaveBeenCalledWith(JOB_ID, LEASE_TOKEN, "luna_unavailable");
    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
  });

  it("does not fail or publish when the processor reports a lost lease", async () => {
    const lostLease: PublicAuditProcessorResultV1 = {
      outcome: "lease_lost",
      analysisId: JOB_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      diagnostics: [{ stage: "capture", code: "lease_lost" }],
    };
    const { dependencies, controller } = harness({ executeResult: lostLease });

    await runUntilIdle(dependencies, controller);

    expect(dependencies.jobStore.renewLease).not.toHaveBeenCalled();
    expect(dependencies.jobStore.fail).not.toHaveBeenCalled();
    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
  });

  it("aborts and does not finalize when progress persistence reports a stale lease", async () => {
    let signal: AbortSignal | undefined;
    const { dependencies, controller } = harness({
      async execute(onProgress, jobSignal) {
        signal = jobSignal;
        onProgress({ stage: "capture", code: "started" });
        await new Promise<void>((resolve) => jobSignal.addEventListener("abort", () => resolve(), { once: true }));
        return {
          outcome: "cancelled",
          analysisId: JOB_ID,
          runId: RUN_ID,
          requestId: REQUEST_ID,
          diagnostics: [{ stage: "capture", code: "processor_cancelled" }],
        };
      },
    });
    dependencies.jobStore.updateProgress = vi.fn().mockResolvedValue(false);

    await runUntilIdle(dependencies, controller);

    expect(signal?.aborted).toBe(true);
    expect(dependencies.jobStore.fail).not.toHaveBeenCalled();
    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
  });

  it("does not finalize if a queued progress write rejects", async () => {
    const { dependencies, controller, onDiagnostic } = harness({
      execute(onProgress) {
        onProgress({ stage: "capture", code: "completed" });
        return Promise.resolve(readyResult("ready_for_persistence"));
      },
    });
    dependencies.jobStore.updateProgress = vi.fn().mockRejectedValue(new Error(`private db error ${LEASE_TOKEN}`));

    await runUntilIdle(dependencies, controller);

    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
    expect(dependencies.jobStore.fail).not.toHaveBeenCalled();
    const diagnostics = onDiagnostic.mock.calls.map(([event]) => JSON.stringify(event)).join(" ");
    expect(diagnostics).not.toContain(LEASE_TOKEN);
    expect(diagnostics).not.toContain("private db error");
  });

  it("does not try another terminal operation after atomic publish conflicts", async () => {
    const { dependencies, controller, onDiagnostic } = harness({ executeResult: readyResult("ready_for_persistence") });
    dependencies.reportStore.publishUnderLease = vi.fn().mockRejectedValue(new Error(`secret ${LEASE_TOKEN}`));

    await runUntilIdle(dependencies, controller);

    expect(dependencies.reportStore.publishUnderLease).toHaveBeenCalledOnce();
    expect(dependencies.jobStore.fail).not.toHaveBeenCalled();
    const diagnostics = onDiagnostic.mock.calls.map(([event]) => JSON.stringify(event)).join(" ");
    expect(diagnostics).not.toContain(LEASE_TOKEN);
    expect(diagnostics).not.toContain("secret");
  });

  it("does not claim work after shutdown interrupts the idle wait", async () => {
    const controller = new AbortController();
    const { dependencies } = harness({ onSleep: () => controller.abort() });
    dependencies.jobStore.claimNext = vi.fn().mockResolvedValue(null);

    await createPublicAuditWorkerLoopV1(dependencies).run(controller.signal);

    expect(dependencies.jobStore.claimNext).toHaveBeenCalledOnce();
  });

  it("waits for processor cleanup after active shutdown and ignores its late report", async () => {
    let resolveStarted!: () => void;
    let finishCleanup!: () => void;
    const started = new Promise<void>((resolve) => { resolveStarted = resolve; });
    const cleanup = new Promise<void>((resolve) => { finishCleanup = resolve; });
    const { dependencies, controller } = harness({
      execute: async (_onProgress, signal) => {
        resolveStarted();
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
        await cleanup;
        return readyResult("ready_for_persistence");
      },
    });

    const running = createPublicAuditWorkerLoopV1(dependencies).run(controller.signal);
    await started;
    controller.abort();
    await tick();
    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
    finishCleanup();
    await running;

    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
    expect(dependencies.jobStore.fail).not.toHaveBeenCalled();
  });

  it("depends only on the dedicated public queue and report ports", async () => {
    const { dependencies, controller } = harness({ executeResult: readyResult("ready_for_persistence") });

    await runUntilIdle(dependencies, controller);

    expect(Object.keys(dependencies.jobStore).sort()).toEqual(["claimNext", "fail", "renewLease", "updateProgress"]);
    expect(Object.keys(dependencies.reportStore)).toEqual(["publishUnderLease"]);
  });

  it("rejects crossed DTO bindings without trying publish or failure finalization", async () => {
    const report = validReport("complete");
    report.runId = "123e4567-e89b-42d3-a456-426614174224";
    const run = validRun("complete");
    const { dependencies, controller } = harness({ executeResult: readyResult("ready_for_persistence", run, report) });

    await runUntilIdle(dependencies, controller);

    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
    expect(dependencies.jobStore.fail).not.toHaveBeenCalled();
  });

  it("rejects extra processor fields before they can reach the publisher", async () => {
    const result = readyResult("ready_for_persistence") as unknown as Record<string, unknown>;
    (result.report as Record<string, unknown>).rawResponse = "Set-Cookie: session=secret";
    const { dependencies, controller } = harness({ executeResult: result as unknown as PublicAuditProcessorResultV1 });

    await runUntilIdle(dependencies, controller);

    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
  });

  it("rejects a report whose final destination or redirects differ from the run", async () => {
    const report = validReport("complete");
    report.finalHostname = "other.example";
    report.redirectChain = [{ fromHostname: CLAIM.hostname, toHostname: "other.example", statusCode: 302 }];
    const { dependencies, controller } = harness({ executeResult: readyResult("ready_for_persistence", validRun("complete"), report) });

    await runUntilIdle(dependencies, controller);

    expect(dependencies.reportStore.publishUnderLease).not.toHaveBeenCalled();
  });
});

type ProcessorBehavior = {
  executeResult?: PublicAuditProcessorResultV1;
  execute?: (
    onProgress: PublicAuditProcessorDependenciesV1["onProgress"],
    signal: AbortSignal,
    claim: unknown,
  ) => Promise<PublicAuditProcessorResultV1>;
};

function harness(input: ProcessorBehavior & { onSleep?: () => void } = {}) {
  const controller = new AbortController();
  const progressEvents: Array<{ stage: string; code: string }> = [];
  let currentClaim: unknown;
  const onDiagnostic = vi.fn();
  const dependencies: PublicAuditWorkerLoopDependenciesV1 = {
    jobStore: {
      claimNext: vi.fn().mockResolvedValueOnce(CLAIM).mockResolvedValue(null),
      renewLease: vi.fn().mockResolvedValue(true),
      updateProgress: vi.fn().mockImplementation(async (_jobId, _leaseToken, progress) => { progressEvents.push(progress); return true; }),
      fail: vi.fn().mockResolvedValue(true),
    },
    reportStore: { publishUnderLease: vi.fn().mockResolvedValue(REPORT_ID) },
    createProcessor: vi.fn((onProgress) => ({
      execute: async (claim: PublicAuditProcessorClaimV1, signal: AbortSignal) => {
        currentClaim = claim;
        const result = await (input.execute?.(onProgress, signal, claim) ?? Promise.resolve(input.executeResult ?? readyResult("ready_for_persistence")));
        return result;
      },
    })),
    leaseDurationMs: 600_000,
    idleDelayMs: 1,
    errorDelayMs: 1,
    sleep: vi.fn(async (_delay, signal) => {
      input.onSleep?.();
      if (signal.aborted) return;
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    }),
    onDiagnostic,
  };
  return {
    dependencies,
    controller,
    onDiagnostic,
    processorInput: () => currentClaim,
    progress: () => progressEvents,
  };
}

function readyResult(
  outcome: "ready_for_persistence" | "incomplete",
  run = validRun(outcome === "incomplete" ? "incomplete" : "complete"),
  report = validReport(outcome === "incomplete" ? "incomplete" : "complete"),
): PublicAuditProcessorResultV1 {
  return {
    outcome,
    analysisId: JOB_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    run,
    report,
  } as unknown as PublicAuditProcessorResultV1;
}

function validRun(status: "complete" | "incomplete") {
  const stages = [
    { stage: "target_resolution", state: "complete" },
    { stage: "navigation", state: "complete" },
    { stage: "capture", state: status === "complete" ? "complete" : "incomplete", ...(status === "incomplete" ? { causeCode: "browser_runtime_unavailable" } : {}) },
    { stage: "consent", state: "complete" },
    { stage: "deterministic_checks", state: "complete" },
    { stage: "luna_analysis", state: "complete" },
    { stage: "persistence", state: "complete" },
  ];
  return {
    policyVersion: "public-audit-run-v1",
    runId: RUN_ID,
    hostname: CLAIM.hostname,
    finalHostname: CLAIM.hostname,
    profileVersion: CLAIM.profileVersion,
    deterministicRulesVersion: "public-audit-rules-v1",
    lunaModelVersion: "gpt-6-luna",
    startedAt: "2026-12-10T12:00:00.000Z",
    completedAt: "2026-12-10T12:00:00.000Z",
    status,
    redirectChain: [],
    stages: [
      ...stages,
    ],
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    sources: [],
    observations: [],
    coverage: {
      observedControlIds: [],
      unobserved: status === "complete" ? [] : [{ controlId: "DS-CAPTURE-01", stage: "capture", causeCode: "browser_runtime_unavailable" }],
      essentialObservationStatus: status === "complete" ? "complete" : "incomplete",
    },
  };
}

function validReport(status: "complete" | "incomplete"): Record<string, unknown> & {
  finalHostname: string;
  redirectChain: Array<{ fromHostname: string; toHostname: string; statusCode: number }>;
} {
  const essentialObservationStatus = status === "complete" ? "complete" : "incomplete";
  const rubric = calculatePublicAuditRubricV1({ essentialObservationStatus, findings: [], factGroups: [], evidenceRefs: [], sourceRefs: [] });
  return {
    policyVersion: "public-audit-published-report-v1",
    reportId: REPORT_ID,
    runId: RUN_ID,
    hostname: CLAIM.hostname,
    finalHostname: CLAIM.hostname,
    profileVersion: CLAIM.profileVersion,
    deterministicRulesVersion: "public-audit-rules-v1",
    rubricVersion: rubric.rubricVersion,
    presentationCatalogVersion: "public-audit-published-copy-v1",
    summaryCode: status === "complete" ? "audit_complete" : "audit_incomplete",
    status,
    startedAt: "2026-12-10T12:00:00.000Z",
    completedAt: "2026-12-10T12:00:00.000Z",
    redirectChain: [],
    timeline: [
      { stage: "target_resolution", state: "complete", startedAt: "2026-12-10T12:00:00.000Z", completedAt: "2026-12-10T12:00:00.000Z" },
      { stage: "navigation", state: "complete" },
      { stage: "capture", state: status === "complete" ? "complete" : "incomplete", ...(status === "incomplete" ? { causeCode: "browser_runtime_unavailable" } : {}) },
      { stage: "consent", state: "complete" },
      { stage: "deterministic_checks", state: "complete" },
      { stage: "luna_analysis", state: "complete" },
      { stage: "persistence", state: "complete" },
    ],
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [],
    findings: [],
    factGroups: [],
    score: status === "complete"
      ? { policyVersion: "public-audit-score-v1", rubricVersion: rubric.rubricVersion, state: "scored", value: 100, reasonCodes: [], severityCaps: [] }
      : { policyVersion: "public-audit-score-v1", rubricVersion: rubric.rubricVersion, state: "not_evaluable", value: null, reasonCodes: ["essential_observation_incomplete"], severityCaps: [] },
    rubric,
    sources: [],
    evidence: [],
    recipientObservationStatus: status === "complete" ? "none_observed" : "unknown",
    dataFlows: [],
    legalConsequences: [],
    coverage: {
      observedControlCount: 0,
      unobserved: status === "complete" ? [] : [{ controlId: "DS-CAPTURE-01", stage: "capture", causeCode: "browser_runtime_unavailable" }],
      essentialObservationStatus,
    },
    diagnostics: {
      policyVersion: "public-audit-diagnostics-v1",
      diagnostics: status === "complete" ? [] : [{ stage: "capture", code: "browser_runtime_unavailable", effect: "coverage_gap", controlId: "DS-CAPTURE-01" }],
      limitations: [],
    },
    limitations: [],
  };
}

async function runUntilIdle(dependencies: PublicAuditWorkerLoopDependenciesV1, controller: AbortController): Promise<void> {
  const loop = createPublicAuditWorkerLoopV1(dependencies);
  const running = loop.run(controller.signal);
  await vi.waitFor(() => expect(dependencies.jobStore.claimNext).toHaveBeenCalled());
  await vi.waitFor(() => expect(dependencies.sleep).toHaveBeenCalled());
  controller.abort();
  await running;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => { resolve = settle; });
  return { promise, resolve };
}

async function tick(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}
