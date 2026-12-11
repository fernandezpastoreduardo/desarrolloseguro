import { chmod, lstat, mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aggregatePublicAuditCaptureSessionBranchResultsV1,
  createPublicAuditCaptureSessionBranchResultV1,
} from "./public-audit-capture-session-facts-v1.js";
import { executePublicAuditCaptureOnlyWorkerClientV1 } from "./public-audit-capture-only-worker-client-v1.js";
import type { PublicAuditCaptureOnlyReadyV1 } from "./public-audit-capture-only-protocol-v1.js";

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

const servers: Server[] = [];
const directories: string[] = [];
const sockets: Socket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.destroy();
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("public audit capture-only worker client v1", () => {
  it("reassembles fragmented readiness and result frames and invokes the capture callback once", async () => {
    const endpoint = await openRawCoordinator((socket, input) => {
      expect(input.kind).toBe("public_audit_capture");
      const ready = `${JSON.stringify({
        protocolVersion: 1, kind: "ready", analysisId: ANALYSIS_ID, runId: RUN_ID,
        requestId: REQUEST_ID, requestedHostname: "example.org",
      })}\n`;
      const result = `${JSON.stringify({
        protocolVersion: 1, kind: "result", analysisId: ANALYSIS_ID, runId: RUN_ID,
        requestId: REQUEST_ID, requestedHostname: "example.org", captureResult: captureResult(),
      })}\n`;
      socket.write(ready.slice(0, 20));
      setTimeout(() => socket.write(ready.slice(20) + result.slice(0, 23)), 2).unref?.();
      setTimeout(() => socket.end(result.slice(23)), 4).unref?.();
    });
    let callbackAbortListenerAdded: ReturnType<typeof vi.spyOn> | undefined;
    let callbackAbortListenerRemoved: ReturnType<typeof vi.spyOn> | undefined;
    const onReady = vi.fn(async (receivedReady: PublicAuditCaptureOnlyReadyV1, signal: AbortSignal) => {
      expect(receivedReady.kind).toBe("ready");
      expect(signal.aborted).toBe(false);
      callbackAbortListenerAdded = vi.spyOn(signal, "addEventListener");
      callbackAbortListenerRemoved = vi.spyOn(signal, "removeEventListener");
    });

    const response = await executePublicAuditCaptureOnlyWorkerClientV1({
      ...endpoint,
      request: request(),
      signal: new AbortController().signal,
      onReady,
    });

    expect(response.captureResult).toEqual(captureResult());
    expect(onReady).toHaveBeenCalledOnce();
    expect(onReady.mock.calls[0]?.[0]).toMatchObject({ kind: "ready", requestId: REQUEST_ID });
    expect(callbackAbortListenerAdded).toHaveBeenCalledWith("abort", expect.any(Function), expect.objectContaining({ once: true }));
    expect(callbackAbortListenerRemoved).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("rejects extra frames after the single terminal result", async () => {
    const endpoint = await openRawCoordinator((socket) => {
      socket.end(`${JSON.stringify(ready())}\n${JSON.stringify(resultEnvelope())}\n${JSON.stringify(resultEnvelope())}\n`);
    });

    await expect(execute(endpoint)).rejects.toThrow("public_audit_capture_only_transport_failed");
  });

  it("rejects missing results and crossed readiness before invoking capture", async () => {
    const noResult = await openRawCoordinator((socket) => { socket.end(`${JSON.stringify(ready())}\n`); });
    const callback = vi.fn(async () => undefined);
    await expect(execute(noResult, callback)).rejects.toThrow("public_audit_capture_only_transport_failed");
    expect(callback).toHaveBeenCalledOnce();

    const crossedReady = await openRawCoordinator((socket) => { socket.end(`${JSON.stringify({ ...ready(), runId: "123e4567-e89b-42d3-a456-426614174099" })}\n`); });
    const crossedCallback = vi.fn(async () => undefined);
    await expect(execute(crossedReady, crossedCallback)).rejects.toThrow("public_audit_capture_only_ready_invalid");
    expect(crossedCallback).not.toHaveBeenCalled();
  });

  it("rejects terminal lines above 2 MiB and untrusted socket permissions", async () => {
    const oversized = await openRawCoordinator((socket) => {
      socket.write(`${JSON.stringify(ready())}\n`);
      socket.end(`${JSON.stringify({ ...resultEnvelope(), extra: "x".repeat(2 * 1024 * 1024) })}\n`);
    });
    await expect(execute(oversized)).rejects.toThrow("public_audit_capture_only_transport_failed");

    const untrusted = await openRawCoordinator((socket) => { socket.end("{}\n"); });
    await chmod(untrusted.socketPath, 0o666);
    await expect(execute(untrusted)).rejects.toThrow("public_audit_capture_only_socket_untrusted");
  });

  it("cancels the socket while the readiness callback is running", async () => {
    let sendResult!: () => void;
    const wait = new Promise<void>((resolve) => { sendResult = resolve; });
    const endpoint = await openRawCoordinator(async (socket) => {
      socket.write(`${JSON.stringify(ready())}\n`);
      await wait;
      socket.destroy();
    });
    const controller = new AbortController();

    const running = executePublicAuditCaptureOnlyWorkerClientV1({
      ...endpoint,
      request: request(),
      signal: controller.signal,
      onReady: async () => { controller.abort(); },
    });
    await expect(running).rejects.toThrow("public_audit_capture_only_cancelled");
    sendResult();
  });

  it("aborts a derived callback signal and returns within the cleanup grace when the callback hangs", async () => {
    const endpoint = await openRawCoordinator((socket) => {
      socket.write(`${JSON.stringify(ready())}\n`);
    });
    const controller = new AbortController();
    let callbackSignal: AbortSignal | undefined;
    const running = executePublicAuditCaptureOnlyWorkerClientV1({
      ...endpoint,
      request: request(),
      signal: controller.signal,
      onReady: async (_message, signal) => {
        callbackSignal = signal;
        await new Promise<void>(() => undefined);
      },
    });

    await vi.waitFor(() => expect(callbackSignal).toBeDefined());
    controller.abort();
    await expect(running).rejects.toThrow("public_audit_capture_only_cancelled");
    expect(callbackSignal?.aborted).toBe(true);
  }, 8_000);
});

function execute(
  endpoint: { socketPath: string; expectedSocketUid: number; expectedSocketGid: number },
  callback: (ready: PublicAuditCaptureOnlyReadyV1, signal: AbortSignal) => Promise<void> = async () => undefined,
) {
  return executePublicAuditCaptureOnlyWorkerClientV1({
    ...endpoint,
    request: request(),
    signal: new AbortController().signal,
    onReady: callback,
  });
}

function ready() {
  return { protocolVersion: 1, kind: "ready", analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, requestedHostname: "example.org" };
}

function resultEnvelope() {
  return { protocolVersion: 1, kind: "result", analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, requestedHostname: "example.org", captureResult: captureResult() };
}

function captureResult() {
  const identity = { analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, hostname: "example.org" };
  return aggregatePublicAuditCaptureSessionBranchResultsV1([
    createPublicAuditCaptureSessionBranchResultV1(identity, "reject", []),
    createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", []),
  ]);
}

async function openRawCoordinator(
  handle: (socket: Socket, request: Record<string, unknown>) => void | Promise<void>,
): Promise<{ socketPath: string; expectedSocketUid: number; expectedSocketGid: number }> {
  const directory = await mkdtemp(join(tmpdir(), "public-capture-only-client-"));
  directories.push(directory);
  const socketPath = join(directory, "capture-only.sock");
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    sockets.push(socket);
    let bytes = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      bytes = Buffer.concat([bytes, Buffer.from(chunk)]);
      const newline = bytes.indexOf(0x0a);
      if (newline >= 0) {
        try { void handle(socket, JSON.parse(bytes.subarray(0, newline).toString("utf8")) as Record<string, unknown>); }
        catch { socket.destroy(); }
      }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, resolve);
  });
  await chmod(socketPath, 0o660);
  const endpoint = await lstat(socketPath);
  return { socketPath, expectedSocketUid: endpoint.uid, expectedSocketGid: endpoint.gid };
}
