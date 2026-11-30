import { chmod, mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProcessorAuditorTransport } from "./processor-auditor-transport.js";

describe("ProcessorAuditorTransport", () => {
  let directory: string | undefined;
  let server: Server | undefined;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (server?.listening) await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = undefined;
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it("reads a fragmented response, correlates its request, and waits for EOF", async () => {
    let requestReceived: Record<string, unknown> | undefined;
    const socketPath = await listen((socket, request) => {
      requestReceived = request;
      const response = `${JSON.stringify({ protocolVersion: 1, requestId: request.requestId, result: "ok" })}\n`;
      socket.write(response.slice(0, 5));
      setTimeout(() => socket.end(response.slice(5)), 5);
    });
    const result = await transport(socketPath).request("read_processor_transparency", 1_000);

    expect(requestReceived).toMatchObject({
      protocolVersion: 1,
      operation: "read_processor_transparency",
    });
    expect(requestReceived?.requestId).toEqual(expect.stringMatching(/^[0-9a-f-]{36}$/iu));
    expect(result).toEqual({ protocolVersion: 1, requestId: requestReceived?.requestId, result: "ok" });
  });

  it("preserves a typed successful transport outcome for operational diagnostics", async () => {
    const socketPath = await listen((socket, request) => {
      socket.end(`${JSON.stringify({ protocolVersion: 2, requestId: request.requestId, outcome: "failed" })}\n`);
    });
    const result = await transport(socketPath).requestWithDiagnostics(
      "read_internal_audit_public_summary",
      120_000,
    );

    expect(result).toMatchObject({ kind: "response", requestId: expect.stringMatching(/^[0-9a-f-]{36}$/iu) });
  });

  it("categorizes an unavailable socket without exposing the system error", async () => {
    const client = transport(join(tmpdir(), `missing-${Date.now()}.sock`));
    await expect(client.requestWithDiagnostics("read_internal_audit_public_summary", 120_000))
      .resolves.toMatchObject({ kind: "failure", code: "socket_unavailable" });
  });

  it("rejects a response with another request id", async () => {
    const socketPath = await listen((socket) => {
      socket.end(`${JSON.stringify({ protocolVersion: 1, requestId: "00000000-0000-0000-0000-000000000000" })}\n`);
    });
    await expect(transport(socketPath).request("read_processor_transparency", 1_000)).resolves.toBeNull();
  });

  it("rejects malformed JSON and malformed line framing", async () => {
    for (const response of ["{bad json}\n", "{}", "{}\n{}\n"]) {
      const socketPath = await listen((socket) => socket.end(response));
      await expect(transport(socketPath).request("read_processor_transparency", 1_000)).resolves.toBeNull();
      await closeServer();
    }
  });

  it("rejects a response that exceeds the byte limit", async () => {
    const socketPath = await listen((socket, request) => {
      socket.end(`${JSON.stringify({ requestId: request.requestId, value: "x".repeat(70 * 1_024) })}\n`);
    });
    await expect(transport(socketPath).request("read_processor_transparency", 1_000)).resolves.toBeNull();
  });

  it("rejects untrusted socket permissions and missing sockets", async () => {
    const socketPath = await listen((socket) => socket.end(), 0o666);
    await expect(transport(socketPath).request("read_processor_transparency", 1_000)).resolves.toBeNull();
    await chmod(socketPath, 0o600);
    await unlink(socketPath);
    await expect(transport(socketPath).request("read_processor_transparency", 1_000)).resolves.toBeNull();
  });

  it("rejects an untrusted socket directory", async () => {
    const socketPath = await listen((socket) => socket.end());
    await chmod(directory as string, 0o702);

    await expect(transport(socketPath).request("read_processor_transparency", 1_000)).resolves.toBeNull();
  });

  it("returns null when the peer closes after the socket preflight", async () => {
    const socketPath = await listen((socket) => socket.destroy());
    await expect(transport(socketPath).request("read_processor_transparency", 1_000)).resolves.toBeNull();
  });

  it("returns null when the timeout expires before the peer closes", async () => {
    const socketPath = await listen((socket, request) => {
      socket.write(`${JSON.stringify({ requestId: request.requestId })}\n`);
    });
    await expect(transport(socketPath).request("read_processor_transparency", 10)).resolves.toBeNull();
  });

  it("preserves timeout and cancellation as transport categories", async () => {
    const socketPath = await listen((socket, request) => {
      socket.write(`${JSON.stringify({ protocolVersion: 1, requestId: request.requestId })}\n`);
    });
    await expect(transport(socketPath).requestWithDiagnostics("read_processor_transparency", 20))
      .resolves.toMatchObject({ kind: "failure", code: "timeout" });
    await closeServer();

    let requestWasReceived: (() => void) | undefined;
    const received = new Promise<void>((resolve) => { requestWasReceived = resolve; });
    const cancellationSocket = await listen(() => requestWasReceived?.());
    const controller = new AbortController();
    const pending = transport(cancellationSocket).requestWithDiagnostics(
      "read_processor_transparency",
      1_000,
      controller.signal,
    );
    await received;
    controller.abort();
    await expect(pending).resolves.toMatchObject({ kind: "failure", code: "cancelled" });
  });

  it("categorizes malformed and mismatched responses as response_invalid", async () => {
    for (const responder of [
      (socket: Socket) => socket.end("{bad json}\n"),
      (socket: Socket) => socket.end(`${JSON.stringify({ protocolVersion: 1, requestId: "00000000-0000-0000-0000-000000000000" })}\n`),
    ]) {
      const socketPath = await listen((socket) => responder(socket));
      await expect(transport(socketPath).requestWithDiagnostics("read_processor_transparency", 1_000))
        .resolves.toMatchObject({ kind: "failure", code: "response_invalid" });
      await closeServer();
    }
  });

  it("cancels an in-flight request when its signal aborts", async () => {
    let requestWasReceived: (() => void) | undefined;
    let peerClosed: (() => void) | undefined;
    const received = new Promise<void>((resolve) => { requestWasReceived = resolve; });
    const closed = new Promise<void>((resolve) => { peerClosed = resolve; });
    const removeListener = vi.spyOn(AbortSignal.prototype, "removeEventListener");
    const clearTimer = vi.spyOn(globalThis, "clearTimeout");
    const socketPath = await listen((socket) => {
      socket.once("close", () => peerClosed?.());
      requestWasReceived?.();
    });
    const controller = new AbortController();
    const pending = transport(socketPath).request("read_processor_transparency", 1_000, controller.signal);
    await received;
    controller.abort();

    await expect(pending).resolves.toBeNull();
    await closed;
    expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(clearTimer).toHaveBeenCalled();
  });

  it("keeps timeouts constrained to the client contract", async () => {
    const socketPath = join(tmpdir(), "not-used.sock");
    const client = transport(socketPath);
    await expect(client.request("read_processor_transparency", 30_001)).resolves.toBeNull();
    await expect(client.request("read_internal_audit_public_summary", 30_000)).resolves.toBeNull();
  });

  async function listen(handler: (socket: Socket, request: Record<string, unknown>) => void, mode = 0o600): Promise<string> {
    directory = await mkdtemp(join(tmpdir(), "ds-auditor-transport-"));
    const socketPath = join(directory, "auditor.sock");
    server = createServer((socket) => {
      let body = "";
      socket.on("data", (chunk) => {
        body += chunk.toString("utf8");
        if (!body.endsWith("\n")) return;
        socket.removeAllListeners("data");
        handler(socket, JSON.parse(body) as Record<string, unknown>);
      });
    });
    await new Promise<void>((resolve, reject) => {
      server?.once("error", reject);
      server?.listen(socketPath, () => resolve());
    });
    await chmod(socketPath, mode);
    return socketPath;
  }

  async function closeServer(): Promise<void> {
    if (!server?.listening) return;
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = undefined;
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  }

  function transport(socketPath: string): ProcessorAuditorTransport {
    return new ProcessorAuditorTransport({
      socketPath,
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: process.getgid?.() ?? 0,
    });
  }
});
