import { describe, expect, it, vi } from "vitest";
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
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed");
  });

  it("rejects a browser diagnosis on a complete result", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      execute: vi.fn(async () => ({ ...successResult("complete"), browserDiagnostic: { codes: ["proxy_missing"] } })),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.publish).not.toHaveBeenCalled();
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed");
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
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed");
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
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed");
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

    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "capture_failed");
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
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "capture_failed");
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
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "capture_failed");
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

  it("closes the job with persistence_failed under the same lease if C4 publication fails", async () => {
    const controller = new AbortController();
    const order: string[] = [];
    const diagnostics: PublicAuditWorkerLoopDiagnosticV2[] = [];
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      publish: vi.fn(async () => { order.push("publish"); throw new Error("external database detail"); }),
      renewLease: vi.fn(async () => { order.push("renew"); return true; }),
      fail: vi.fn(async () => { order.push("fail"); return true; }),
      onDiagnostic: (event: PublicAuditWorkerLoopDiagnosticV2) => diagnostics.push(event),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(order).toEqual(["publish", "renew", "fail"]);
    expect(ports.execute).toHaveBeenCalledOnce();
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "persistence_failed");
    expect(diagnostics).toContainEqual({ jobId: claim.jobId, stage: "publish", code: "public_publish_failed" });
    expect(JSON.stringify(diagnostics)).not.toContain("external database detail");
  });

  it("leaves a job whose publication was committed but whose answer was lost", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      publish: vi.fn(async () => { throw new Error("connection reset"); }),
      renewLease: vi.fn(async () => false), // the job is no longer running
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.fail).not.toHaveBeenCalled();
  });

  it("does not turn a confirmed publication with another report id into a failure", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      publish: vi.fn(async () => "123e4567-e89b-42d3-a456-426614174099"),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.fail).not.toHaveBeenCalled();
  });

  it("does not close a failed publication while shutting down", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockResolvedValueOnce(claim),
      publish: vi.fn(async () => { controller.abort(); throw new Error("interrupted"); }),
    });

    await createPublicAuditWorkerLoopV2(ports.dependencies).run(controller.signal);

    expect(ports.fail).not.toHaveBeenCalled();
  });
});

describe("public audit worker loop V2 failure code of a processor that stops", () => {
  type Stop = "rejects" | "times out" | "does not confirm cleanup";

  async function stopAfter(stop: Stop, stages: string[], accepted: (stage: string) => boolean = () => true) {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      processorTimeoutMs: stop === "rejects" ? 10_000 : 5,
      cleanupGraceMs: 5,
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
      updateProgress: vi.fn(async (_job, _token, progress: { stage: string }) => accepted(progress.stage)),
    });
    const loop = createPublicAuditWorkerLoopV2({
      ...ports.dependencies,
      createProcessor: (onProgress: (input: unknown) => void) => ({
        execute: (_claim: unknown, signal: AbortSignal) => {
          for (const stage of stages) onProgress({ stage, code: "started" });
          if (stop === "rejects") return Promise.reject(new Error("private processor detail"));
          return new Promise((resolve) => {
            if (stop === "times out") signal.addEventListener("abort", () => resolve(successResult()), { once: true });
          });
        },
      }),
    });
    const run = loop.run(controller.signal);
    if (stop === "does not confirm cleanup") await expect(run).rejects.toThrow("public_audit_processor_cleanup_unconfirmed");
    else await run;
    return ports;
  }

  it.each(["rejects", "times out", "does not confirm cleanup"] as const)(
    "uses the last accepted phase when the processor %s", async (stop) => {
      const ports = await stopAfter(stop, ["navigation", "consent"]);
      expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "consent_incomplete");
      expect(ports.publish).not.toHaveBeenCalled();
    });

  it.each([
    ["deterministic_checks", "deterministic_check_failed"],
    ["luna_analysis", "luna_unavailable"],
    ["assembly", "report_validation_failed"],
  ])("closes a processor that rejects at %s with %s", async (stage, code) => {
    const ports = await stopAfter("rejects", [stage]);
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, code);
  });

  it("does not use a phase the store did not accept", async () => {
    const ports = await stopAfter("rejects", ["navigation", "consent"], (stage) => stage !== "consent");
    expect(ports.fail).not.toHaveBeenCalled(); // the lease is gone: nothing may be closed
  });

  it("keeps the code of a failure the processor reports itself", async () => {
    const controller = new AbortController();
    const ports = dependencies(controller, {
      claimNext: vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
        controller.abort();
        return null;
      }),
    });
    await createPublicAuditWorkerLoopV2({
      ...ports.dependencies,
      createProcessor: (onProgress: (input: unknown) => void) => ({
        execute: async () => {
          onProgress({ stage: "luna_analysis", code: "failed" });
          return { outcome: "failed", analysisId: claim.jobId, failureCode: "capture_failed", stage: "capture" };
        },
      }),
    }).run(controller.signal);

    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "capture_failed");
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
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed");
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
    expect(ports.fail).toHaveBeenCalledWith(claim.jobId, claim.leaseToken, "report_validation_failed");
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

    expect(diagnostics[0]).toEqual({ jobId: claim.jobId, stage: "processor", code: "public_processor_result_invalid" });
    expect(diagnostics.some((event) => event.code === "public_consent_stage_incomplete")).toBe(false);
    expect(ports.publish).not.toHaveBeenCalled();
  });
});
