import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES } from "./public-audit-v2-browser-diagnostic.js";
import {
  createPublicAuditWorkerLoopV2,
  type PublicAuditWorkerLoopDiagnosticV2,
} from "./public-audit-worker-loop-v2.js";

const claim = {
  jobId: "123e4567-e89b-42d3-a456-426614174030",
  hostname: "example.org",
  profileVersion: "public-audit-v1",
  targetUrl: "https://example.org/audit",
  leaseToken: "123e4567-e89b-42d3-a456-426614174031",
};
const ids = {
  runId: "123e4567-e89b-42d3-a456-426614174032",
  requestId: "123e4567-e89b-42d3-a456-426614174033",
  reportId: "123e4567-e89b-42d3-a456-426614174034",
};
const at = "2026-12-11T12:00:00.000Z";

describe("public audit worker loop V2", () => {
  it("publishes only the correlated V2 aggregate through C4", async () => {
    const controller = new AbortController();
    const calls: string[] = [];
    const aggregate = successResult();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async (input, signal) => {
        expect(input.analysisId).toBe(claim.jobId);
        expect(signal.aborted).toBe(false);
        return aggregate;
      }),
      publish: vi.fn(async (jobId, leaseToken, value) => {
        calls.push("publish");
        expect(jobId).toBe(claim.jobId);
        expect(leaseToken).toBe(claim.leaseToken);
        expect(value).toEqual({ run: aggregate.run, captureFacts: aggregate.captureFacts, report: aggregate.report });
        return ids.reportId;
      }),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).toHaveBeenCalledOnce();
    expect(ports.publish).toHaveBeenCalledWith(claim.jobId, claim.leaseToken,
      { run: aggregate.run, captureFacts: aggregate.captureFacts, report: aggregate.report },
      aggregate.requestedUrl404Context, []);
    expect(ports.fail).not.toHaveBeenCalled();
    expect(calls).toEqual(["publish"]);
  });

  it("publishes an incomplete aggregate without turning it into a failure", async () => {
    const controller = new AbortController();
    const aggregate = successResult("incomplete");
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => aggregate),
      publish: vi.fn(async () => ids.reportId),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).toHaveBeenCalledOnce();
    expect(ports.fail).not.toHaveBeenCalled();
  });

  it("emits the closed browser diagnosis on the internal channel and never hands it to the store", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const aggregate = { ...successResult("incomplete"), browserDiagnostic: { codes: ["navigation_timeout", "proxy_missing"] } };
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => aggregate),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(diagnostics).toContainEqual({
      jobId: claim.jobId, stage: "processor", code: "public_browser_observation_incomplete",
      browserCodes: ["navigation_timeout", "proxy_missing"],
    });
    expect(ports.publish).toHaveBeenCalledWith(claim.jobId, claim.leaseToken,
      { run: aggregate.run, captureFacts: aggregate.captureFacts, report: aggregate.report },
      aggregate.requestedUrl404Context, []);
    expect(JSON.stringify(ports.publish.mock.calls)).not.toContain("navigation_timeout");
    expect(ports.fail).not.toHaveBeenCalled();
  });

  it.each([
    ["free text", { codes: ["Chromium crashed at /home/user"] }],
    ["an empty list", { codes: [] }],
    ["an extra key", { codes: ["navigation_timeout"], detail: "x" }],
  ])("fails closed with report_validation_failed when the browser diagnosis carries %s", async (_label, browserDiagnostic) => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => ({ ...successResult("incomplete"), browserDiagnostic })),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed", "internal_failure");
  });

  it("publishes the closed assembly validator and field of a rejected assembly before failing the job", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const rejection = { validator: "public_audit_capture_bundle_v2_invalid", field: "thirdPartyRequests.outcome" };
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => ({
        outcome: "failed", analysisId: claim.jobId, failureCode: "report_validation_failed", stage: "assembly",
        failureCause: "assembly_failed", assemblyRejection: rejection,
      })),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(diagnostics).toContainEqual(expect.objectContaining({
      stage: "processor", code: "public_assembly_rejected", jobId: claim.jobId,
      assemblyValidator: rejection.validator, assemblyField: rejection.field,
    }));
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed", "internal_failure");
  });

  it.each(PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES)("publishes a complete report that carries the browser diagnosis %s", async (code) => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => ({ ...successResult("complete"), browserDiagnostic: { codes: [code] } })),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).toHaveBeenCalledOnce();
    expect(ports.fail).not.toHaveBeenCalled();
    expect(diagnostics).toContainEqual(expect.objectContaining({ browserCodes: [code] }));
  });

  it("rejects an unknown profile before processor, fail or publisher", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockResolvedValueOnce({ ...claim, profileVersion: "public-audit-v2" }).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      sleep: vi.fn(async () => { controller.abort(); }),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.execute).not.toHaveBeenCalled();
    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).not.toHaveBeenCalled();
    expect(diagnostics).toContainEqual({ stage: "claim", code: "public_claim_invalid" });
  });

  it("fails a malformed result under the confirmed lease without publishing", async () => {
    const controller = new AbortController();
    const bad = { ...successResult(), reportId: "123e4567-e89b-42d3-a456-426614174035" };
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => bad),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed", "internal_failure");
  });

  it("rejects an admission context that differs from the claimed target", async () => {
    const controller = new AbortController();
    const bad = {
      ...successResult(),
      requestedUrl404Context: {
        requestId: ids.requestId,
        targetUrl: "https://example.org/other",
        openedTargetUrls: { reject: "https://example.org/other", accept_withdraw: "https://example.org/other" },
      },
    };
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => bad),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed", "internal_failure");
  });

  it("aborts and does not publish when the heartbeat loses the lease", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const ports = dependencies(controller, {
      leaseDurationMs: 30_000,
      heartbeatIntervalMs: 1,
      renewLease: vi.fn(async () => false),
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async (_input, signal) => new Promise((resolve) => {
        signal.addEventListener("abort", () => resolve(successResult()), { once: true });
      })),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.renewLease).toHaveBeenCalledOnce();
    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).not.toHaveBeenCalled();
    expect(diagnostics).toContainEqual({ jobId: claim.jobId, stage: "heartbeat", code: "public_job_lease_lost" });
  });

  it("serializes lease renewals and aborts on a renewal exception", async () => {
    const controller = new AbortController();
    let activeRenewals = 0;
    let maxActiveRenewals = 0;
    let rejectRenewal: (() => void) | undefined;
    const ports = dependencies(controller, {
      heartbeatIntervalMs: 1,
      renewLease: vi.fn(() => {
        activeRenewals += 1;
        maxActiveRenewals = Math.max(maxActiveRenewals, activeRenewals);
        return new Promise<boolean>((_resolve, reject) => {
          rejectRenewal = () => { activeRenewals -= 1; reject(new Error("private store detail")); };
        });
      }),
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async (_input, signal) => new Promise((resolve) => {
        signal.addEventListener("abort", () => resolve(successResult()), { once: true });
        setTimeout(() => rejectRenewal?.(), 5);
      })),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(maxActiveRenewals).toBe(1);
    expect(ports.publish).not.toHaveBeenCalled();
  });

  it("does not publish after shutdown cancellation even if processor returns success", async () => {
    const controller = new AbortController();
    let started: (() => void) | undefined;
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockResolvedValueOnce(claim),
      execute: vi.fn(async (_input, signal) => new Promise((resolve) => {
        started?.();
        signal.addEventListener("abort", () => resolve(successResult()), { once: true });
      })),
    });
    const begun = new Promise<void>((resolve) => { started = resolve; });
    const run = createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);
    await begun;
    controller.abort();
    await run;

    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).not.toHaveBeenCalled();
  });

  it("fails a timed-out capture only after the processor confirms cleanup", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      processorTimeoutMs: 1,
      cleanupGraceMs: 5,
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async (_input, signal) => new Promise((resolve) => {
        signal.addEventListener("abort", () => resolve(successResult()), { once: true });
      })),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "capture_failed", "timeout_global");
    expect(ports.publish).not.toHaveBeenCalled();
  });

  it("fails the job under the lease before terminating when the processor does not confirm cleanup within its grace", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      processorTimeoutMs: 1,
      cleanupGraceMs: 5,
      claimNext: vi.fn().mockResolvedValueOnce(claim),
      execute: vi.fn(async () => new Promise(() => undefined)),
    });

    await expect(createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal))
      .rejects.toThrow("public_audit_processor_cleanup_unconfirmed");

    expect(ports.claimNext).toHaveBeenCalledOnce();
    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "capture_failed", "internal_failure");
  });

  it("marks a processor cleanup failure only after confirming the same lease", async () => {
    const controller = new AbortController();
    const order: string[] = [];
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => ({ outcome: "failed", analysisId: claim.jobId,
        failureCode: "capture_failed", stage: "cleanup" })),
      renewLease: vi.fn(async () => { order.push("renew"); return true; }),
      fail: vi.fn(async () => { order.push("fail"); return true; }),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(order, JSON.stringify(diagnostics)).toEqual(["renew", "fail"]);
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "capture_failed", "undetermined_cause");
    expect(ports.publish).not.toHaveBeenCalled();
  });

  it("closes a processor failure that declares its internal cause with that code and category, not as an invalid result", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => ({ outcome: "failed", analysisId: claim.jobId,
        failureCode: "capture_failed", stage: "capture", failureCause: "network_run_failed" })),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(diagnostics).not.toContainEqual(expect.objectContaining({ code: "public_processor_result_invalid" }));
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "capture_failed", "undetermined_cause");
    expect(ports.publish).not.toHaveBeenCalled();
  });

  it("does not fail when lease confirmation is false", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => ({ outcome: "failed", analysisId: claim.jobId,
        failureCode: "capture_failed", stage: "capture" })),
      renewLease: vi.fn(async () => false),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.fail).not.toHaveBeenCalled();
    expect(ports.publish).not.toHaveBeenCalled();
  });

  it("does not call V1 publication or finish separately if C4 publication fails", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => successResult()),
      publish: vi.fn(async () => { throw new Error("external database detail"); }),
      fail: vi.fn(async () => true),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).toHaveBeenCalledTimes(3);
    expect(ports.fail).not.toHaveBeenCalled();
  });

  it("retries only the C4 write under the same lease after a transient failure and publishes once", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => successResult()),
      publish: vi.fn()
        .mockRejectedValueOnce(new Error("connection terminated unexpectedly"))
        .mockResolvedValueOnce(ids.reportId),
      fail: vi.fn(async () => true),
      onDiagnostic: vi.fn((event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event)),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.execute).toHaveBeenCalledOnce();
    expect(ports.publish).toHaveBeenCalledTimes(2);
    expect(ports.publish).toHaveBeenNthCalledWith(2, claim.jobId, claim.leaseToken, expect.anything(), expect.anything(), []);
    expect(ports.fail).not.toHaveBeenCalled();
    expect(diagnostics.map((event) => event.code)).not.toContain("public_publish_failed");
    expect(diagnostics.map((event) => event.code)).toContain("public_report_published");
  });

  it("accepts an uncertain write as published when the retry returns the same report id (idempotent replay)", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      publish: vi.fn()
        .mockRejectedValueOnce(new Error("response lost after commit"))
        .mockResolvedValueOnce(ids.reportId),
      onDiagnostic: vi.fn((event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event)),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).toHaveBeenCalledTimes(2);
    expect(diagnostics.map((event) => event.code)).toContain("public_report_published");
    expect(diagnostics.map((event) => event.code)).not.toContain("public_publish_failed");
  });

  it("repeats the write with the same sealed visual evidence", async () => {
    const controller = new AbortController();
    const visualEvidence = [{ evidenceRef: ids.reportId, load: 1, region: "bottom", url: claim.targetUrl,
      capturedAt: at, sha256: "a".repeat(64), iv: "iv", authTag: "tag", ciphertext: "cipher" }];
    const published = successResult();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => ({ ...published, report: { ...published.report, visualEvidence: {} }, visualEvidence })),
      publish: vi.fn()
        .mockRejectedValueOnce(new Error("connection terminated unexpectedly"))
        .mockResolvedValueOnce(ids.reportId),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).toHaveBeenCalledTimes(2);
    expect(ports.publish).toHaveBeenNthCalledWith(2, claim.jobId, claim.leaseToken, expect.anything(), expect.anything(), [], visualEvidence);
  });

  it("does not retry a visual evidence rejection, which the same write would repeat", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      publish: vi.fn(async () => { throw new Error("public_audit_visual_evidence_invalid"); }),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).toHaveBeenCalledOnce();
  });

  it("does not retry a deterministic C4 rejection such as a lost lease", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      publish: vi.fn(async () => { throw new Error("public_audit_lease_lost"); }),
      fail: vi.fn(async () => true),
      onDiagnostic: vi.fn((event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event)),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).toHaveBeenCalledOnce();
    expect(ports.fail).not.toHaveBeenCalled();
    expect(diagnostics.map((event) => event.code)).toContain("public_publish_failed");
  });
});

function successResult(status: "complete" | "incomplete" = "complete") {
  const analysisId = claim.jobId;
  const captureFacts = {
    contractVersion: 2,
    analysisId,
    runId: ids.runId,
    requestId: ids.requestId,
    requestedHostname: claim.hostname,
  };
  const run = {
    policyVersion: "public-audit-run-v2",
    runId: ids.runId,
    hostname: claim.hostname,
    profileVersion: "public-audit-v1",
    status,
    startedAt: at,
    completedAt: at,
  };
  const report = {
    policyVersion: "public-audit-published-report-v2",
    reportId: ids.reportId,
    runId: ids.runId,
    hostname: claim.hostname,
    profileVersion: "public-audit-v1",
    status,
    startedAt: at,
    completedAt: at,
  };
  return { outcome: status === "complete" ? "ready_for_persistence" as const : "incomplete" as const,
    analysisId, runId: ids.runId, requestId: ids.requestId, reportId: ids.reportId, run, captureFacts, report,
    requestedUrl404Context: {
      requestId: ids.requestId,
      targetUrl: claim.targetUrl,
      openedTargetUrls: { reject: claim.targetUrl, accept_withdraw: claim.targetUrl },
    } };
}

function dependencies(controller: AbortController, overrides: Record<string, unknown> = {}) {
  const defaultClaimNext = vi.fn().mockImplementation(async () => {
    controller.abort();
    return null;
  });
  const jobStore = {
    claimNext: defaultClaimNext,
    renewLease: vi.fn(async () => true),
    updateProgress: vi.fn(async () => true),
    fail: vi.fn(async () => true),
  };
  const processor = {
    execute: vi.fn(async () => successResult()),
  };
  const publishV2UnderLease = vi.fn(async () => ids.reportId);
  const onDiagnostic = vi.fn();
  const { claimNext, renewLease, updateProgress, fail, execute, publish, ...rest } = overrides;
  assignDefined(jobStore, { claimNext, renewLease, updateProgress, fail });
  assignDefined(processor, { execute });
  const reportStore = { publishV2UnderLease };
  const dependencies = {
    jobStore,
    reportStore,
    createProcessor: () => processor,
    leaseDurationMs: 30_000,
    heartbeatIntervalMs: 10_000,
    idleDelayMs: 1,
    errorDelayMs: 1,
    publishRetryDelayMs: 1,
    onDiagnostic,
    ...rest,
  };
  if (publish) Object.assign(reportStore, { publishV2UnderLease: publish });
  return {
    dependencies,
    claimNext: jobStore.claimNext,
    renewLease: jobStore.renewLease,
    updateProgress: jobStore.updateProgress,
    fail: jobStore.fail,
    execute: processor.execute,
    publish: reportStore.publishV2UnderLease,
    onDiagnostic,
  };
}

function assignDefined(target: Record<string, unknown>, values: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) target[key] = value;
  }
}

describe("public audit worker loop V2 progress outside the closed vocabulary", () => {
  it("closes the job under the lease with a failure when the processor emits an unknown progress stage", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
    });
    const deps = {
      ...ports.dependencies,
      createProcessor: (onProgress: (progress: { stage: string; code: string }) => void) => ({
        execute: vi.fn(async () => {
          onProgress({ stage: "consent_stage", code: "decided" });
          return successResult();
        }),
      }),
    };

    await createPublicAuditWorkerLoopV2(deps).run(controller.signal);

    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed", "internal_failure");
  });
});

describe("public audit worker loop V2 afterReject diagnosis", () => {
  it("accepts the closed after-reject code as the browser diagnosis and emits it on the internal channel", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const aggregate = { ...successResult("incomplete"), browserDiagnostic: { codes: ["after_reject_click_uncertain"] } };
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => aggregate),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(diagnostics).toEqual([{
      jobId: claim.jobId, stage: "processor", code: "public_browser_observation_incomplete",
      browserCodes: ["after_reject_click_uncertain"],
    }, {
      jobId: claim.jobId, stage: "publish", code: "public_report_published", reportId: ids.reportId, consentStatus: "none",
    }]);
    expect(ports.publish).toHaveBeenCalledOnce();
    expect(ports.fail).not.toHaveBeenCalled();
  });

  it("fails closed when the after-reject diagnosis carries a code outside the closed list", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => ({ ...successResult("incomplete"), browserDiagnostic: { codes: ["after_reject_text_leaked"] } })),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed", "internal_failure");
  });
});

describe("public audit worker loop V2 consent stage diagnosis", () => {
  it.each([
    [
      "an incomplete consent stage with its closed codes and the decision",
      { codes: ["consent_storage_read_incomplete"], decision: { status: "indeterminate", motive: "storage_read_incomplete", detail: null } },
      [
        { jobId: claim.jobId, stage: "processor", code: "public_consent_stage_incomplete", browserCodes: ["consent_storage_read_incomplete"] },
        { jobId: claim.jobId, stage: "processor", code: "public_consent_stage_decided", consentStatus: "indeterminate", consentMotive: "storage_read_incomplete" },
        { jobId: claim.jobId, stage: "publish", code: "public_report_published", reportId: ids.reportId, consentStatus: "indeterminate", consentMotive: "storage_read_incomplete" },
      ],
    ],
    [
      "a not applicable decision without codes emits only the decision and the report link",
      { codes: [], decision: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null } },
      [
        { jobId: claim.jobId, stage: "processor", code: "public_consent_stage_decided", consentStatus: "not_applicable", consentMotive: "no_unexempt_cookies_two_loads" },
        { jobId: claim.jobId, stage: "publish", code: "public_report_published", reportId: ids.reportId, consentStatus: "not_applicable", consentMotive: "no_unexempt_cookies_two_loads" },
      ],
    ],
    [
      "a truncated decision keeps the closed detail on the decision event",
      { codes: ["consent_observation_truncated"], decision: { status: "indeterminate", motive: "observation_truncated", detail: "consent_observation_truncated" } },
      [
        { jobId: claim.jobId, stage: "processor", code: "public_consent_stage_incomplete", browserCodes: ["consent_observation_truncated"] },
        { jobId: claim.jobId, stage: "processor", code: "public_consent_stage_decided", consentStatus: "indeterminate", consentMotive: "observation_truncated", consentDetail: "consent_observation_truncated" },
        { jobId: claim.jobId, stage: "publish", code: "public_report_published", reportId: ids.reportId, consentStatus: "indeterminate", consentMotive: "observation_truncated" },
      ],
    ],
  ])("emits the consent diagnostics for %s", async (_label, consentDiagnosis, expected) => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const aggregate = { ...successResult("incomplete"), consentDiagnosis };
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => aggregate),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(diagnostics).toEqual(expected);
    expect(ports.publish).toHaveBeenCalledOnce();
  });

  it("fails closed when the consent diagnosis carries an open text code", async () => {
    const controller = new AbortController();
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const aggregate = { ...successResult("incomplete"), consentDiagnosis: { codes: ["Cookie _ga=valor"], decision: null } };
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => aggregate),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(diagnostics[0]).toEqual({
      jobId: claim.jobId, stage: "processor", code: "public_processor_result_invalid", resultRejection: "consentDiagnosis",
    });
    expect(diagnostics.some((event) => event.code === "public_consent_stage_incomplete")).toBe(false);
    expect(ports.publish).not.toHaveBeenCalled();
  });
});

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-stalled-job.md
describe("public audit worker loop V2 stalled job", () => {
  const oneClaim = (controller: AbortController) => vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
    controller.abort();
    return null;
  });
  const untilAborted = (signal: AbortSignal) => new Promise<void>((resolve) => {
    signal.addEventListener("abort", () => resolve(), { once: true });
  });
  type Report = (progress: { stage: string; code: string }) => void;

  it("fails a job after five minutes without any advance, before the processor deadline", async () => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
      const ports = dependencies(controller, {
        claimNext: oneClaim(controller),
        onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
        execute: vi.fn(async (_input, signal: AbortSignal) => { await untilAborted(signal); return successResult(); }),
      });
      const run = createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

      await vi.advanceTimersByTimeAsync(299_999);
      expect(ports.fail).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);

      expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "capture_failed", "timeout_global");
      expect(diagnostics).toContainEqual({ jobId: claim.jobId, stage: "processor", code: "public_processor_stalled" });
      expect(ports.publish).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200_000);
      await run;
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not fail a job when the worker is shut down in the middle of a long stage", async () => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const ports = dependencies(controller, {
        claimNext: oneClaim(controller),
        execute: vi.fn(async (_input, signal: AbortSignal) => { await untilAborted(signal); return successResult(); }),
      });
      const run = createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

      await vi.advanceTimersByTimeAsync(250_000);
      controller.abort();
      await vi.advanceTimersByTimeAsync(400_000);
      await run;

      expect(ports.fail).not.toHaveBeenCalled();
      expect(ports.publish).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["progress", "activity"] as const)(
    "does not cut a job longer than five minutes whose internal steps keep reporting %s", async (kind) => {
      vi.useFakeTimers();
      try {
        const controller = new AbortController();
        const ports = dependencies(controller, { claimNext: oneClaim(controller) });
        const deps = {
          ...ports.dependencies,
          createProcessor: (onProgress: Report, onActivity: () => void) => ({
            execute: vi.fn(async () => {
              const step = () => new Promise((resolve) => setTimeout(resolve, 200_000));
              await step();
              if (kind === "progress") onProgress({ stage: "consent", code: "started" });
              else onActivity();
              await step();
              return successResult();
            }),
          }),
        };
        const run = createPublicAuditWorkerLoopV2(deps).run(controller.signal);

        await vi.advanceTimersByTimeAsync(400_000);
        await run;

        expect(ports.fail).not.toHaveBeenCalled();
        expect(ports.publish).toHaveBeenCalledOnce();
      } finally {
        vi.useRealTimers();
      }
    });
});
