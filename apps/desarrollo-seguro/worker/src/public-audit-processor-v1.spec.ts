import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import { describe, expect, it, vi } from "vitest";
import {
  createPublicAuditProcessorV1,
  type PublicAuditProcessorClaimV1,
  type PublicAuditProcessorDependenciesV1,
} from "./public-audit-processor-v1.js";
import type { PublicAuditCaptureDeterministicFactsV1 } from "./public-audit-capture-deterministic-observations-v1.js";

const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174220";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174221";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174222";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174223";
const FINDING_ID = "123e4567-e89b-42d3-a456-426614174225";
const EVIDENCE_ID = "123e4567-e89b-42d3-a456-426614174226";
const ATTRIBUTION_EVIDENCE_ID = "123e4567-e89b-42d3-a456-426614174227";
const AT = "2026-12-10T12:00:00.000Z";
const CLAIM: PublicAuditProcessorClaimV1 = {
  analysisId: ANALYSIS_ID,
  hostname: "example.org",
  targetUrl: "https://example.org/",
  profileVersion: "public-audit-v1",
  leaseToken: "opaque-lease-token",
};
const PHASES = ["before_consent", "rejected", "accepted", "after_withdrawal"] as const;
const HOSTS = ["example.org", "example.org", "example.org", "example.org"];
const HEADER_FLAGS = { hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: false };

function captureFacts(requestId = REQUEST_ID, requestedHostname = "example.org", complete = true): PublicAuditCaptureDeterministicFactsV1 {
  const checkpointTimes: Record<string, number> = {
    "before_consent:reject:initial": 1,
    "before_consent:accept_withdraw:initial": 2,
    "rejected:reject:after_action": 11,
    "accepted:accept_withdraw:after_action": 21,
    "accepted:accept_withdraw:after_reload": 22,
    "after_withdrawal:accept_withdraw:after_action": 31,
    "after_withdrawal:accept_withdraw:after_reload": 32,
  };
  const facts: PublicAuditCaptureDeterministicFactsV1 = {
    contractVersion: 1,
    requestId,
    requestedHostname,
    captureComplete: true,
    captureCauseCode: null,
    phases: PHASES.map((phase, index) => {
      const checkpoints: readonly ("initial" | "after_action" | "after_reload")[] = phase === "before_consent" ? ["initial"]
        : phase === "rejected" ? ["after_action"]
          : ["after_action", "after_reload"];
      return {
        phase,
        checkpoints: (phase === "before_consent" ? ["reject", "accept_withdraw"] as const
          : [phase === "rejected" ? "reject" : "accept_withdraw"] as const)
          .flatMap((branch) => checkpoints.map((checkpoint) => ({
            branch,
            checkpoint,
            status: "complete" as const,
            observedAt: new Date(Date.parse(AT) + checkpointTimes[`${phase}:${branch}:${checkpoint}`]!).toISOString(),
            causeCode: null,
          }))),
        sources: { network: "complete" as const, dns: "complete" as const, tls: "complete" as const, headers: "complete" as const },
        causes: { network: null, dns: null, tls: null, headers: null },
        events: (phase === "before_consent" ? ["reject", "accept_withdraw"] as const
          : [phase === "rejected" ? "reject" : "accept_withdraw"] as const)
          .map((branch, branchIndex) => ({
            sequence: index === 0 ? branchIndex + 1 : index + 2,
            branch,
            documentSequence: index === 0 ? branchIndex + 1 : index + 2,
            connectionSequence: index === 0 ? branchIndex + 1 : index + 2,
            phaseAtStart: phase,
            checkpoint: checkpoints[0]!,
            responsePhase: phase,
            hostname: HOSTS[index]!,
            scheme: "https" as const,
            resourceType: "document" as const,
            isMainDocument: true,
            outcome: "completed" as const,
            statusCode: 200,
            redirect: null,
            securityHeaders: HEADER_FLAGS,
          })),
        dnsResolutions: (phase === "before_consent" ? ["reject", "accept_withdraw"] as const
          : [phase === "rejected" ? "reject" : "accept_withdraw"] as const)
          .map((branch, branchIndex) => ({
            sequence: index === 0 ? branchIndex + 1 : index + 2,
            branch,
            checkpoint: checkpoints[0]!,
            hostname: HOSTS[index]!,
            status: "resolved" as const,
            aRecordCount: 1,
            aaaaRecordCount: 1,
            addressClass: "all_public" as const,
            authorization: "authorized" as const,
          })),
      };
    }),
    tlsConnections: PHASES.flatMap((phase, index) => (phase === "before_consent" ? ["reject", "accept_withdraw"] as const
      : [phase === "rejected" ? "reject" : "accept_withdraw"] as const)
      .map((branch, branchIndex) => ({
        branch,
        connectionSequence: index === 0 ? branchIndex + 1 : index + 2,
        hostname: HOSTS[index]!,
        observedPhase: phase,
        checkpoint: phase === "before_consent" ? "initial" as const : "after_action" as const,
        protocol: "TLSv1.3" as const,
        certificate: "valid" as const,
        hostnameMatch: "match" as const,
      }))),
  };
  if (!complete) {
    facts.captureComplete = false;
    facts.captureCauseCode = "capture_observation_incomplete";
    facts.phases[0]!.sources.network = "incomplete";
    facts.phases[0]!.causes.network = "capture_observation_incomplete";
  }
  if (requestedHostname === "grumphya.com") {
    for (const phase of facts.phases) {
      for (const event of phase.events) event.hostname = requestedHostname;
      for (const dns of phase.dnsResolutions) dns.hostname = requestedHostname;
    }
    for (const connection of facts.tlsConnections) connection.hostname = requestedHostname;
  }
  return facts;
}

function validRun(input: { runId: string; hostname: string; status: "complete" | "incomplete"; essential: "complete" | "incomplete"; preLuna?: boolean; startedAt?: string; completedAt?: string }): Record<string, unknown> {
  const stages = ["target_resolution", "navigation", "capture", "consent", "deterministic_checks", "luna_analysis", "persistence"] as const;
  return {
    policyVersion: "public-audit-run-v1",
    runId: input.runId,
    hostname: input.hostname,
    finalHostname: input.hostname,
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-audit-rules-v1",
    lunaModelVersion: input.status === "complete" ? "gpt-6-luna" : null,
    startedAt: input.startedAt ?? AT,
    completedAt: input.completedAt ?? AT,
    status: input.status,
    redirectChain: [],
    stages: stages.map((stage) => stage === "capture" && input.status === "incomplete"
      ? { stage, state: "incomplete", causeCode: "capture_observation_incomplete" }
      : stage === "luna_analysis" && input.preLuna
        ? { stage, state: "incomplete", causeCode: "analysis_timeout" }
        : { stage, state: "complete" }),
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    sources: [],
    observations: [],
    coverage: {
      observedControlIds: [],
      unobserved: input.essential === "incomplete" ? [{ controlId: "DS-HTTP-01", stage: "capture", causeCode: "capture_observation_incomplete" }] : [],
      essentialObservationStatus: input.essential,
    },
  };
}

function validReport(run: Record<string, unknown>, incomplete = false): Record<string, unknown> {
  const complete = !incomplete;
  const sourceRef = "auditor-measurement";
  const findings = complete ? [{
    findingId: FINDING_ID,
    findingCode: "analytics_before_choice",
    classification: "privacy",
    phase: "before_consent",
    status: "accredited",
    severity: "moderate",
    certainty: "confirmed",
    evidenceRefs: [EVIDENCE_ID],
    sourceRefs: [sourceRef],
    legalBasisRefs: [],
  }] : [];
  const factGroups = complete ? [{ factGroupRef: "tracking-before-consent", findingIds: [FINDING_ID], evidenceRefs: [EVIDENCE_ID] }] : [];
  const rubric = {
    rubricVersion: "public-audit-rubric-v1",
    score: complete ? 92 : null,
    reasonCode: complete ? null : "essential_observation_incomplete",
    groups: complete ? [{ factGroupRef: "tracking-before-consent", severity: "moderate", consequencePenalty: 8, scalePenalty: 0, findingIds: [FINDING_ID] }] : [],
    severityCaps: [],
  };
  const reportHost = run.hostname as string;
  return {
    policyVersion: "public-audit-published-report-v1",
    reportId: REPORT_ID,
    runId: run.runId,
    hostname: reportHost,
    finalHostname: run.finalHostname,
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-audit-rules-v1",
    rubricVersion: rubric.rubricVersion,
    presentationCatalogVersion: "public-audit-published-copy-v1",
    summaryCode: complete ? "accredited_findings" : "audit_incomplete",
    status: complete ? "complete" : "incomplete",
    startedAt: AT,
    completedAt: AT,
    redirectChain: [],
    timeline: [
      { stage: "target_resolution", state: "complete" },
      { stage: "navigation", state: "complete" },
      { stage: "capture", state: complete ? "complete" : "incomplete", ...(!complete ? { causeCode: "evidence_sanitization_failed" } : {}) },
      { stage: "consent", state: "complete" },
      { stage: "deterministic_checks", state: "complete" },
      { stage: "luna_analysis", state: "complete" },
      { stage: "persistence", state: "complete" },
    ],
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: complete ? [{ controlId: "DS-PRIV-01", phase: "before_consent", observedAt: AT, status: "observed", outcome: "fail", causeCode: null, evidenceRefs: [EVIDENCE_ID] }] : [],
    findings,
    factGroups,
    score: complete
      ? { policyVersion: "public-audit-score-v1", rubricVersion: rubric.rubricVersion, state: "scored", value: 92, reasonCodes: [], severityCaps: [] }
      : { policyVersion: "public-audit-score-v1", rubricVersion: rubric.rubricVersion, state: "not_evaluable", value: null, reasonCodes: ["essential_observation_incomplete"], severityCaps: [] },
    rubric,
    sources: [{ sourceRef, version: "auditor-measurement-v1", kind: "auditor_measurement", issuer: "Desarrollo Seguro", title: "Registro de observación de red", url: "https://desarrolloseguro.org/metodologia.html", jurisdiction: "GLOBAL", language: "es", revision: "1", license: "Proprietary", retrievedAt: AT, reviewedAt: AT }],
    evidence: [
      { evidenceRef: EVIDENCE_ID, type: "network", phase: "before_consent", observedAt: AT, hostname: "analytics.example.net", resourceType: "script", scheme: "https", method: "GET", outcome: "completed", statusCode: 200, dataCategory: "network_metadata" },
      { evidenceRef: ATTRIBUTION_EVIDENCE_ID, type: "entity_attribution", phase: "before_consent", observedAt: AT, hostname: "analytics.example.net", attribute: "organization", value: "Example Analytics Ltd", sourceRefs: [sourceRef] },
    ],
    recipientObservationStatus: "observed",
    dataFlows: [{ phase: "before_consent", dataCategory: "network_metadata", destinationHostname: "analytics.example.net", evidenceRefs: [EVIDENCE_ID], certainty: "confirmed", recipient: { organization: { name: "Example Analytics Ltd", evidenceRefs: [ATTRIBUTION_EVIDENCE_ID], sourceRefs: [sourceRef] } } }],
    legalConsequences: [],
    coverage: { observedControlCount: complete ? 1 : 0, unobserved: incomplete ? [{ controlId: "DS-PRIV-01", stage: "capture", causeCode: "evidence_sanitization_failed" }] : [], essentialObservationStatus: complete ? "complete" : "incomplete" },
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: incomplete ? [{ stage: "capture", code: "evidence_sanitization_failed", effect: "essential_observation_failed", controlId: "DS-PRIV-01" }] : [], limitations: [] },
    limitations: ["no_real_submission"],
  };
}

function dependencies(overrides: Partial<PublicAuditProcessorDependenciesV1> = {}) {
  const leaseController = new AbortController();
  const renew = vi.fn().mockResolvedValue(true);
  const ports: PublicAuditProcessorDependenciesV1 = {
    now: () => AT,
    createId: vi.fn().mockReturnValueOnce(RUN_ID).mockReturnValueOnce(REQUEST_ID),
    startLease: vi.fn().mockResolvedValue({
      signal: leaseController.signal,
      renew,
      close: vi.fn(),
    }),
    resolveTarget: vi.fn().mockResolvedValue({ hostname: "example.org", finalHostname: "example.org", redirectChain: [] }),
    capture: {
      open: vi.fn().mockResolvedValue({
        waitUntilReady: vi.fn().mockResolvedValue({ analysisId: ANALYSIS_ID, requestId: REQUEST_ID }),
        finish: vi.fn().mockResolvedValue({
          contractVersion: 1, analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID,
          requestedHostname: "example.org", deterministicFacts: captureFacts(),
          captureComplete: true, captureCauseCode: null,
        }),
        close: vi.fn(),
      }),
    },
    onProgress: vi.fn(),
    sources: PUBLIC_AUDIT_SOURCES_V2,
    interpret: { execute: vi.fn().mockResolvedValue({
      action: "no_request", initialResponse: { policyVersion: "public-audit-luna-response-v1", findings: [], toolRequest: null },
      finalResponse: null, toolRequestPending: false, sourceStatus: null, sourceReason: null,
      recheckResult: null, consentUiResult: null,
    }) },
    assembleRun: vi.fn().mockImplementation(({ context, deterministic, lunaResult, phase, startedAt, completedAt }) => validRun({
      runId: context.runId, hostname: context.hostname,
      status: deterministic.coverage.complete && lunaResult && phase === "final" ? "complete" : "incomplete",
      essential: deterministic.coverage.complete ? "complete" : "incomplete",
      preLuna: phase === "pre_luna",
      startedAt,
      completedAt,
    })),
    assembleReport: vi.fn().mockImplementation(({ run }) => validReport(run, run.status === "incomplete")),
    ...overrides,
  };
  return { ports, leaseController, renew };
}

describe("public audit processor v1", () => {
  it("uses one attempt start for both validated runs and measures each completion before Luna/final validation", async () => {
    const startedAt = "2026-12-10T11:59:00.000Z";
    const preLunaCompletedAt = "2026-12-10T12:01:00.000Z";
    const finalCompletedAt = "2026-12-10T12:02:00.000Z";
    const times = [startedAt, preLunaCompletedAt, finalCompletedAt];
    const order: string[] = [];
    let clockCall = 0;
    const now = vi.fn(() => {
      const currentCall = clockCall++;
      order.push(`clock-${currentCall}`);
      return times[currentCall]!;
    });
    const { ports } = dependencies({
      now,
      resolveTarget: vi.fn(async () => {
        order.push("resolve");
        return { hostname: "example.org", finalHostname: "example.org", redirectChain: [] };
      }),
    });
    const open = ports.capture.open;
    ports.capture.open = vi.fn(async (input) => {
      order.push("capture");
      return open(input);
    });
    const interpret = ports.interpret.execute;
    ports.interpret.execute = vi.fn(async (run, registry, signal) => {
      order.push("luna");
      return interpret(run, registry, signal);
    });

    const result = await createPublicAuditProcessorV1(ports).execute(CLAIM);

    expect(result).toMatchObject({ outcome: "ready_for_persistence" });
    expect(now).toHaveBeenCalledTimes(3);
    expect(order.indexOf("clock-0")).toBeLessThan(order.indexOf("resolve"));
    expect(order.indexOf("resolve")).toBeLessThan(order.indexOf("capture"));
    expect(order.indexOf("luna")).toBeGreaterThan(order.indexOf("clock-1"));
    expect(order.indexOf("clock-2")).toBeGreaterThan(order.indexOf("luna"));
    expect(ports.assembleRun).toHaveBeenNthCalledWith(1, expect.objectContaining({
      startedAt,
      completedAt: preLunaCompletedAt,
      phase: "pre_luna",
    }));
    expect(ports.assembleRun).toHaveBeenNthCalledWith(2, expect.objectContaining({
      startedAt,
      completedAt: finalCompletedAt,
      phase: "final",
    }));
    expect(result).toMatchObject({
      run: { startedAt, completedAt: finalCompletedAt },
    });
  });

  it("rejects query-bearing claims before invoking processor collaborators", async () => {
    const { ports } = dependencies();
    await expect(createPublicAuditProcessorV1(ports).execute({ ...CLAIM, targetUrl: "https://example.org/?campaign=test" }))
      .rejects.toThrow("public_audit_claim_invalid");

    expect(ports.createId).not.toHaveBeenCalled();
    expect(ports.startLease).not.toHaveBeenCalled();
    expect(ports.resolveTarget).not.toHaveBeenCalled();
    expect(ports.capture.open).not.toHaveBeenCalled();
  });

  it("runs capture, deterministic projection, Luna, parsers, and returns a validated in-memory handoff", async () => {
    const { ports, renew } = dependencies();
    const result = await createPublicAuditProcessorV1(ports).execute(CLAIM);

    expect(result).toMatchObject({ outcome: "ready_for_persistence", analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID });
    expect(result).toMatchObject({ run: { status: "complete" }, report: { status: "complete", reportId: REPORT_ID } });
    expect(ports.capture.open).toHaveBeenCalledWith(expect.objectContaining({ analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, hostname: "example.org" }));
    expect(ports.interpret.execute).toHaveBeenCalledOnce();
    expect(renew).toHaveBeenCalledTimes(8);
    expect(ports.onProgress).toHaveBeenCalledWith({ stage: "target_resolution", code: "started" });
    expect(JSON.stringify(result)).not.toContain("opaque-lease-token");
  });

  it("closes capture and returns no report after a terminal result crosses correlation IDs", async () => {
    const wrongCapture = captureFacts();
    wrongCapture.requestId = "123e4567-e89b-42d3-a456-426614174299";
    const close = vi.fn();
    const { ports } = dependencies({
      capture: { open: vi.fn().mockResolvedValue({
        waitUntilReady: vi.fn().mockResolvedValue({ analysisId: ANALYSIS_ID, requestId: REQUEST_ID }),
        finish: vi.fn().mockResolvedValue({ contractVersion: 1, analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, requestedHostname: "example.org", deterministicFacts: wrongCapture, captureComplete: true, captureCauseCode: null }),
        close,
      }) },
    });
    const result = await createPublicAuditProcessorV1(ports).execute(CLAIM);

    expect(result).toMatchObject({ outcome: "failed", diagnostics: [{ stage: "capture", code: "capture_protocol_failed" }] });
    expect(ports.assembleReport).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it("cancels the capture session on lease loss and does not invoke Luna", async () => {
    const { ports, leaseController } = dependencies();
    const close = vi.fn();
    vi.mocked(ports.capture.open).mockResolvedValue({
      waitUntilReady: vi.fn().mockResolvedValue({ analysisId: ANALYSIS_ID, requestId: REQUEST_ID }),
        finish: vi.fn().mockImplementation(async () => {
        leaseController.abort();
        return new Promise(() => undefined);
      }),
      close,
    });
    const result = await createPublicAuditProcessorV1(ports).execute(CLAIM);

    expect(result).toMatchObject({ outcome: "lease_lost", diagnostics: [{ stage: "capture", code: "lease_lost" }] });
    expect(ports.interpret.execute).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it("cancels on caller signal with a safe capture-stage diagnostic", async () => {
    const { ports } = dependencies();
    const close = vi.fn();
    const controller = new AbortController();
    vi.mocked(ports.capture.open).mockResolvedValue({
      waitUntilReady: vi.fn().mockResolvedValue({ analysisId: ANALYSIS_ID, requestId: REQUEST_ID }),
      finish: vi.fn().mockImplementation(async () => {
        controller.abort();
        return new Promise(() => undefined);
      }),
      close,
    });
    const result = await createPublicAuditProcessorV1(ports).execute(CLAIM, controller.signal);

    expect(result).toMatchObject({ outcome: "cancelled", diagnostics: [{ stage: "capture", code: "processor_cancelled" }] });
    expect(ports.interpret.execute).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it("bounds the full processor lifecycle with a deadline and closes a session opened after expiry", async () => {
    vi.useFakeTimers();
    try {
      const lateSession = {
        waitUntilReady: vi.fn(),
        finish: vi.fn(),
        close: vi.fn().mockResolvedValue(undefined),
      };
      let resolveOpen!: (session: typeof lateSession) => void;
      const opening = new Promise<typeof lateSession>((resolve) => { resolveOpen = resolve; });
      const { ports } = dependencies({ capture: { open: vi.fn().mockReturnValue(opening) } });
      const processing = createPublicAuditProcessorV1(ports).execute(CLAIM);

      await vi.advanceTimersByTimeAsync(435_000);
      await expect(processing).resolves.toMatchObject({
        outcome: "failed", diagnostics: [{ stage: "capture", code: "processor_deadline_exceeded" }],
      });
      resolveOpen(lateSession);
      await Promise.resolve();
      await Promise.resolve();

      expect(lateSession.close).toHaveBeenCalledOnce();
      expect(lateSession.waitUntilReady).not.toHaveBeenCalled();
      expect(ports.interpret.execute).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not let a stuck capture cleanup outlive the processor deadline", async () => {
    vi.useFakeTimers();
    try {
      const session = {
        waitUntilReady: vi.fn().mockImplementation(() => new Promise(() => undefined)),
        finish: vi.fn(),
        close: vi.fn().mockImplementation(() => new Promise(() => undefined)),
      };
      const { ports } = dependencies({ capture: { open: vi.fn().mockResolvedValue(session) } });
      const processing = createPublicAuditProcessorV1(ports).execute(CLAIM);
      let settled = false;
      void processing.then(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(435_000);

      expect(session.close).toHaveBeenCalledOnce();
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(5_000);

      await expect(processing).resolves.toMatchObject({
        outcome: "failed", diagnostics: [{ stage: "capture", code: "capture_cleanup_failed" }],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not return a publishable result when lease cleanup exceeds its independent grace", async () => {
    vi.useFakeTimers();
    try {
      const { ports, leaseController, renew } = dependencies();
      vi.mocked(ports.startLease).mockResolvedValue({
        signal: leaseController.signal,
        renew,
        close: vi.fn().mockImplementation(() => new Promise(() => undefined)),
      });
      const processing = createPublicAuditProcessorV1(ports).execute(CLAIM);

      await vi.advanceTimersByTimeAsync(435_000);
      await vi.advanceTimersByTimeAsync(5_000);

      await expect(processing).resolves.toMatchObject({
        outcome: "failed", diagnostics: [{ stage: "persistence", code: "processor_cleanup_failed" }],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits for capture cleanup after external abort before returning cancellation", async () => {
    let markReadyStarted!: () => void;
    const readyStarted = new Promise<void>((resolve) => { markReadyStarted = resolve; });
    let resolveClose!: () => void;
    const deferredClose = new Promise<void>((resolve) => { resolveClose = resolve; });
    let markCloseStarted!: () => void;
    const closeStarted = new Promise<void>((resolve) => { markCloseStarted = resolve; });
    const session = {
      waitUntilReady: vi.fn(() => {
        markReadyStarted();
        return new Promise(() => undefined);
      }),
      finish: vi.fn(),
      close: vi.fn(() => { markCloseStarted(); return deferredClose; }),
    };
    const { ports } = dependencies({ capture: { open: vi.fn().mockResolvedValue(session) } });
    const controller = new AbortController();
    const processing = createPublicAuditProcessorV1(ports).execute(CLAIM, controller.signal);
    await readyStarted;
    controller.abort();
    await closeStarted;

    expect(session.close).toHaveBeenCalledOnce();
    let settled = false;
    void processing.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    resolveClose();
    await expect(processing).resolves.toMatchObject({ outcome: "cancelled" });
  });

  it("keeps at most one lease renewal in flight while a stage is waiting", async () => {
    vi.useFakeTimers();
    try {
      let resolveTarget!: (target: { hostname: string; finalHostname: string; redirectChain: [] }) => void;
      const targetPromise = new Promise<{ hostname: string; finalHostname: string; redirectChain: [] }>((resolve) => { resolveTarget = resolve; });
      let resolveRenewal!: (renewed: boolean) => void;
      const renewal = new Promise<boolean>((resolve) => { resolveRenewal = resolve; });
      const { ports, renew } = dependencies({
        resolveTarget: vi.fn().mockReturnValue(targetPromise),
      });
      renew.mockImplementationOnce(async () => true).mockReturnValue(renewal);
      const controller = new AbortController();
      const processing = createPublicAuditProcessorV1(ports).execute(CLAIM, controller.signal);
      await Promise.resolve();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(renew).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(renew).toHaveBeenCalledTimes(2);

      resolveRenewal(true);
      resolveTarget({ hostname: "example.org", finalHostname: "example.org", redirectChain: [] });
      controller.abort();
      await expect(processing).resolves.toMatchObject({ outcome: "cancelled" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("classifies a rejected lease renewal as lease loss", async () => {
    const { ports, renew } = dependencies();
    renew.mockRejectedValue(new Error("private lease backend error"));

    const result = await createPublicAuditProcessorV1(ports).execute(CLAIM);

    expect(result).toMatchObject({ outcome: "lease_lost", diagnostics: [{ stage: "target_resolution", code: "lease_lost" }] });
    expect(JSON.stringify(result)).not.toContain("private lease backend error");
    expect(ports.resolveTarget).not.toHaveBeenCalled();
  });

  it("returns an incomplete report without Luna when an essential deterministic stage is incomplete", async () => {
    const partial = captureFacts(REQUEST_ID, "example.org", false);
    const { ports } = dependencies({
      capture: { open: vi.fn().mockResolvedValue({
        waitUntilReady: vi.fn().mockResolvedValue({ analysisId: ANALYSIS_ID, requestId: REQUEST_ID }),
        finish: vi.fn().mockResolvedValue({ contractVersion: 1, analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, requestedHostname: "example.org", deterministicFacts: partial, captureComplete: false, captureCauseCode: "capture_observation_incomplete" }),
        close: vi.fn(),
      }) },
    });
    const result = await createPublicAuditProcessorV1(ports).execute(CLAIM);

    expect(result).toMatchObject({ outcome: "incomplete", run: { status: "incomplete", coverage: { essentialObservationStatus: "incomplete" } }, report: { score: { state: "not_evaluable", value: null } } });
    expect(ports.interpret.execute).not.toHaveBeenCalled();
  });

  it("never delegates a public hostname to private processors", async () => {
    const privateProcessor = vi.fn();
    const { ports } = dependencies({
      resolveTarget: vi.fn().mockResolvedValue({ hostname: "grumphya.com", finalHostname: "grumphya.com", redirectChain: [] }),
      capture: { open: vi.fn().mockResolvedValue({
        waitUntilReady: vi.fn().mockResolvedValue({ analysisId: ANALYSIS_ID, requestId: REQUEST_ID }),
        finish: vi.fn().mockResolvedValue({
          contractVersion: 1, analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID,
          requestedHostname: "grumphya.com", deterministicFacts: captureFacts(REQUEST_ID, "grumphya.com"),
          captureComplete: true, captureCauseCode: null,
        }),
        close: vi.fn(),
      }) },
    });
    const publicClaim = { ...CLAIM, hostname: "grumphya.com", targetUrl: "https://grumphya.com/" };
    const result = await createPublicAuditProcessorV1({ ...ports, privateProcessor } as PublicAuditProcessorDependenciesV1).execute(publicClaim);

    expect(result).toMatchObject({ outcome: "ready_for_persistence", report: { hostname: "grumphya.com" } });
    expect(privateProcessor).not.toHaveBeenCalled();
  });
});
