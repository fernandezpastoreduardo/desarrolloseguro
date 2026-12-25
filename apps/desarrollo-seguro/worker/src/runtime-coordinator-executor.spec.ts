import { chmod, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";
import { readScanFailureDiagnostic } from "./runtime-diagnostics.js";

const directories: string[] = [];
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("RuntimeCoordinatorExecutor", () => {
  it("streams correlated per-aspect progress before the final report", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ds-runtime-progress-"));
    directories.push(directory);
    const socketPath = join(directory, "coordinator.sock");
    const progressEvent = { aspect: "privacy", state: "running" };
    const server = createServer((socket) => {
      let requestBuffer = "";
      socket.on("data", (chunk) => {
        requestBuffer += chunk.toString("utf8");
        const newline = requestBuffer.indexOf("\n");
        if (newline < 0) return;
        const request = JSON.parse(requestBuffer.slice(0, newline)) as { requestId: string };
        socket.write(`${JSON.stringify({ protocolVersion: 1, requestId: request.requestId, progressEvent })}\n`);
        socket.end(`${JSON.stringify({ protocolVersion: 1, requestId: request.requestId, result: makeResult() })}\n`);
      });
    });
    servers.push(server);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, resolve);
    });
    await chmod(socketPath, 0o660);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: process.getuid?.() ?? 0, expectedSocketGid: process.getgid?.() ?? 0 });
    const received: unknown[] = [];

    await executor.execute({ hostname: "sample.example.net", profileVersion: "transport-v1", targetUrl: null }, new AbortController().signal, async (event) => { received.push(event); });

    expect(received).toEqual([progressEvent]);
  });

  it("sends the public analysis id and delivers one correlated readiness event before the result", async () => {
    const analysisId = "123e4567-e89b-42d3-a456-426614174000";
    const socketPath = await startCoordinator((request) => {
      expect(request.publicAuditAnalysisId).toBe(analysisId);
      return ({
      protocolVersion: 1,
      requestId: request.requestId,
      result: makeResult(),
      });
    }, undefined, (request) => [{
      protocolVersion: 1,
      requestId: request.requestId,
      publicAuditCaptureReady: { analysisId },
    }]);
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });
    const received: unknown[] = [];

    const result = await executor.executeWithPublicAuditCaptureReady(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      analysisId,
      new AbortController().signal,
      async (event) => { received.push(event); },
    );

    expect(received).toEqual([{ analysisId, requestId: expect.any(String) }]);
    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
  });

  it("fails closed if a public request returns a result before its readiness event", async () => {
    const socketPath = await startCoordinator((request) => ({ protocolVersion: 1, requestId: request.requestId, result: makeResult() }));
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });

    await expect(executor.executeWithPublicAuditCaptureReady(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      "123e4567-e89b-42d3-a456-426614174000",
      new AbortController().signal,
      async () => undefined,
    )).rejects.toThrow("transport_failed");
  });

  it("rejects a readiness event on a historical request", async () => {
    const socketPath = await startCoordinator(
      (request) => ({ protocolVersion: 1, requestId: request.requestId, result: makeResult() }),
      undefined,
      (request) => [{
        protocolVersion: 1,
        requestId: request.requestId,
        publicAuditCaptureReady: { analysisId: "123e4567-e89b-42d3-a456-426614174000" },
      }],
    );
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });

    await expect(executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    )).rejects.toThrow("executor_response_invalid");
  });

  it.each([
    ["duplicate", (request: Record<string, unknown>, id: string) => [
      { protocolVersion: 1, requestId: request.requestId, publicAuditCaptureReady: { analysisId: id } },
      { protocolVersion: 1, requestId: request.requestId, publicAuditCaptureReady: { analysisId: id } },
    ]],
    ["request mismatch", (request: Record<string, unknown>, id: string) => [
      { protocolVersion: 1, requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", publicAuditCaptureReady: { analysisId: id } },
    ]],
    ["analysis mismatch", (request: Record<string, unknown>) => [
      { protocolVersion: 1, requestId: request.requestId, publicAuditCaptureReady: { analysisId: "123e4567-e89b-42d3-a456-426614174001" } },
    ]],
  ])("rejects %s readiness events", async (_label, messages) => {
    const analysisId = "123e4567-e89b-42d3-a456-426614174000";
    const socketPath = await startCoordinator((request) => ({ protocolVersion: 1, requestId: request.requestId, result: makeResult() }), undefined, (request) => messages(request, analysisId));
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });

    await expect(executor.executeWithPublicAuditCaptureReady(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      analysisId,
      new AbortController().signal,
      async () => undefined,
    )).rejects.toThrow("executor_response_invalid");
  });

  it("aborts a public request while waiting for readiness", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ds-runtime-capture-abort-"));
    directories.push(directory);
    const socketPath = join(directory, "coordinator.sock");
    let requestReceived!: () => void;
    const requestReceivedPromise = new Promise<void>((resolve) => { requestReceived = resolve; });
    const server = createServer((socket) => socket.on("data", () => requestReceived()));
    servers.push(server);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, resolve);
    });
    await chmod(socketPath, 0o660);
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });
    const controller = new AbortController();
    const pending = executor.executeWithPublicAuditCaptureReady(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      "123e4567-e89b-42d3-a456-426614174000",
      controller.signal,
      async () => undefined,
    );
    await requestReceivedPromise;
    controller.abort();

    await expect(pending).rejects.toThrow("request_aborted");
  });

  it("enforces the response byte limit while awaiting public readiness", async () => {
    const socketPath = await startCoordinator(
      (request) => ({ protocolVersion: 1, requestId: request.requestId, result: makeResult() }),
      undefined,
      () => [{ padding: "x".repeat(256 * 1024) }],
    );
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });
    await expect(executor.executeWithPublicAuditCaptureReady(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      "123e4567-e89b-42d3-a456-426614174000",
      new AbortController().signal,
      async () => undefined,
    )).rejects.toThrow("transport_failed");
  });

  it("sends only the normalized hostname and profile through the trusted socket", async () => {
    const socketPath = await startCoordinator((request) => {
      expect(Object.keys(request).sort()).toEqual([
        "hostname",
        "profileVersion",
        "protocolVersion",
        "requestId",
      ]);
      expect(request.hostname).toBe("sample.example.net");
      expect(request.profileVersion).toBe("transport-v1");
      return {
        protocolVersion: 1,
        requestId: request.requestId,
        result: makeResult(),
      };
    });
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({
      socketPath,
      expectedSocketUid: socket.uid,
      expectedSocketGid: socket.gid,
    });

    const result = await executor.execute(
      {
        hostname: " SAMPLE.EXAMPLE.NET. ",
        targetUrl: null, profileVersion: "transport-v1",
      },
      new AbortController().signal,
    );

    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
    expect(result.checks).toHaveLength(5);
  });

  it("rejects a socket with the wrong owner or world permissions", async () => {
    const socketPath = await startCoordinator((request) => ({
      protocolVersion: 1,
      requestId: request.requestId,
      result: makeResult(),
    }));
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({
      socketPath,
      expectedSocketUid: socket.uid + 1,
      expectedSocketGid: socket.gid,
    });

    const error = await executor.execute(
        { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
        new AbortController().signal,
      ).catch((failure: unknown) => failure);

    expect(error).toMatchObject({ message: "coordinator_socket_untrusted" });
    expect(readScanFailureDiagnostic(error)).toEqual({ stage: "executor", code: "runtime_coordinator_socket_untrusted" });
  });

  it("rejects a coordinator socket inside a group-writable directory", async () => {
    const socketPath = await startCoordinator((request) => ({
      protocolVersion: 1,
      requestId: request.requestId,
      result: makeResult(),
    }));
    const socket = await stat(socketPath);
    await chmod(dirname(socketPath), 0o770);
    const executor = new RuntimeCoordinatorExecutor({
      socketPath,
      expectedSocketUid: socket.uid,
      expectedSocketGid: socket.gid,
    });

    await expect(
      executor.execute(
        { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
        new AbortController().signal,
      ),
    ).rejects.toThrow("coordinator_socket_untrusted");
  });

  it("fails closed when the coordinator returns an invalid response", async () => {
    const socketPath = await startCoordinator(() => ({
      protocolVersion: 1,
      requestId: "different-request",
      result: {},
    }));
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({
      socketPath,
      expectedSocketUid: socket.uid,
      expectedSocketGid: socket.gid,
    });

    const error = await executor.execute(
        { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
        new AbortController().signal,
      ).catch((failure: unknown) => failure);

    expect(error).toMatchObject({ message: "transport_failed" });
    expect(readScanFailureDiagnostic(error)).toEqual({ stage: "response_validation", code: "executor_response_invalid" });
  });

  it("keeps progress persistence failures separate from invalid protocol data", async () => {
    const socketPath = await startCoordinator((request) => ({
      protocolVersion: 1,
      requestId: request.requestId,
      result: makeResult(),
    }), { aspect: "privacy", state: "running" });
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({
      socketPath,
      expectedSocketUid: socket.uid,
      expectedSocketGid: socket.gid,
    });

    const error = await executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
      async () => { throw new Error("persistence rejected private row"); },
    ).catch((failure: unknown) => failure);

    expect(readScanFailureDiagnostic(error)).toEqual({ stage: "scan_runtime_executor", code: "executor_application_failed" });
  });

  it("preserves a progress persistence failure when the final progress frame has no newline", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ds-runtime-progress-eof-"));
    directories.push(directory);
    const socketPath = join(directory, "coordinator.sock");
    const progressEvent = { aspect: "privacy", state: "running" };
    const server = createServer((socket) => {
      let requestBuffer = "";
      socket.on("data", (chunk) => {
        requestBuffer += chunk.toString("utf8");
        const newline = requestBuffer.indexOf("\n");
        if (newline < 0) return;
        const request = JSON.parse(requestBuffer.slice(0, newline)) as { requestId: string };
        socket.end(JSON.stringify({ protocolVersion: 1, requestId: request.requestId, progressEvent }));
      });
    });
    servers.push(server);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, resolve);
    });
    await chmod(socketPath, 0o660);
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({
      socketPath,
      expectedSocketUid: socket.uid,
      expectedSocketGid: socket.gid,
    });

    const error = await executor.execute(
      { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
      async () => { throw new Error("persistence rejected private row"); },
    ).catch((failure: unknown) => failure);

    expect(readScanFailureDiagnostic(error)).toEqual({ stage: "scan_runtime_executor", code: "executor_application_failed" });
  });

  it("rejects malformed job data before contacting the coordinator", async () => {
    const socketPath = await startCoordinator(vi.fn());
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({
      socketPath,
      expectedSocketUid: socket.uid,
      expectedSocketGid: socket.gid,
    });

    await expect(
      executor.execute(
        { hostname: "127.0.0.1", targetUrl: null, profileVersion: "transport-v1" },
        new AbortController().signal,
      ),
    ).rejects.toThrow("executor_request_invalid");
  });
});

async function startCoordinator(
  respond: (request: Record<string, unknown>) => unknown,
  progressEvent?: unknown,
  messages?: (request: Record<string, unknown>) => unknown[],
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "ds-runtime-coordinator-"));
  directories.push(directory);
  const socketPath = join(directory, "coordinator.sock");
  const server = createServer((socket) => {
    const chunks: Buffer[] = [];
    let responded = false;
    socket.on("data", (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const requestBytes = Buffer.concat(chunks);
      const newline = requestBytes.indexOf(0x0a);
      if (responded || newline < 0) return;
      responded = true;
      const request = JSON.parse(requestBytes.subarray(0, newline).toString("utf8")) as Record<string, unknown>;
      for (const message of messages?.(request) ?? []) socket.write(`${JSON.stringify(message)}\n`);
      if (progressEvent !== undefined) {
        socket.write(`${JSON.stringify({ protocolVersion: 1, requestId: request.requestId, progressEvent })}\n`);
      }
      socket.end(JSON.stringify(respond(request)));
    });
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, resolve);
  });
  await chmod(socketPath, 0o660);
  return socketPath;
}

function makeResult() {
  const observedAt = "2026-11-10T12:00:00.000Z";
  return {
    scannerVersion: "transport-v1-network-adapter-1",
    startedAt: observedAt,
    completedAt: observedAt,
    verdict: "inconclusive",
    scope: ["/"],
    checks: ["DNS", "TLS", "HEAD", "GET", "GET"].map((method, index) => ({
      controlId: ["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HTTP-01", "DS-HDR-01"][index],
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

describe("RuntimeCoordinatorExecutor network progress (E-2b)", () => {
  const JOB = { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" as const };
  const PHASES = [
    { stage: "target_resolution", code: "completed" },
    { stage: "navigation", code: "started" },
    { stage: "navigation", code: "completed" },
  ];

  it("asks for network progress, delivers each phase before the final result, and keeps the final result intact", async () => {
    const socketPath = await startCoordinator(
      (request) => {
        expect(request.networkProgress).toBe(true);
        expect(request.skipPrivacyObservation).toBe(true);
        return { protocolVersion: 1, requestId: request.requestId, result: makeResult() };
      },
      undefined,
      (request) => PHASES.map((phase) => ({ protocolVersion: 1, requestId: request.requestId, progress: phase })),
    );
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });
    const received: unknown[] = [];

    const result = await executor.executeWithNetworkProgress(JOB, new AbortController().signal, (event) => { received.push(event); });

    expect(received).toEqual(PHASES);
    expect(result.scannerVersion).toBe("transport-v1-network-adapter-1");
  });

  it("rejects a network progress line that belongs to another request", async () => {
    const socketPath = await startCoordinator(
      (request) => ({ protocolVersion: 1, requestId: request.requestId, result: makeResult() }),
      undefined,
      () => [{ protocolVersion: 1, requestId: "9b2e7c41-0000-4000-8000-000000000000", progress: PHASES[0] }],
    );
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });

    await expect(executor.executeWithNetworkProgress(JOB, new AbortController().signal, () => undefined))
      .rejects.toThrow("executor_response_invalid");
  });

  it("rejects network progress when the caller did not ask for it", async () => {
    const socketPath = await startCoordinator(
      (request) => ({ protocolVersion: 1, requestId: request.requestId, result: makeResult() }),
      undefined,
      (request) => [{ protocolVersion: 1, requestId: request.requestId, progress: PHASES[0] }],
    );
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });

    await expect(executor.execute(JOB, new AbortController().signal)).rejects.toThrow("executor_response_invalid");
  });

  it("passes a sequence error from the caller through unchanged", async () => {
    const socketPath = await startCoordinator(
      (request) => ({ protocolVersion: 1, requestId: request.requestId, result: makeResult() }),
      undefined,
      (request) => [{ protocolVersion: 1, requestId: request.requestId, progress: PHASES[2] }],
    );
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });

    await expect(executor.executeWithNetworkProgress(JOB, new AbortController().signal, () => {
      throw new Error("public_audit_v2_progress_sequence_invalid");
    })).rejects.toThrow("public_audit_v2_progress_sequence_invalid");
  });

  it("does not ask the coordinator for network progress on the V1 path", async () => {
    const socketPath = await startCoordinator((request) => {
      expect(request).not.toHaveProperty("networkProgress");
      expect(request).not.toHaveProperty("skipPrivacyObservation");
      return { protocolVersion: 1, requestId: request.requestId, result: makeResult() };
    });
    const socket = await stat(socketPath);
    const executor = new RuntimeCoordinatorExecutor({ socketPath, expectedSocketUid: socket.uid, expectedSocketGid: socket.gid });

    await expect(executor.execute(JOB, new AbortController().signal)).resolves.toBeDefined();
  });
});
