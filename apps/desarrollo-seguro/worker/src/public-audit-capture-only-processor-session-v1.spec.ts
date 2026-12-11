import { describe, expect, it, vi } from "vitest";
import {
  aggregatePublicAuditCaptureSessionBranchResultsV1,
  createPublicAuditCaptureSessionBranchResultV1,
} from "./public-audit-capture-session-facts-v1.js";
import { PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 } from "./public-audit-capture-bridge-frame-v1.js";
import type { PublicAuditCaptureOnlyReadyV1, PublicAuditCaptureOnlyResultV1 } from "./public-audit-capture-only-protocol-v1.js";
import {
  openPublicAuditCaptureOnlyProcessorSessionV1,
  type PublicAuditCaptureOnlyBridgeAnalysisInputV1,
  type PublicAuditCaptureOnlyBridgeAnalysisResultV1,
  type PublicAuditCaptureOnlyProcessorSessionDependenciesV1,
  type PublicAuditCaptureOnlyProcessorSessionInputV1,
} from "./public-audit-capture-only-processor-session-v1.js";

const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174030";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174031";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174032";
const NOW = Date.now();

function input(overrides: Partial<PublicAuditCaptureOnlyProcessorSessionInputV1> = {}): PublicAuditCaptureOnlyProcessorSessionInputV1 {
  return {
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    hostname: "example.org",
    targetUrl: "https://example.org/privacy",
    target: { hostname: "example.org", finalHostname: "example.org", redirectChain: [] },
    signal: new AbortController().signal,
    onProgress: vi.fn(),
    ...overrides,
  };
}

function captureResult() {
  const identity = { analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, hostname: "example.org" };
  return aggregatePublicAuditCaptureSessionBranchResultsV1([
    createPublicAuditCaptureSessionBranchResultV1(identity, "reject", []),
    createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", []),
  ]);
}

function ready(overrides: Partial<PublicAuditCaptureOnlyReadyV1> = {}): PublicAuditCaptureOnlyReadyV1 {
  return {
    protocolVersion: 1,
    kind: "ready",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    requestedHostname: "example.org",
    ...overrides,
  };
}

function result(): PublicAuditCaptureOnlyResultV1 {
  return {
    protocolVersion: 1,
    kind: "result",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    requestedHostname: "example.org",
    captureResult: captureResult(),
  };
}

function bridgeResult(
  analysisId = ANALYSIS_ID,
  bytesUsed = 0,
  rejectStatus: "complete" | "incomplete" | "failed" = "complete",
  acceptStatus: "complete" | "incomplete" | "failed" = "complete",
): PublicAuditCaptureOnlyBridgeAnalysisResultV1 {
  const status = rejectStatus === "failed" || acceptStatus === "failed" ? "failed"
    : rejectStatus === "complete" && acceptStatus === "complete" ? "complete" : "incomplete";
  return {
    analysisId,
    status,
    scenarios: {
      reject: { scenario: "reject", status: rejectStatus, causeCode: rejectStatus === "complete" ? null : "capture_observation_incomplete" },
      accept_withdraw: { scenario: "accept_withdraw", status: acceptStatus, causeCode: acceptStatus === "complete" ? null : "capture_observation_incomplete" },
    },
    bytesUsed,
  };
}

function createHarness(options: {
  runner?: (input: PublicAuditCaptureOnlyBridgeAnalysisInputV1) => Promise<PublicAuditCaptureOnlyBridgeAnalysisResultV1>;
  respond?: (request: unknown, signal: AbortSignal, onReady: (ready: PublicAuditCaptureOnlyReadyV1, signal: AbortSignal) => Promise<void>) => Promise<PublicAuditCaptureOnlyResultV1>;
  sessionInput?: PublicAuditCaptureOnlyProcessorSessionInputV1;
} = {}) {
  const bridgeInputs: PublicAuditCaptureOnlyBridgeAnalysisInputV1[] = [];
  const requestInputs: unknown[] = [];
  const inputValue = options.sessionInput ?? input();
  const dependencies: PublicAuditCaptureOnlyProcessorSessionDependenciesV1 = {
    socketPath: "/run/capture-only.sock",
    expectedSocketUid: 1000,
    expectedSocketGid: 1000,
    now: () => NOW,
    runBridgeAnalysis: async (bridgeInput) => {
      bridgeInputs.push(bridgeInput);
      return options.runner ? options.runner(bridgeInput) : bridgeResult(bridgeInput.analysisId, bridgeInput.byteBudget.bytesUsed);
    },
    executeCaptureClient: async (clientOptions) => {
      requestInputs.push(clientOptions.request);
      if (options.respond) {
        try {
          return await options.respond(clientOptions.request, clientOptions.signal, clientOptions.onReady);
        } catch {
          throw new Error("public_audit_capture_only_capture_callback_failed");
        }
      }
      try {
        await clientOptions.onReady(ready(), clientOptions.signal);
      } catch {
        throw new Error("public_audit_capture_only_capture_callback_failed");
      }
      return result();
    },
  };
  return {
    open: () => openPublicAuditCaptureOnlyProcessorSessionV1(dependencies, inputValue),
    dependencies,
    input: inputValue,
    bridgeInputs,
    requestInputs,
  };
}

describe("public audit capture-only processor session v1", () => {
  it("preserves the full request identity and target URL through ready, both consent branches, and finish", async () => {
    const harness = createHarness();
    const session = await harness.open();

    await expect(session.waitUntilReady(new AbortController().signal)).resolves.toEqual({
      analysisId: ANALYSIS_ID,
      requestId: REQUEST_ID,
    });
    await expect(session.finish(new AbortController().signal)).resolves.toEqual(captureResult());

    expect(harness.requestInputs).toEqual([{
      protocolVersion: 1,
      kind: "public_audit_capture",
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      requestedHostname: "example.org",
      targetUrl: "https://example.org/privacy",
      deadlineAt: NOW + 435_000,
    }]);
    expect(harness.bridgeInputs).toHaveLength(1);
    expect(harness.bridgeInputs[0]).toMatchObject({
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      hostname: "example.org",
      targetUrl: "https://example.org/privacy",
      timeoutMs: 435_000,
    });
    expect(harness.bridgeInputs[0]?.byteBudget.remainingBytes).toBe(16 * 1024 * 1024);
    expect(harness.input.onProgress).toHaveBeenCalledWith("consent", "started");
    expect(harness.input.onProgress).toHaveBeenCalledWith("consent", "completed");
  });

  it("does not return capture facts until bridge analysis and coordinator cleanup finish", async () => {
    let finishBridge!: () => void;
    const bridgeFinished = new Promise<void>((resolve) => { finishBridge = resolve; });
    const harness = createHarness({
      respond: async (_request, signal, onReady) => {
        await onReady(ready(), signal);
        await bridgeFinished;
        return result();
      },
      runner: async (bridgeInput) => {
        expect(bridgeInput.byteBudget).toBeDefined();
        await bridgeFinished;
        return bridgeResult(bridgeInput.analysisId, bridgeInput.byteBudget.bytesUsed);
      },
    });
    const session = await harness.open();
    await session.waitUntilReady(new AbortController().signal);
    let finished = false;
    const finish = session.finish(new AbortController().signal).then((value) => { finished = true; return value; });
    await Promise.resolve();
    expect(finished).toBe(false);
    finishBridge();
    await expect(finish).resolves.toEqual(captureResult());
    await session.close();
  });

  it("shares one bounded bridge byte budget and reports incomplete consent without claiming success", async () => {
    const onProgress = vi.fn();
    const harness = createHarness({
      sessionInput: input({ onProgress }),
      runner: async (bridgeInput) => {
        bridgeInput.byteBudget.charge(1_024);
        return bridgeResult(bridgeInput.analysisId, bridgeInput.byteBudget.bytesUsed, "complete", "incomplete");
      },
    });
    const session = await harness.open();
    await session.waitUntilReady(new AbortController().signal);
    await session.finish(new AbortController().signal);

    expect(harness.bridgeInputs[0]?.byteBudget.bytesUsed).toBe(1_024);
    expect(onProgress).toHaveBeenCalledWith("consent", "partial");
    expect(onProgress).not.toHaveBeenCalledWith("consent", "completed");
  });

  it("fails closed on bridge quota exhaustion instead of fabricating an incomplete aggregate", async () => {
    const onProgress = vi.fn();
    const harness = createHarness({
      sessionInput: input({ onProgress }),
      runner: async (bridgeInput) => {
        bridgeInput.byteBudget.charge(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1);
        bridgeInput.byteBudget.charge(1);
        return bridgeResult(bridgeInput.analysisId, bridgeInput.byteBudget.bytesUsed);
      },
    });
    const session = await harness.open();
    await session.waitUntilReady(new AbortController().signal);

    await expect(session.finish(new AbortController().signal)).rejects.toThrow(
      "public_audit_capture_only_session_bridge_failed",
    );
    expect(onProgress).toHaveBeenCalledWith("consent", "failed");
  });

  it("rejects crossed readiness and never accepts a result after that protocol failure", async () => {
    const harness = createHarness({
      respond: async (_request, signal, onReady) => {
        await onReady(ready({ requestId: "123e4567-e89b-42d3-a456-426614174039" }), signal);
        return result();
      },
    });
    const session = await harness.open();

    await expect(session.waitUntilReady(new AbortController().signal)).rejects.toThrow(
      "public_audit_capture_only_session_bridge_failed",
    );
    await expect(session.finish(new AbortController().signal)).rejects.toThrow(
      "public_audit_capture_only_session_bridge_failed",
    );
  });

  it("rejects an invalid capture result identity and redacts arbitrary errors", async () => {
    const harness = createHarness({
      respond: async (_request, _signal, onReady) => {
        await onReady(ready(), new AbortController().signal);
        return { ...result(), runId: "wrong-run" } as PublicAuditCaptureOnlyResultV1;
      },
    });
    const session = await harness.open();
    await session.waitUntilReady(new AbortController().signal);
    await expect(session.finish(new AbortController().signal)).rejects.toThrow(
      "public_audit_capture_only_session_transport_failed",
    );
  });

  it("rejects reuse, invalid URLs, and inconsistent bridge byte/status results", async () => {
    const invalidUrl = createHarness({ sessionInput: input({ targetUrl: "https://example.org/privacy?token=secret" }) });
    await expect(invalidUrl.open()).rejects.toThrow("public_audit_capture_only_request_invalid");
    expect(invalidUrl.requestInputs).toEqual([]);

    const invalidAnalysis = createHarness({
      runner: async (bridgeInput) => ({ ...bridgeResult(), analysisId: "another-analysis", bytesUsed: bridgeInput.byteBudget.bytesUsed }),
    });
    const badSession = await invalidAnalysis.open();
    await expect(badSession.waitUntilReady(new AbortController().signal)).resolves.toMatchObject({
      analysisId: ANALYSIS_ID,
      requestId: REQUEST_ID,
    });
    await expect(badSession.finish(new AbortController().signal)).rejects.toThrow(
      "public_audit_capture_only_session_bridge_failed",
    );
    await expect(badSession.waitUntilReady(new AbortController().signal)).rejects.toThrow(
      "public_audit_capture_only_session_ready_reused",
    );

    const inconsistentAnalysis = createHarness({
      runner: async (bridgeInput) => ({
        ...bridgeResult(bridgeInput.analysisId, bridgeInput.byteBudget.bytesUsed),
        status: "incomplete" as const,
      }),
    });
    const inconsistentSession = await inconsistentAnalysis.open();
    await inconsistentSession.waitUntilReady(new AbortController().signal);
    await expect(inconsistentSession.finish(new AbortController().signal)).rejects.toThrow(
      "public_audit_capture_only_session_bridge_failed",
    );

    const valid = await createHarness().open();
    await valid.waitUntilReady(new AbortController().signal);
    await valid.finish(new AbortController().signal);
    await expect(valid.finish(new AbortController().signal)).rejects.toThrow(
      "public_audit_capture_only_session_finish_reused",
    );
  });

  it("cancels the capture client and waits for session cleanup before resolving close", async () => {
    const controller = new AbortController();
    let observedAbort = false;
    const harness = createHarness({
      sessionInput: input({ signal: controller.signal }),
      respond: async (_request, signal) => new Promise<PublicAuditCaptureOnlyResultV1>((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          observedAbort = true;
          reject(new Error("untrusted cancellation detail"));
        }, { once: true });
      }),
    });
    const session = await harness.open();
    controller.abort();
    await session.close();
    expect(observedAbort).toBe(true);
    await expect(session.waitUntilReady(new AbortController().signal)).rejects.toThrow(
      "public_audit_capture_only_session_cancelled",
    );
  });

  it("fails closed when the capture client does not settle within the cleanup grace", async () => {
    vi.useFakeTimers();
    try {
      const harness = createHarness({
        respond: async () => new Promise<PublicAuditCaptureOnlyResultV1>(() => undefined),
      });
      const session = await harness.open();
      const closeOutcome = session.close().then(() => null, (error: unknown) => error);
      await vi.advanceTimersByTimeAsync(5_001);
      const error = await closeOutcome;
      expect(error).toMatchObject({ message: "public_audit_capture_only_session_cleanup_timeout" });
    } finally {
      vi.useRealTimers();
    }
  });
});
