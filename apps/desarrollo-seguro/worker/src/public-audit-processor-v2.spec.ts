import { describe, expect, it, vi } from "vitest";
import { createPublicAuditCaptureBundleV2 } from "./public-audit-capture-bundle-v2.js";
import { createPublicAuditDeterministicAssessmentV2 } from "./public-audit-deterministic-assessment-v2.js";
import { createPublicAuditProcessorV2, type PublicAuditProcessorV2Dependencies } from "./public-audit-processor-v2.js";

const claim = {
  jobId: "123e4567-e89b-42d3-a456-426614174030",
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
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
const admission = {
  requestedUrl404Context: {
    requestId: ids.requestId,
    targetUrl: claim.targetUrl,
    openedTargetUrls: { reject: claim.targetUrl, accept_withdraw: claim.targetUrl },
  },
};
const bundle = makeBundle();
const beforeRun = runComposition("incomplete");
const finalRun = runComposition("incomplete");
const luna = { status: "completed", manifest: {}, investigation: {
  action: "no_request", initialAdvisory: null, finalAdvisory: null, followupStatus: "not_requested", requestPending: false,
}, modelAdvisories: [{
  advisoryRef: "123e4567-e89b-42d3-a456-426614174035",
  category: "technical_behavior",
  summaryCode: "technical_result_requires_review",
  evidenceRefs: [],
  sourceRefs: [],
}] };
const reportInput = {
  findings: [],
  factGroups: [],
  sources: [],
  legalConsequences: [],
  diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [], limitations: [] },
  limitations: [],
  summaryCode: "audit_incomplete" as const,
};

describe("public audit processor V2 orchestration", () => {
  it("keeps the approved stage order and returns one correlated incomplete aggregate", async () => {
    const calls: string[] = [];
    const progress: unknown[] = [];
    const dependencies = makeDependencies(calls);
    const processor = createPublicAuditProcessorV2(dependencies, (value) => progress.push(value));

    const result = await processor.execute(claim, new AbortController().signal);

    expect(calls).toEqual([
      "admission", "capture", "run_for_luna", "luna", "assessment", "final_run", "report", "cleanup",
    ]);
    expect(result).toMatchObject({
      outcome: "incomplete", analysisId: claim.analysisId, runId: ids.runId, requestId: ids.requestId,
      reportId: ids.reportId,
      requestedUrl404Context: admission.requestedUrl404Context,
      captureFacts: bundle.deterministicFacts,
    });
    expect(progress).toEqual([
      { stage: "target_resolution", code: "started" }, { stage: "target_resolution", code: "completed" },
      { stage: "capture", code: "started" }, { stage: "capture", code: "completed" },
      { stage: "navigation", code: "started" }, { stage: "navigation", code: "completed" },
      { stage: "luna_analysis", code: "started" }, { stage: "luna_analysis", code: "completed" },
      { stage: "deterministic_checks", code: "started" }, { stage: "deterministic_checks", code: "completed" },
      { stage: "assembly", code: "started" }, { stage: "assembly", code: "completed" },
    ]);
    expect(dependencies.assessment.execute).toHaveBeenCalledWith(expect.objectContaining({
      claim, ids: { analysisId: claim.analysisId, ...ids }, luna, signal: expect.anything(),
      reserveBytes: dependencies.budget.reserve,
    }));
    expect(dependencies.reportComposer.compose).toHaveBeenCalledWith({
      runComposition: finalRun,
      reportId: ids.reportId,
      ...reportInput,
      modelAdvisories: luna.modelAdvisories,
    }, admission.requestedUrl404Context);
  });

  it("integrates the deterministic assessment without promoting incomplete capture to a note", async () => {
    const calls: string[] = [];
    const dependencies = makeDependencies(calls);
    dependencies.assessment = createPublicAuditDeterministicAssessmentV2();
    const processor = createPublicAuditProcessorV2(dependencies, () => {});

    const result = await processor.execute(claim, new AbortController().signal);

    expect(result).toMatchObject({ outcome: "incomplete" });
    expect(dependencies.reportComposer.compose).toHaveBeenCalledWith(expect.objectContaining({
      findings: [], factGroups: [], sources: [], legalConsequences: [], summaryCode: "audit_incomplete",
      diagnostics: { diagnostics: [], limitations: [] }, limitations: [],
      modelAdvisories: luna.modelAdvisories,
    }), admission.requestedUrl404Context);
  });

  it("fails closed if assessment tries to replace Luna advisories", async () => {
    const calls: string[] = [];
    const dependencies = makeDependencies(calls);
    dependencies.assessment.execute = vi.fn(async () => ({
      finalRunInput: {}, reportInput,
      modelAdvisories: [],
    } as never));
    const processor = createPublicAuditProcessorV2(dependencies, () => {});

    await expect(processor.execute(claim, new AbortController().signal)).resolves.toMatchObject({
      outcome: "failed", stage: "assembly", failureCode: "report_validation_failed",
    });
    expect(calls).toContain("cleanup");
    expect(calls).not.toContain("final_run");
    expect(calls).not.toContain("report");
  });

  it("does not clean up when admission fails before acquiring a resource", async () => {
    const calls: string[] = [];
    const dependencies = makeDependencies(calls);
    dependencies.admission.execute = vi.fn(async () => { calls.push("admission"); throw new Error("external details"); });
    const processor = createPublicAuditProcessorV2(dependencies, () => {});

    await expect(processor.execute(claim, new AbortController().signal)).resolves.toMatchObject({
      outcome: "failed", stage: "admission", failureCode: "capture_failed",
    });
    expect(calls).toEqual(["admission"]);
  });

  it("cleans resources opened during a failing admission without exposing its error", async () => {
    const calls: string[] = [];
    const dependencies = makeDependencies(calls);
    dependencies.admission.execute = vi.fn(async ({ markCleanupRequired }) => {
      calls.push("admission"); markCleanupRequired(); throw new Error("https://example.org/private?q=secret");
    });
    const processor = createPublicAuditProcessorV2(dependencies, () => {});

    const result = await processor.execute(claim, new AbortController().signal);

    expect(result).toMatchObject({ outcome: "failed", stage: "admission", failureCode: "capture_failed" });
    expect(JSON.stringify(result)).not.toContain("private");
    expect(calls).toEqual(["admission", "cleanup"]);
    expect(dependencies.cleanup.execute).toHaveBeenCalledWith(expect.objectContaining({
      ids: { analysisId: claim.analysisId, ...ids }, signal: expect.any(AbortSignal),
    }));
  });

  it("does not publish an aggregate if cleanup fails after successful composition", async () => {
    const calls: string[] = [];
    const dependencies = makeDependencies(calls);
    dependencies.cleanup.execute = vi.fn(async () => { calls.push("cleanup"); throw new Error("cleanup detail"); });
    const processor = createPublicAuditProcessorV2(dependencies, () => {});

    await expect(processor.execute(claim, new AbortController().signal)).resolves.toMatchObject({
      outcome: "failed", stage: "cleanup", failureCode: "capture_failed",
    });
    expect(calls).toEqual([
      "admission", "capture", "run_for_luna", "luna", "assessment", "final_run", "report", "cleanup",
    ]);
  });

  it("rejects malformed or cross-request admission context before capture", async () => {
    const calls: string[] = [];
    const dependencies = makeDependencies(calls);
    dependencies.admission.execute = vi.fn(async () => {
      calls.push("admission");
      return { requestedUrl404Context: { ...admission.requestedUrl404Context, targetUrl: "https://other.example/" } };
    });
    const processor = createPublicAuditProcessorV2(dependencies, () => {});

    await expect(processor.execute(claim, new AbortController().signal)).resolves.toMatchObject({
      outcome: "failed", stage: "admission", failureCode: "capture_failed",
    });
    expect(calls).toEqual(["admission"]);
  });

  it("returns a safe failure for an invalid shutdown signal", async () => {
    const calls: string[] = [];
    const processor = createPublicAuditProcessorV2(makeDependencies(calls), () => {});

    await expect(processor.execute(claim, {} as AbortSignal)).resolves.toMatchObject({
      outcome: "failed", stage: "admission", failureCode: "capture_failed",
    });
    expect(calls).toEqual([]);
  });

  it("rejects an analysis/job mismatch before calling admission", async () => {
    const calls: string[] = [];
    const processor = createPublicAuditProcessorV2(makeDependencies(calls), () => {});

    await expect(processor.execute({ ...claim, jobId: "123e4567-e89b-42d3-a456-426614174099" }, new AbortController().signal))
      .resolves.toMatchObject({ outcome: "failed", stage: "admission", failureCode: "capture_failed" });
    expect(calls).toEqual([]);
  });

  it("rejects a generated non-v4 identity before admission", async () => {
    const calls: string[] = [];
    const dependencies = makeDependencies(calls);
    dependencies.createId = vi.fn(() => "123e4567-e89b-12d3-a456-426614174099");
    const processor = createPublicAuditProcessorV2(dependencies, () => {});

    await expect(processor.execute(claim, new AbortController().signal))
      .resolves.toMatchObject({ outcome: "failed", stage: "admission", failureCode: "capture_failed" });
    expect(calls).toEqual([]);
  });

  it("keeps cancellation attributed to the active stage and cleans captured resources", async () => {
    const calls: string[] = [];
    const controller = new AbortController();
    const dependencies = makeDependencies(calls);
    dependencies.luna.execute = vi.fn(async () => {
      calls.push("luna");
      controller.abort();
      return luna as unknown as Awaited<ReturnType<typeof dependencies.luna.execute>>;
    });
    const processor = createPublicAuditProcessorV2(dependencies, () => {});

    await expect(processor.execute(claim, controller.signal)).resolves.toMatchObject({
      outcome: "failed", stage: "luna", failureCode: "lease_expired",
    });
    expect(calls).toEqual(["admission", "capture", "run_for_luna", "luna", "cleanup"]);
  });
});

function makeDependencies(calls: string[]): PublicAuditProcessorV2Dependencies {
  let nextId = 0;
  const generated = [ids.runId, ids.requestId, ids.reportId, ids.findingId];
  const report = {
    policyVersion: "public-audit-published-report-v2",
    reportId: ids.reportId,
    runId: ids.runId,
    hostname: claim.hostname,
    profileVersion: claim.profileVersion,
    status: "incomplete",
  };
  const createPort = <T>(name: string, value: T) => ({
    execute: vi.fn(async () => { calls.push(name); return value; }),
  });
  return {
    createId: vi.fn(() => generated[nextId++]!),
    now: vi.fn(() => performance.now()),
    nowDate: vi.fn(() => new Date(1_800_000_000_000)),
    timeoutMs: 120_000,
    cleanupGraceMs: 1_000,
    budget: { reserve: vi.fn() },
    admission: createPort("admission", admission),
    capture: createPort("capture", { bundle }),
    runComposer: createPort("run_for_luna", beforeRun),
    luna: createPort("luna", luna),
    assessment: createPort("assessment", { finalRunInput: {}, reportInput }),
    finalRunComposer: createPort("final_run", finalRun),
    reportComposer: {
      compose: vi.fn(async () => { calls.push("report"); return { run: finalRun.run, report }; }),
    },
    cleanup: {
      execute: vi.fn(async () => { calls.push("cleanup"); }),
    },
  } as unknown as PublicAuditProcessorV2Dependencies;
}

function runComposition(status: "complete" | "incomplete") {
  const run = {
    policyVersion: "public-audit-run-v2",
    runId: ids.runId,
    hostname: claim.hostname,
    profileVersion: claim.profileVersion,
    status,
    startedAt: new Date(1_800_000_000_000).toISOString(),
    completedAt: new Date(1_800_000_060_000).toISOString(),
    coverage: { essentialObservationStatus: status === "complete" ? "complete" : "incomplete" },
    deterministicMeasurements: {
      policyVersion: "public-audit-deterministic-measurements-v1",
      requestId: ids.requestId,
      evidence: [],
    },
    navigationEvents: { requestedNavigations: [], redirectChain: [], documentNavigations: [] },
  };
  return {
    run,
    captureFacts: bundle.deterministicFacts,
    evidence: [],
    recipientObservationStatus: "unknown" as const,
    dataFlows: [],
  };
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
    analysisId: claim.analysisId, runId: ids.runId, requestId: ids.requestId, requestedHostname: claim.hostname,
    deterministicFacts: {
      contractVersion: 2, analysisId: claim.analysisId, runId: ids.runId, requestId: ids.requestId,
      requestedHostname: claim.hostname, captureComplete: false, captureCauseCode: cause,
      branches: [
        { branch: "reject", phases: [phase("before_consent", ["initial"]), phase("rejected", ["after_action"])] },
        { branch: "accept_withdraw", phases: [phase("before_consent", ["initial"]),
          phase("accepted", ["after_action", "after_reload"]), phase("after_withdrawal", ["after_action", "after_reload"])] },
      ],
    },
    navigationFacts: {
      contractVersion: 2, analysisId: claim.analysisId, runId: ids.runId, requestId: ids.requestId,
      requestedHostname: claim.hostname,
      coverage: attributions.map((attribution) => ({ ...attribution, status: "incomplete", causeCode: cause })),
      events: [],
    },
  });
}
