import { mkdtemp, rm, stat } from "node:fs/promises";
import { createConnection } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aggregatePublicAuditCaptureSessionBranchResultsV1,
  createPublicAuditCaptureSessionBranchResultV1,
} from "./public-audit-capture-session-facts-v1.js";
import { executePublicAuditCaptureOnlyWorkerClientV1 } from "./public-audit-capture-only-worker-client-v1.js";
import { listenPublicAuditCaptureOnlyCoordinatorV1 } from "./public-audit-capture-only-coordinator-server-v1.js";
import type { PublicAuditCaptureOnlyRequestV1 } from "./public-audit-capture-only-protocol-v1.js";

const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174030";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174031";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174032";
const request = () => ({
  protocolVersion: 1,
  kind: "public_audit_capture",
  analysisId: ANALYSIS_ID,
  runId: RUN_ID,
  requestId: REQUEST_ID,
  requestedHostname: "example.org",
  targetUrl: "https://example.org/",
  deadlineAt: Date.now() + 10_000,
});

const openedServers: Array<{ close(): Promise<void> }> = [];
const directories: string[] = [];

afterEach(async () => {
  await Promise.all(openedServers.splice(0).map((server) => server.close()));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("public audit capture-only coordinator Unix transport v1", () => {
  it("sends ready after reserving a session, awaits bridge callback and cleanup, then returns one result", async () => {
    const directory = await makeDirectory();
    const capture = captureResult();
    let finishCapture!: (value: unknown) => void;
    let cleaned = false;
    let sessionSignal: AbortSignal | undefined;
    const diagnostics: unknown[] = [];
    const wait = new Promise<unknown>((resolve) => { finishCapture = resolve; });
    const createSession = vi.fn(async (input: PublicAuditCaptureOnlyRequestV1, signal: AbortSignal) => {
      sessionSignal = signal;
      expect(input).toMatchObject({ analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, requestedHostname: "example.org", targetUrl: "https://example.org/" });
      return {
        waitForResult: async () => wait,
        close: vi.fn(async () => { cleaned = true; }),
      };
    });
    const server = await start(directory, createSession, (event) => diagnostics.push(event));
    const endpoint = await stat(join(directory, "capture-only.sock"));

    let response: Awaited<ReturnType<typeof executePublicAuditCaptureOnlyWorkerClientV1>> | undefined;
    let responseError: unknown;
    try { response = await executePublicAuditCaptureOnlyWorkerClientV1({
      socketPath: join(directory, "capture-only.sock"),
      expectedSocketUid: endpoint.uid,
      expectedSocketGid: endpoint.gid,
      request: request(),
      signal: new AbortController().signal,
      onReady: async (ready, signal) => {
        expect(ready).toMatchObject({ kind: "ready", analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID });
        expect(signal.aborted).toBe(false);
        finishCapture(capture);
      },
    }); } catch (error) { responseError = error; }
    expect(diagnostics).toEqual([]);
    if (responseError !== undefined) throw responseError;

    expect(response?.captureResult).toEqual(capture);
    expect(cleaned).toBe(true);
    expect(createSession).toHaveBeenCalledOnce();
    expect(sessionSignal?.aborted).toBe(false);
    await server.close();
  });

  it("does not return a result when session cleanup fails", async () => {
    const directory = await makeDirectory();
    const capture = captureResult();
    const diagnostics: unknown[] = [];
    const server = await start(directory, async () => ({
      waitForResult: async () => capture,
      close: async () => { throw new Error("private cleanup details"); },
    }), (event) => diagnostics.push(event));
    const endpoint = await stat(join(directory, "capture-only.sock"));

    await expect(executePublicAuditCaptureOnlyWorkerClientV1({
      socketPath: join(directory, "capture-only.sock"),
      expectedSocketUid: endpoint.uid,
      expectedSocketGid: endpoint.gid,
      request: request(),
      signal: new AbortController().signal,
      onReady: async () => undefined,
    })).rejects.toThrow("public_audit_capture_only_transport_failed");

    expect(JSON.stringify(diagnostics)).not.toContain("private cleanup details");
    expect(diagnostics).toContainEqual({ stage: "cleanup", code: "capture_cleanup_failed" });
    await server.close();
  });

  it("bounds server shutdown when result and session cleanup both hang", async () => {
    const directory = await makeDirectory();
    const diagnostics: unknown[] = [];
    let readyResolve!: () => void;
    const ready = new Promise<void>((resolve) => { readyResolve = resolve; });
    const server = await start(directory, async () => ({
      waitForResult: () => new Promise<unknown>(() => undefined),
      close: () => new Promise<void>(() => undefined),
    }), (event) => diagnostics.push(event));
    const endpoint = await stat(join(directory, "capture-only.sock"));
    const client = executePublicAuditCaptureOnlyWorkerClientV1({
      socketPath: join(directory, "capture-only.sock"),
      expectedSocketUid: endpoint.uid,
      expectedSocketGid: endpoint.gid,
      request: request(),
      signal: new AbortController().signal,
      onReady: async () => { readyResolve(); },
    });
    const clientOutcome = client.then(() => undefined, (error: unknown) => error);

    await ready;
    const shutdown = server.close();
    const repeatedShutdown = server.close();
    await expect(Promise.all([shutdown, repeatedShutdown])).resolves.toEqual([undefined, undefined]);
    expect(await clientOutcome).toBeInstanceOf(Error);
    expect(diagnostics).toContainEqual({ stage: "cleanup", code: "capture_cleanup_failed" });
  }, 8_000);

  it("stops accepting capture-only requests after session cleanup exceeds the grace", async () => {
    const directory = await makeDirectory();
    const diagnostics: unknown[] = [];
    const createSession = vi.fn(async () => ({
      waitForResult: () => new Promise<unknown>(() => undefined),
      close: () => new Promise<void>(() => undefined),
    }));
    let readyResolve!: () => void;
    const ready = new Promise<void>((resolve) => { readyResolve = resolve; });
    const server = await start(directory, createSession, (event) => diagnostics.push(event));
    const endpoint = await stat(join(directory, "capture-only.sock"));
    const controller = new AbortController();
    const client = executePublicAuditCaptureOnlyWorkerClientV1({
      socketPath: join(directory, "capture-only.sock"),
      expectedSocketUid: endpoint.uid,
      expectedSocketGid: endpoint.gid,
      request: request(),
      signal: controller.signal,
      onReady: async () => { readyResolve(); },
    });
    const clientOutcome = client.then(() => undefined, (error: unknown) => error);

    await ready;
    controller.abort();
    expect(await clientOutcome).toBeInstanceOf(Error);
    await vi.waitFor(() => expect(diagnostics).toContainEqual({ stage: "cleanup", code: "capture_cleanup_failed" }), {
      timeout: 6_000,
      interval: 50,
    });

    await rawExchange(join(directory, "capture-only.sock"), `${JSON.stringify(request())}\n`);
    expect(createSession).toHaveBeenCalledOnce();
    await server.close();
  }, 8_000);

  it("fails closed on extra requests, malformed frames and oversized requests before session reservation", async () => {
    const directory = await makeDirectory();
    const createSession = vi.fn(async () => ({ waitForResult: async () => captureResult(), close: async () => undefined }));
    const diagnostics: unknown[] = [];
    const server = await start(directory, createSession, (event) => diagnostics.push(event));
    const path = join(directory, "capture-only.sock");

    await rawExchange(path, `${JSON.stringify(request())}\n{}\n`);
    await rawExchange(path, `${"x".repeat(4 * 1024 + 1)}\n`);
    await rawExchange(path, "{not-json}\n");

    expect(createSession).not.toHaveBeenCalled();
    expect(diagnostics).toContainEqual({ stage: "request", code: "request_invalid" });
    await server.close();
  });

  it("aborts and closes the reserved session when the worker disconnects after readiness", async () => {
    const directory = await makeDirectory();
    let observedSignal: AbortSignal | undefined;
    let closeCount = 0;
    const server = await start(directory, async (_input, signal) => {
      observedSignal = signal;
      return {
        waitForResult: () => new Promise<unknown>(() => undefined),
        close: async () => { closeCount += 1; },
      };
    });
    const path = join(directory, "capture-only.sock");
    const client = createConnection(path);
    client.write(`${JSON.stringify(request())}\n`);
    await waitForReady(client);
    client.destroy();
    await new Promise<void>((resolve) => client.once("close", () => resolve()));
    await vi.waitFor(() => expect(observedSignal?.aborted).toBe(true));
    await vi.waitFor(() => expect(closeCount).toBe(1));
    await server.close();
  });

  it("rejects a result envelope with cross-request identity and preserves only safe diagnostics", async () => {
    const directory = await makeDirectory();
    const diagnostics: unknown[] = [];
    const invalid = { ...captureResult(), requestId: "123e4567-e89b-42d3-a456-426614174099" };
    const server = await start(directory, async () => ({
      waitForResult: async () => invalid,
      close: async () => undefined,
    }), (event) => diagnostics.push(event));
    const endpoint = await stat(join(directory, "capture-only.sock"));

    await expect(executePublicAuditCaptureOnlyWorkerClientV1({
      socketPath: join(directory, "capture-only.sock"),
      expectedSocketUid: endpoint.uid,
      expectedSocketGid: endpoint.gid,
      request: request(),
      signal: new AbortController().signal,
      onReady: async () => undefined,
    })).rejects.toThrow("public_audit_capture_only_transport_failed");

    expect(diagnostics).toContainEqual({ stage: "response", code: "capture_failed" });
    await server.close();
  });
});

async function makeDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "public-capture-only-"));
  directories.push(directory);
  return directory;
}

async function start(
  directory: string,
  createSession: Parameters<typeof listenPublicAuditCaptureOnlyCoordinatorV1>[0]["createSession"],
  onDiagnostic?: Parameters<typeof listenPublicAuditCaptureOnlyCoordinatorV1>[0]["onDiagnostic"],
) {
  const server = await listenPublicAuditCaptureOnlyCoordinatorV1({
    socketPath: join(directory, "capture-only.sock"),
    socketUid: process.getuid?.() ?? 0,
    socketGid: process.getgid?.() ?? 0,
    createSession,
    onDiagnostic,
  });
  openedServers.push(server);
  return server;
}

function captureResult() {
  const identity = { analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, hostname: "example.org" };
  return aggregatePublicAuditCaptureSessionBranchResultsV1([
    createPublicAuditCaptureSessionBranchResultV1(identity, "reject", []),
    createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", []),
  ]);
}

async function rawExchange(path: string, value: string): Promise<void> {
  await new Promise<void>((resolve) => {
    const socket = createConnection(path);
    socket.once("error", () => resolve());
    socket.once("connect", () => socket.end(value));
    socket.once("close", () => resolve());
  });
}

async function waitForReady(socket: ReturnType<typeof createConnection>): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += Buffer.from(chunk).toString("utf8");
      if (buffer.includes("\n")) resolve();
    });
    socket.once("error", reject);
    setTimeout(() => reject(new Error("ready_timeout")), 1_000).unref?.();
  });
}
