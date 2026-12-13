import { createPublicAuditCausalValidationV1 } from "@desarrolloseguro/core";
import { describe, expect, it, vi } from "vitest";
import type { PublicAuditPublishedReportV2, PublicAuditRunV2 } from "@desarrolloseguro/core";
import type { PublicAuditReportComposerV2Result } from "./public-audit-report-composer-v2.js";
import type { PublicAuditRunLunaAnalysisResultV2 } from "./public-audit-run-luna-analysis-v2.js";
import { createPublicAuditCaptureBundleV2 } from "./public-audit-capture-bundle-v2.js";
import { createPublicAuditDeterministicAssessmentV2 } from "./public-audit-deterministic-assessment-v2.js";
import { createPublicAuditProcessorV2, type PublicAuditProcessorV2Dependencies } from "./public-audit-processor-v2.js";
import { createPublicAuditWorkerLoopV2, type PublicAuditWorkerLoopDependenciesV2 } from "./public-audit-worker-loop-v2.js";

const claim = {
  jobId: "123e4567-e89b-42d3-a456-426614174030",
  hostname: "example.org",
  profileVersion: "public-audit-v1" as const,
  targetUrl: "https://example.org/start",
  leaseToken: "123e4567-e89b-42d3-a456-426614174031",
};
const ids = {
  runId: "123e4567-e89b-42d3-a456-426614174032",
  requestId: "123e4567-e89b-42d3-a456-426614174033",
  reportId: "123e4567-e89b-42d3-a456-426614174034",
  findingId: "123e4567-e89b-42d3-a456-426614174035",
};
const admissionContext = {
  requestId: ids.requestId,
  targetUrl: claim.targetUrl,
  openedTargetUrls: { reject: claim.targetUrl, accept_withdraw: claim.targetUrl },
};
const NOW = 1_800_000_000_000;
const STARTED = new Date(NOW).toISOString();
const COMPLETED = new Date(NOW + 60_000).toISOString();

describe("public audit processor V2 through worker loop and C4", () => {
  it("publishes one correlated ReportV2 aggregate under the same lease and admission context", async () => {
    const shutdown = new AbortController();
    const state = createFixture(shutdown);
    const loop = createPublicAuditWorkerLoopV2({
      jobStore: state.jobStore,
      reportStore: state.reportStore,
      causalValidation: createPublicAuditCausalValidationV1(),
      createProcessor: (onProgress) => createPublicAuditProcessorV2(state.processorDependencies, onProgress),
      heartbeatIntervalMs: 2_000,
      sleep: async (_delay, signal) => {
        if (signal.aborted) return;
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
      },
    });

    await loop.run(shutdown.signal);

    expect(state.publisher.publishV2UnderLease).toHaveBeenCalledOnce();
    expect(state.publisher.publishV2UnderLease).toHaveBeenCalledWith(
      claim.jobId,
      claim.leaseToken,
      expect.objectContaining({
        run: expect.objectContaining({ runId: ids.runId, hostname: claim.hostname, status: "incomplete" }),
        captureFacts: expect.objectContaining({
          analysisId: claim.jobId, runId: ids.runId, requestId: ids.requestId, requestedHostname: claim.hostname,
        }),
        report: expect.objectContaining({ reportId: ids.reportId, runId: ids.runId, status: "incomplete" }),
      }),
      expect.any(Object),
      admissionContext,
    );
    const publishCall = state.publisher.publishV2UnderLease.mock.calls[0];
    expect(publishCall).toBeDefined();
    const aggregate = publishCall![2] as {
      run: { runId: string };
      report: { reportId: string; runId: string };
    };
    expect(aggregate.report.reportId).toBe(ids.reportId);
    expect(aggregate.run.runId).toBe(aggregate.report.runId);
    expect(state.processorDependencies.reportComposer.compose).toHaveBeenCalledWith(
      expect.objectContaining({ reportId: ids.reportId }), admissionContext,
    );
    expect(state.processorDependencies.admission.execute).toHaveBeenCalledWith(expect.objectContaining({
      claim: { ...claim, analysisId: claim.jobId }, requestId: ids.requestId,
    }));
    expect(state.processorDependencies.cleanup.execute).toHaveBeenCalledOnce();
    expect(state.progress.map(({ stage, code }) => `${stage}:${code}`)).toEqual([
      "target_resolution:started", "target_resolution:completed",
      "capture:started", "capture:completed",
      "navigation:started", "navigation:completed",
      "luna_analysis:started", "luna_analysis:completed",
      "deterministic_checks:started", "deterministic_checks:completed",
      "assembly:started", "assembly:completed",
    ]);
    expect(state.jobStore.fail).not.toHaveBeenCalled();
  });

  it("never reaches C4 after heartbeat confirms lease loss during Luna", async () => {
    const shutdown = new AbortController();
    const state = createFixture(shutdown, { loseLeaseAtHeartBeat: true, pauseAtLuna: true });
    const loop = createPublicAuditWorkerLoopV2({
      jobStore: state.jobStore,
      reportStore: state.reportStore,
      causalValidation: createPublicAuditCausalValidationV1(),
      createProcessor: (onProgress) => createPublicAuditProcessorV2(state.processorDependencies, onProgress),
      heartbeatIntervalMs: 1,
      sleep: async (delay, signal) => new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, delay);
        signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
      }),
    });

    await loop.run(shutdown.signal);

    expect(state.processorDependencies.luna.execute).toHaveBeenCalledOnce();
    expect(state.processorDependencies.cleanup.execute).toHaveBeenCalledOnce();
    expect(state.publisher.publishV2UnderLease).not.toHaveBeenCalled();
    expect(state.jobStore.fail).not.toHaveBeenCalled();
  });

  it("rejects a malformed queue claim before any processor port or C4 call", async () => {
    const shutdown = new AbortController();
    const state = createFixture(shutdown, { malformedClaim: true });
    const loop = createPublicAuditWorkerLoopV2({
      jobStore: state.jobStore,
      reportStore: state.reportStore,
      causalValidation: createPublicAuditCausalValidationV1(),
      createProcessor: (onProgress) => createPublicAuditProcessorV2(state.processorDependencies, onProgress),
      sleep: async () => { shutdown.abort(); },
    });

    await loop.run(shutdown.signal);

    expect(state.processorDependencies.admission.execute).not.toHaveBeenCalled();
    expect(state.publisher.publishV2UnderLease).not.toHaveBeenCalled();
    expect(state.processorDependencies.cleanup.execute).not.toHaveBeenCalled();
  });
});

function createFixture(
  shutdown: AbortController,
  options: { loseLeaseAtHeartBeat?: boolean; pauseAtLuna?: boolean; malformedClaim?: boolean } = {},
) {
  const progress: Array<{ stage: string; code: string }> = [];
  let nextId = 0;
  const generated = [ids.runId, ids.requestId, ids.reportId, ids.findingId];
  const bundle = makeBundle();
  const run = {
    policyVersion: "public-audit-run-v2",
    runId: ids.runId,
    hostname: claim.hostname,
    finalHostname: null,
    finalScheme: null,
    profileVersion: claim.profileVersion,
    deterministicRulesVersion: "public-deterministic-rules-v1",
    lunaModelVersion: null,
    startedAt: STARTED,
    completedAt: COMPLETED,
    status: "incomplete",
    coverage: { essentialObservationStatus: "incomplete" },
    deterministicMeasurements: {
      policyVersion: "public-audit-deterministic-measurements-v1",
      requestId: ids.requestId,
      evidence: [],
    },
    navigationEvents: { requestedNavigations: [], redirectChain: [], documentNavigations: [] },
  };
  const runComposition = {
    run,
    captureFacts: bundle.deterministicFacts,
    evidence: [],
    recipientObservationStatus: "unknown" as const,
    dataFlows: [],
  };
  const lunaResult = {
    status: "completed" as const,
    manifest: {},
    investigation: {
      action: "no_request",
      initialAdvisory: null,
      finalAdvisory: null,
      followupStatus: "not_requested",
      requestPending: false,
    },
    modelAdvisories: [],
  } as unknown as PublicAuditRunLunaAnalysisResultV2;
  const report = {
    policyVersion: "public-audit-published-report-v2",
    reportId: ids.reportId,
    runId: ids.runId,
    hostname: claim.hostname,
    finalHostname: null,
    finalScheme: null,
    profileVersion: claim.profileVersion,
    status: "incomplete",
    startedAt: STARTED,
    completedAt: COMPLETED,
  } as unknown as PublicAuditPublishedReportV2;
  const processorDependencies: PublicAuditProcessorV2Dependencies = {
    createId: vi.fn(() => generated[nextId++]!),
    now: vi.fn(() => NOW),
    nowDate: vi.fn(() => new Date(nextId <= 3 ? NOW : NOW + 60_000)),
    timeoutMs: 120_000,
    cleanupGraceMs: 1_000,
    budget: { reserve: vi.fn() },
    admission: {
      execute: vi.fn(async () => ({ requestedUrl404Context: admissionContext })),
    },
    capture: {
      execute: vi.fn(async () => ({ bundle })),
    },
    runComposer: {
      execute: vi.fn(async () => runComposition as never),
    },
    luna: {
      execute: vi.fn(async (_input) => {
        if (options.pauseAtLuna) {
          return new Promise<typeof lunaResult>((resolve) => {
            _input.signal.addEventListener("abort", () => resolve(lunaResult), { once: true });
          });
        }
        return lunaResult;
      }),
    },
    assessment: createPublicAuditDeterministicAssessmentV2(),
    finalRunComposer: {
      execute: vi.fn(async () => runComposition as never),
    },
    reportComposer: {
      compose: vi.fn(() => ({ run: run as unknown as PublicAuditRunV2, report } as PublicAuditReportComposerV2Result)),
    },
    cleanup: { execute: vi.fn(async () => {}) },
  };
  const jobStore = {
    claimNext: vi.fn()
      .mockResolvedValueOnce(options.malformedClaim ? { ...claim, profileVersion: "public-audit-v2" } : claim)
      .mockImplementation(async () => { shutdown.abort(); return null; }),
    renewLease: vi.fn(async () => !options.loseLeaseAtHeartBeat),
    updateProgress: vi.fn(async (_jobId, _leaseToken, value: { stage: string; code: string }) => {
      progress.push(value); return true;
    }),
    fail: vi.fn(async () => true),
  };
  const publisher = {
    publishV2UnderLease: vi.fn(async (...args: Parameters<PublicAuditWorkerLoopDependenciesV2["reportStore"]["publishV2UnderLease"]>) => {
      void args;
      return ids.reportId;
    }),
  };
  return { jobStore, publisher, reportStore: publisher, processorDependencies, progress };
}

function makeBundle() {
  const attributions = [
    { branch: "reject", phase: "before_consent", checkpoint: "initial" },
    { branch: "reject", phase: "rejected", checkpoint: "after_action" },
    { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
    { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" },
    { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" },
    { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" },
    { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" },
  ] as const;
  const cause = "capture_observation_incomplete" as const;
  const phase = (name: string, checkpoints: readonly string[]) => ({
    phase: name,
    checkpoints: checkpoints.map((checkpoint) => ({
      checkpoint, status: "incomplete", observedAt: null, causeCode: cause,
      sourceCauses: { network: cause, dns: cause, tls: cause, headers: cause },
    })),
    sources: { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" },
    causes: { network: cause, dns: cause, tls: cause, headers: cause },
    events: [], dnsResolutions: [], tlsConnections: [],
  });
  return createPublicAuditCaptureBundleV2({
    contractVersion: 2,
    analysisId: claim.jobId,
    runId: ids.runId,
    requestId: ids.requestId,
    requestedHostname: claim.hostname,
    deterministicFacts: {
      contractVersion: 2, analysisId: claim.jobId, runId: ids.runId, requestId: ids.requestId,
      requestedHostname: claim.hostname, captureComplete: false, captureCauseCode: cause,
      branches: [
        { branch: "reject", phases: [phase("before_consent", ["initial"]), phase("rejected", ["after_action"])] },
        { branch: "accept_withdraw", phases: [phase("before_consent", ["initial"]),
          phase("accepted", ["after_action", "after_reload"]), phase("after_withdrawal", ["after_action", "after_reload"])] },
      ],
    },
    navigationFacts: {
      contractVersion: 2, analysisId: claim.jobId, runId: ids.runId, requestId: ids.requestId,
      requestedHostname: claim.hostname,
      coverage: attributions.map((attribution) => ({ ...attribution, status: "incomplete", causeCode: cause })),
      events: [],
    },
  });
}
