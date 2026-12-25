import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConnection } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScanRunInput } from "@desarrolloseguro/persistence";
import { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";
import { ProcessorAuditorScanExecutor } from "./processor-auditor-scan-executor.js";
import { CatalogAwareScanExecutor } from "./catalog-aware-scan-executor.js";
import { ScanJobProcessor } from "./scan-job-processor.js";
import { createJsonLineScanJobTelemetry } from "./scan-job-telemetry.js";
import { listenRuntimeCoordinator } from "./runtime-coordinator-server.js";
import type { RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";
import { PublicAuditCaptureRendezvousRegistryV1 } from "./public-audit-capture-rendezvous-registry-v1.js";
import type { PublicAuditCaptureRendezvousRegistrationV1 } from "./public-audit-capture-rendezvous-registry-v1.js";
import {
  MAX_EXECUTOR_RESPONSE_BYTES,
  parseTransportV1ExecutorResponse,
} from "./transport-v1-executor-protocol.js";

const directories: string[] = [];
const closeCoordinator: Array<() => Promise<void>> = [];

afterEach(async () => {
  await Promise.all(closeCoordinator.splice(0).map((close) => close()));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("runtime coordinator server", () => {
  it("rejects unsafe error codes in executor responses", () => {
    expect(() => parseTransportV1ExecutorResponse({
      protocolVersion: 1,
      requestId: "11111111-1111-4111-8111-111111111111",
      errorCode: "permission denied: /secret",
    }, "11111111-1111-4111-8111-111111111111")).toThrow("executor_result_invalid");
  });

  it("rejects malformed probe diagnostics from the isolated executor", () => {
    expect(() => parseTransportV1ExecutorResponse({
      protocolVersion: 1,
      requestId: "11111111-1111-4111-8111-111111111111",
      errorCode: "executor_failed",
      diagnostic: {
        category: "network_observation_unavailable",
        probeFailures: [
          { operation: "dns", code: "dns_resolution_failed" },
          { operation: "dns", code: "connection_failed" },
        ],
      },
    }, "11111111-1111-4111-8111-111111111111")).toThrow("executor_response_invalid");
  });

  it("runs a validated request and returns a correlated bounded result", async () => {
    expect(() => parseTransportV1ExecutorResponse({
      protocolVersion: 1,
      requestId: "11111111-1111-4111-8111-111111111111",
      result: JSON.parse(JSON.stringify(makeResult())) as unknown,
    }, "11111111-1111-4111-8111-111111111111")).not.toThrow();
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn().mockResolvedValue(makeResult()),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);

    const result = await executor.execute(
      { hostname: " SAMPLE.EXAMPLE.NET. ", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    );

    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
    expect(runner.execute).toHaveBeenCalledOnce();
    expect(runner.execute).toHaveBeenCalledWith(
      expect.objectContaining({ hostname: "sample.example.net", profileVersion: "transport-v1" }),
      expect.any(AbortSignal),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("forwards network phases as progress lines before the final result, only for a request that asks for them", async () => {
    const requestId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const phases = [
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "completed" },
    ];
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(async (_request, _signal, _onProgress, onNetworkPhase) => {
        for (const phase of phases) onNetworkPhase?.(phase as never);
        return makeResult();
      }),
    };
    const socketPath = await startCoordinator(runner);
    const lines = await rawExchange(socketPath, {
      protocolVersion: 1,
      requestId,
      hostname: "sample.example.net",
      profileVersion: "transport-v1",
      networkProgress: true,
    });

    expect(lines.map((line) => line.progress ?? "result")).toEqual([...phases, "result"]);
    expect(lines.slice(0, -1).every((line) => line.requestId === requestId && line.protocolVersion === 1)).toBe(true);
    expect(runner.execute).toHaveBeenCalledWith(expect.objectContaining({ networkProgress: true }), expect.any(AbortSignal), expect.any(Function), expect.any(Function));
  });

  it("registers the public rendezvous before one readiness line and strips its ID from the runner", async () => {
    const order: string[] = [];
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const analysisId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const requestId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const registrations: PublicAuditCaptureRendezvousRegistrationV1[] = [];
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn((request) => {
        order.push("runner");
        expect(request).not.toHaveProperty("publicAuditAnalysisId");
        return Promise.resolve(makeResult());
      }),
    };
    const socketPath = await startCoordinator(runner, undefined, undefined, (input) => {
      order.push("registered");
      expect(input).toMatchObject({ analysisId, hostname: "sample.example.net", requestId });
      const registration = registry.register({
        analysisId: input.analysisId,
        hostname: input.hostname,
        genericRequestId: input.requestId,
        signal: input.signal,
        deadlineAt: input.deadlineAt,
      });
      if (registration) registrations.push(registration);
      return registration;
    });

    const lines = await rawExchange(socketPath, {
      protocolVersion: 1,
      requestId,
      hostname: "sample.example.net",
      profileVersion: "transport-v1",
      publicAuditAnalysisId: analysisId,
    });

    expect(lines[0]).toEqual({
      protocolVersion: 1,
      requestId,
      publicAuditCaptureReady: { analysisId },
    });
    expect(lines.filter((line) => "publicAuditCaptureReady" in line)).toHaveLength(1);
    expect(order).toEqual(["registered", "runner"]);
    expect(registrations[0]?.getContext()).toMatchObject({ genericRequestComplete: true, state: "active" });

    const bridge = registry.acceptBridge(analysisId, "sample.example.net");
    expect(bridge).not.toBeNull();
    await bridge?.complete();
    expect(await registry.markBridgeTerminal(analysisId, requestId)).toBe(true);
    expect(registry.register({
      analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      hostname: "sample.example.net",
      genericRequestId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      signal: new AbortController().signal,
      deadlineAt: Date.now() + 10_000,
    })).not.toBeNull();
  });

  it("retains a bridge-first rendezvous until the generic request succeeds", async () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const analysisId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const requestId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    let resolveRunner!: (value: ReturnType<typeof makeResult>) => void;
    const registrations: PublicAuditCaptureRendezvousRegistrationV1[] = [];
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => new Promise<ReturnType<typeof makeResult>>((resolve) => { resolveRunner = resolve; })),
    };
    const socketPath = await startCoordinator(runner, undefined, undefined, (input) => {
      const registration = registry.register({
        analysisId: input.analysisId,
        hostname: input.hostname,
        genericRequestId: input.requestId,
        signal: input.signal,
        deadlineAt: input.deadlineAt,
      });
      if (registration) registrations.push(registration);
      const bridge = registry.acceptBridge(analysisId, "sample.example.net");
      if (!bridge) return null;
      void bridge.complete().then(() => registry.markBridgeTerminal(analysisId, requestId));
      return registration;
    });
    const exchange = rawExchange(socketPath, {
      protocolVersion: 1,
      requestId,
      hostname: "sample.example.net",
      profileVersion: "transport-v1",
      publicAuditAnalysisId: analysisId,
    });
    await vi.waitFor(() => expect(registrations[0]?.getContext()).toMatchObject({ state: "bridge_complete", genericRequestComplete: false }));
    expect(registry.register({
      analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      hostname: "sample.example.net",
      genericRequestId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      signal: new AbortController().signal,
      deadlineAt: Date.now() + 10_000,
    })).toBeNull();

    resolveRunner(makeResult());
    await expect(exchange).resolves.toContainEqual(expect.objectContaining({ requestId, result: expect.any(Object) }));
    expect(registrations[0]?.getContext().genericRequestComplete).toBe(true);
    expect(registry.register({
      analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      hostname: "sample.example.net",
      genericRequestId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      signal: new AbortController().signal,
      deadlineAt: Date.now() + 10_000,
    })).not.toBeNull();
  });

  it("aborts a public rendezvous on generic runner failure and waits for bridge cleanup", async () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const analysisId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const requestId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    let cleanupStarted = false;
    let finishCleanup!: () => void;
    const registrations: PublicAuditCaptureRendezvousRegistrationV1[] = [];
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn().mockRejectedValue(new Error("runtime failed")),
    };
    const socketPath = await startCoordinator(runner, undefined, undefined, (input) => {
      const registration = registry.register({
        analysisId: input.analysisId,
        hostname: input.hostname,
        genericRequestId: input.requestId,
        signal: input.signal,
        deadlineAt: input.deadlineAt,
      });
      if (registration) registrations.push(registration);
      const bridge = registry.acceptBridge(analysisId, input.hostname);
      bridge?.setCleanup(() => new Promise<void>((resolve) => {
        cleanupStarted = true;
        finishCleanup = resolve;
      }));
      return registration;
    });
    const exchange = rawExchange(socketPath, {
      protocolVersion: 1,
      requestId,
      hostname: "sample.example.net",
      profileVersion: "transport-v1",
      publicAuditAnalysisId: analysisId,
    });

    await vi.waitFor(() => expect(cleanupStarted).toBe(true));
    expect(registrations[0]?.getContext().signal.aborted).toBe(true);
    expect(registry.register({
      analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      hostname: "sample.example.net",
      genericRequestId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      signal: new AbortController().signal,
      deadlineAt: Date.now() + 10_000,
    })).toBeNull();

    finishCleanup();
    await expect(exchange).resolves.toContainEqual(expect.objectContaining({
      requestId,
      errorCode: "executor_failed",
    }));
    expect(registry.register({
      analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      hostname: "sample.example.net",
      genericRequestId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      signal: new AbortController().signal,
      deadlineAt: Date.now() + 10_000,
    })).not.toBeNull();
  });

  it.each(["missing", "throws", "returns-null"] as const)(
    "fails a public request closed when rendezvous registration is %s",
    async (registrationState) => {
      const runner: RuntimeCoordinatorRunner = { execute: vi.fn().mockResolvedValue(makeResult()) };
      const register = registrationState === "missing"
        ? undefined
        : registrationState === "throws"
          ? vi.fn(() => { throw new Error("private registry detail"); })
          : vi.fn(() => null);
      const socketPath = await startCoordinator(runner, undefined, undefined, register);
      const requestId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
      const lines = await rawExchange(socketPath, {
        protocolVersion: 1,
        requestId,
        hostname: "sample.example.net",
        profileVersion: "transport-v1",
        publicAuditAnalysisId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      });

      expect(lines).toEqual([expect.objectContaining({
        requestId,
        errorCode: "executor_failed",
        failureDiagnostic: { stage: "executor", code: "executor_application_failed" },
      })]);
      expect(runner.execute).not.toHaveBeenCalled();
      expect(lines.some((line) => "publicAuditCaptureReady" in line)).toBe(false);
    },
  );

  it("does not register or emit readiness for a legacy request", async () => {
    const register = vi.fn((): PublicAuditCaptureRendezvousRegistrationV1 | null => null);
    const runner: RuntimeCoordinatorRunner = { execute: vi.fn().mockResolvedValue(makeResult()) };
    const socketPath = await startCoordinator(runner, undefined, undefined, register);
    const lines = await rawExchange(socketPath, {
      protocolVersion: 1,
      requestId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      hostname: "sample.example.net",
      profileVersion: "transport-v1",
    });

    expect(register).not.toHaveBeenCalled();
    expect(lines.some((line) => "publicAuditCaptureReady" in line)).toBe(false);
    expect(runner.execute).toHaveBeenCalledOnce();
  });

  it("waits for active bridge cleanup when its client cancels", async () => {
    let runnerAborted = false;
    let cleanupStarted = false;
    let finishCleanup!: () => void;
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const analysisId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const requestId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const registrations: PublicAuditCaptureRendezvousRegistrationV1[] = [];
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn((_request, signal) => new Promise<Omit<ScanRunInput,
        "jobId" | "leaseToken" | "hostname" | "profileVersion">>((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          runnerAborted = true;
          reject(new Error("request_aborted"));
        }, { once: true });
      })),
    };
    const socketPath = await startCoordinator(runner, undefined, undefined, (input) => {
      const registration = registry.register({
        analysisId: input.analysisId,
        hostname: input.hostname,
        genericRequestId: input.requestId,
        signal: input.signal,
        deadlineAt: input.deadlineAt,
      });
      if (registration) registrations.push(registration);
      const bridge = registry.acceptBridge(analysisId, input.hostname);
      bridge?.setCleanup(() => new Promise<void>((resolve) => {
        cleanupStarted = true;
        finishCleanup = resolve;
      }));
      return registration;
    });
    const socket = createConnection(socketPath);
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("error", reject);
    });
    socket.write(`${JSON.stringify({
      protocolVersion: 1,
      requestId,
      hostname: "sample.example.net",
      profileVersion: "transport-v1",
      publicAuditAnalysisId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    })}\n`);
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());
    socket.destroy();

    await vi.waitFor(() => expect(runnerAborted).toBe(true));
    await vi.waitFor(() => expect(cleanupStarted).toBe(true));
    expect(registry.register({
      analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      hostname: "sample.example.net",
      genericRequestId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      signal: new AbortController().signal,
      deadlineAt: Date.now() + 10_000,
    })).toBeNull();

    finishCleanup();
    await vi.waitFor(() => expect(registry.register({
      analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      hostname: "sample.example.net",
      genericRequestId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      signal: new AbortController().signal,
      deadlineAt: Date.now() + 10_000,
    })).not.toBeNull());
  });

  it("refuses a second coordinator without disturbing the active socket", async () => {
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn().mockResolvedValue(makeResult()),
    };
    const socketPath = await startCoordinator(runner);
    const directory = await stat(join(socketPath, ".."));

    await expect(listenRuntimeCoordinator({
      socketPath,
      socketUid: directory.uid,
      socketGid: directory.gid,
    }, runner)).rejects.toThrow("runtime_coordinator_socket_active");

    const executor = await createClient(socketPath);
    await expect(executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    )).resolves.toMatchObject({ scannerVersion: "transport-v1-network-adapter-1" });
    expect(runner.execute).toHaveBeenCalledOnce();
  });

  it("removes the socket after an orderly coordinator shutdown", async () => {
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn().mockResolvedValue(makeResult()),
    };
    const socketPath = await startCoordinator(runner);
    const close = closeCoordinator.pop();
    expect(close).toBeDefined();

    await close?.();

    await expect(stat(socketPath)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("returns a generic failure when the runtime throws synchronously", async () => {
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => {
        throw new Error("private runtime detail");
      }),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);

    await expect(
      executor.execute(
        { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({
      message: "executor_failed",
      scanFailureDiagnostic: {
        stage: "executor",
        code: "executor_application_failed",
      },
    });
    expect(runner.execute).toHaveBeenCalledOnce();
  });

  it("labels a coordinator execution timeout with a bounded diagnostic", async () => {
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn((_request, signal) => new Promise<Omit<ScanRunInput,
        "hostname" | "profileVersion" | "leaseToken" | "jobId">>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("request_aborted")), { once: true });
      })),
    };
    const socketPath = await startCoordinator(runner, 5);
    const executor = await createClient(socketPath);

    await expect(executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    )).rejects.toMatchObject({
      message: "executor_failed",
      scanFailureDiagnostic: {
        stage: "executor",
        code: "runtime_execution_timeout",
      },
    });
  });

  it("labels an oversized executor response without exposing its payload", async () => {
    const result = makeResult();
    result.checks[0]!.summary = "x".repeat(MAX_EXECUTOR_RESPONSE_BYTES);
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn().mockResolvedValue(result),
    };
    const traces: unknown[] = [];
    const socketPath = await startCoordinator(runner, undefined, (event) => traces.push(event));
    const executor = await createClient(socketPath);

    await expect(executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    )).rejects.toMatchObject({
      message: "executor_failed",
      scanFailureDiagnostic: {
        stage: "response_validation",
        code: "executor_response_too_large",
      },
    });
    expect(traces.filter((event) => (event as { phase?: string }).phase === "response_sent")).toEqual([
      expect.objectContaining({
        phase: "response_sent",
        failureDiagnostic: { stage: "response_validation", code: "executor_response_too_large" },
      }),
    ]);
  });

  it("labels a response that fails the executor result contract", async () => {
    const result = makeResult();
    result.scannerVersion = "unexpected-version";
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn().mockResolvedValue(result),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);

    await expect(executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    )).rejects.toMatchObject({
      message: "executor_failed",
      scanFailureDiagnostic: {
        stage: "response_validation",
        code: "executor_response_invalid",
      },
    });
  });

  it("returns only an allowlisted runtime stage category", async () => {
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => {
        throw new Error("broker_failed", { cause: new Error("private path /secret") });
      }),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);

    await expect(
      executor.execute(
        { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
        new AbortController().signal,
      ),
    ).rejects.toThrow("broker_failed");
    expect(runner.execute).toHaveBeenCalledOnce();
  });

  it("carries a runtime failure through the composed worker to persistence and its JSON log", async () => {
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => {
        throw new Error("private runtime detail /srv/secret");
      }),
    };
    const socketPath = await startCoordinator(runner);
    const coordinator = await createClient(socketPath);
    const processorExecutor = new ProcessorAuditorScanExecutor(
      coordinator,
      {} as never,
      "fixture-revision",
    );
    const catalog = {
      readActive: vi.fn(),
      recordDiscoveredProvider: vi.fn(),
    };
    const composedExecutor = new CatalogAwareScanExecutor(processorExecutor, catalog);
    const persisted: unknown[][] = [];
    const store = {
      recoverExpiredLeases: vi.fn().mockResolvedValue(0),
      claimNextScan: vi.fn().mockResolvedValue({
        id: "d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1",
        hostname: "sample.example.net",
        targetUrl: null,
        profileVersion: "transport-v1",
        trigger: "requested",
        attempts: 3,
        leaseToken: "fixture-lease-token",
        leaseUntil: new Date("2026-11-10T12:01:00.000Z"),
      }),
      renewScanLease: vi.fn().mockResolvedValue(true),
      failScan: vi.fn().mockImplementation(async (...args: unknown[]) => {
        persisted.push(args);
        return "failed";
      }),
      completeScan: vi.fn(),
    };
    const lines: string[] = [];
    const telemetry = createJsonLineScanJobTelemetry((line) => lines.push(line));
    const processor = new ScanJobProcessor(store, composedExecutor, () => new Date(), undefined, telemetry);

    await expect(processor.processNext()).resolves.toBe("failed");

    const diagnostic = { stage: "executor", code: "executor_application_failed" };
    expect(persisted[0]).toEqual([
      "d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1",
      "fixture-lease-token",
      "executor_failed",
      3,
      diagnostic,
    ]);
    const failureLine = lines
      .map((line) => JSON.parse(line) as { type?: string })
      .find(({ type }) => type === "scan_job_failure");
    expect(failureLine).toMatchObject({
      type: "scan_job_failure",
      outcome: "failed",
      failureCode: "executor_failed",
      failureDiagnostic: diagnostic,
    });
    expect(catalog.readActive).not.toHaveBeenCalled();
    expect(lines.join("\n")).not.toContain("private runtime detail");
    expect(lines.join("\n")).not.toContain("/srv/secret");
  });

  it("forwards safe executor diagnostics across the coordinator socket", async () => {
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => {
        const error = new Error("executor_failed");
        Object.defineProperty(error, "scanFailureDiagnostic", {
          value: {
            stage: "executor",
            code: "executor_application_failed",
            probeFailures: [{ operation: "dns", code: "dns_resolution_failed" }],
          },
        });
        throw error;
      }),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);

    await expect(executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    )).rejects.toMatchObject({
      message: "executor_failed",
      scanFailureDiagnostic: {
        stage: "executor",
        code: "executor_application_failed",
        probeFailures: [{ operation: "dns", code: "dns_resolution_failed" }],
      },
    });
  });

  it("traces validated request phases with only the protocol request id", async () => {
    const runner: RuntimeCoordinatorRunner = { execute: vi.fn().mockResolvedValue(makeResult()) };
    const traces: unknown[] = [];
    const socketPath = await startCoordinator(runner, undefined, (event) => traces.push(event));
    const executor = await createClient(socketPath);

    await executor.execute(
      { hostname: "sensitive.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    );

    expect(traces).toHaveLength(4);
    expect(traces).toEqual(expect.arrayContaining([
      expect.objectContaining({ phase: "request_accepted" }),
      expect.objectContaining({ phase: "runner_started" }),
      expect.objectContaining({ phase: "runner_completed" }),
      expect.objectContaining({ phase: "response_sent" }),
    ]));
    const requestIds = traces.map((event) => (event as { requestId: string }).requestId);
    expect(new Set(requestIds).size).toBe(1);
    expect(JSON.stringify(traces)).not.toContain("sensitive.example.net");
  });

  it("traces a runner failure with its safe category and sends the response", async () => {
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => Promise.reject(new Error("private URL https://secret.invalid/path?token=hidden"))),
    };
    const traces: unknown[] = [];
    const socketPath = await startCoordinator(runner, undefined, (event) => traces.push(event));
    const executor = await createClient(socketPath);

    await expect(executor.execute(
      { hostname: "sensitive.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    )).rejects.toMatchObject({ message: "executor_failed" });

    expect(traces).toEqual(expect.arrayContaining([
      expect.objectContaining({ phase: "runner_failed", failureDiagnostic: { stage: "executor", code: "executor_application_failed" } }),
      expect.objectContaining({ phase: "response_sent", failureDiagnostic: { stage: "executor", code: "executor_application_failed" } }),
    ]));
    expect(JSON.stringify(traces)).not.toContain("secret.invalid");
    expect(JSON.stringify(traces)).not.toContain("hidden");
  });

  it("rejects extra protocol fields before invoking the runtime", async () => {
    const runner: RuntimeCoordinatorRunner = { execute: vi.fn().mockResolvedValue(makeResult()) };
    const socketPath = await startCoordinator(runner);
    const socket = createConnection(socketPath);
    const responseEnded = new Promise<string>((resolve) => {
      const chunks: Buffer[] = [];
      socket.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      socket.once("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    socket.end(`${JSON.stringify({
      protocolVersion: 1,
      requestId: "11111111-1111-4111-8111-111111111111",
      hostname: "sample.example.net",
      targetUrl: null,
      profileVersion: "transport-v1",
      leaseToken: "must-not-be-accepted",
    })}\n`);

    const response = JSON.parse(await responseEnded) as Record<string, unknown>;
    expect(response.errorCode).toBe("request_invalid");
    socket.destroy();
    expect(runner.execute).not.toHaveBeenCalled();
  });

  it("keeps only one runtime job active", async () => {
    const pending = createDeferred<ReturnType<typeof makeResult>>();
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => pending.promise),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);
    const signal = new AbortController().signal;
    const firstExecution = executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      signal,
    );
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());

    await expect(
      executor.execute(
        { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
        signal,
      ),
    ).rejects.toThrow("coordinator_unavailable");
    expect(runner.execute).toHaveBeenCalledOnce();

    pending.resolve(makeResult());
    await expect(firstExecution).resolves.toMatchObject({
      scannerVersion: "transport-v1-network-adapter-1",
    });
  });

  it("answers a busy slot with the explicit busy line before closing, and no other bytes", async () => {
    const pending = createDeferred<ReturnType<typeof makeResult>>();
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => pending.promise),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);
    const signal = new AbortController().signal;
    const firstExecution = executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      signal,
    );
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());

    const bytes = await new Promise<string>((resolve, reject) => {
      const socket = createConnection(socketPath);
      let received = "";
      socket.on("data", (chunk) => { received += chunk.toString("utf8"); });
      socket.once("error", reject);
      socket.once("end", () => resolve(received));
    });
    expect(bytes).toBe(`${JSON.stringify({ protocolVersion: 1, slot: "busy" })}\n`);

    pending.resolve(makeResult());
    await expect(firstExecution).resolves.toMatchObject({ scannerVersion: "transport-v1-network-adapter-1" });
  });

  it("keeps the coordinator alive when a busy client resets its connection after reading the busy line (DG4 LAB-04)", async () => {
    const pending = createDeferred<ReturnType<typeof makeResult>>();
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => pending.promise),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);
    const signal = new AbortController().signal;
    const firstExecution = executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      signal,
    );
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());

    // Un error de socket sin escuchador en el coordinador tumba el proceso entero (EPIPE/ECONNRESET en la conexión rechazada).
    const uncaught: unknown[] = [];
    const onUncaught = (error: unknown) => { uncaught.push(error); };
    process.on("uncaughtException", onUncaught);
    try {
      await new Promise<void>((resolve, reject) => {
        // El cliente no lee la línea de ocupado: al cerrar con datos sin leer el núcleo envía RST, como un cliente que se rinde.
        const socket = createConnection(socketPath);
        socket.pause();
        socket.once("error", reject);
        socket.once("connect", () => setTimeout(() => {
          socket.destroy();
          resolve();
        }, 50));
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(uncaught).toEqual([]);
    } finally {
      process.off("uncaughtException", onUncaught);
    }

    pending.resolve(makeResult());
    await expect(firstExecution).resolves.toMatchObject({ scannerVersion: "transport-v1-network-adapter-1" });
  });

  it("logs slot acquisition, busy rejection and release with counts and durations only", async () => {
    const pending = createDeferred<ReturnType<typeof makeResult>>();
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(() => pending.promise),
    };
    const slotLog: Array<Record<string, unknown>> = [];
    const socketPath = await startCoordinator(runner, undefined, undefined, undefined, (event) => {
      slotLog.push(event as Record<string, unknown>);
    });
    const executor = await createClient(socketPath);
    const signal = new AbortController().signal;
    const firstExecution = executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      signal,
    );
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());
    await expect(executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      signal,
    )).rejects.toThrow("coordinator_unavailable");

    pending.resolve(makeResult());
    await expect(firstExecution).resolves.toMatchObject({ scannerVersion: "transport-v1-network-adapter-1" });
    await vi.waitFor(() => expect(slotLog.map((event) => event.event)).toEqual(["acquired", "rejected_busy", "released"]));
    expect(slotLog[0]).toEqual({ type: "runtime_coordinator_slot", event: "acquired", active: 1 });
    expect(slotLog[1]).toEqual({ type: "runtime_coordinator_slot", event: "rejected_busy", active: 1 });
    expect(slotLog[2]).toEqual({ type: "runtime_coordinator_slot", event: "released", active: 0, heldMs: expect.any(Number) });
    expect(JSON.stringify(slotLog)).not.toContain("sample.example.net");
  });

  it("aborts an active runtime request when its client disconnects", async () => {
    let wasAborted = false;
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn((
        _request: Parameters<RuntimeCoordinatorRunner["execute"]>[0],
        signal: AbortSignal,
      ) => new Promise<ReturnType<typeof makeResult>>((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          wasAborted = true;
          reject(new Error("cancelled"));
        }, { once: true });
      })),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);
    const controller = new AbortController();
    const execution = executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      controller.signal,
    );
    const rejectedExecution = expect(execution).rejects.toThrow("request_aborted");
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());
    controller.abort();

    await rejectedExecution;
    await vi.waitFor(() => expect(wasAborted).toBe(true));
  });

  it("waits for active runtime cleanup when the supervisor shuts down", async () => {
    let wasAborted = false;
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn((
        _request: Parameters<RuntimeCoordinatorRunner["execute"]>[0],
        signal: AbortSignal,
      ) => new Promise<ReturnType<typeof makeResult>>((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          wasAborted = true;
          reject(new Error("cancelled"));
        }, { once: true });
      })),
    };
    const socketPath = await startCoordinator(runner);
    const executor = await createClient(socketPath);
    const execution = executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    ).catch(() => undefined);
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());
    const close = closeCoordinator.at(-1);
    expect(close).toBeDefined();

    await close?.();
    await execution;
    expect(wasAborted).toBe(true);
  });
});

async function startCoordinator(
  runner: RuntimeCoordinatorRunner,
  executionTimeoutMs?: number,
  writeTrace: (event: unknown) => void = () => undefined,
  registerPublicAuditCaptureRendezvous?: (input: {
    analysisId: string;
    hostname: string;
    requestId: string;
    signal: AbortSignal;
    deadlineAt: number;
  }) => PublicAuditCaptureRendezvousRegistrationV1 | null,
  writeSlotLog?: (event: unknown) => void,
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "ds-runtime-supervisor-"));
  directories.push(directory);
  const directoryMetadata = await stat(directory);
  const socketPath = join(directory, "coordinator.sock");
  const coordinator = await listenRuntimeCoordinator({
    socketPath,
    socketUid: directoryMetadata.uid,
    socketGid: directoryMetadata.gid,
    ...(executionTimeoutMs === undefined ? {} : { executionTimeoutMs }),
    writeTrace: writeTrace as never,
    ...(writeSlotLog === undefined ? {} : { writeSlotLog: writeSlotLog as never }),
    ...(registerPublicAuditCaptureRendezvous === undefined
      ? {}
      : { registerPublicAuditCaptureRendezvous }),
  }, runner);
  closeCoordinator.push(coordinator.close);
  return socketPath;
}

async function rawExchange(
  socketPath: string,
  request: Record<string, unknown>,
): Promise<Array<Record<string, unknown>>> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    const chunks: Buffer[] = [];
    socket.once("connect", () => socket.write(`${JSON.stringify(request)}\n`));
    socket.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    socket.once("error", reject);
    socket.once("end", () => {
      try {
        const messages = Buffer.concat(chunks).toString("utf8").split("\n").filter(Boolean);
        resolve(messages.map((message) => JSON.parse(message) as Record<string, unknown>));
      } catch (error) {
        reject(error);
      }
    });
  });
}

async function createClient(socketPath: string): Promise<RuntimeCoordinatorExecutor> {
  const socket = await stat(socketPath);
  return new RuntimeCoordinatorExecutor({
    socketPath,
    expectedSocketUid: socket.uid,
    expectedSocketGid: socket.gid,
    // Sin reintento de ocupado: estos casos comprueban el rechazo con el slot tomado.
    busyRetryBudgetMs: 0,
  });
}

function makeResult(): Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion"> {
  const observedAt = new Date("2026-11-10T12:00:00.000Z");
  const controlIds = ["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HTTP-01", "DS-HDR-01"];
  const methods = ["DNS", "TLS", "HEAD", "GET", "GET"];
  return {
    scannerVersion: "transport-v1-network-adapter-1",
    startedAt: observedAt,
    completedAt: observedAt,
    verdict: "inconclusive",
    scope: ["/"],
    checks: methods.map((method, index) => ({
      controlId: controlIds[index],
      status: "unknown",
      required: true,
      severity: "high",
      observedAt,
      targetPath: "/",
      method,
      summary: "Fixture observation.",
      limitation: "Fixture only.",
      evidence: {},
    })),
    metrics: { requestsCount: 0, bytesCount: 0, durationMs: 0, pagesCount: 0 },
  };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}
