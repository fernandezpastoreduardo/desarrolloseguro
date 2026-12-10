import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConnection, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPublicAuditCaptureBridgeByteBudgetV1,
  createPublicAuditCaptureBridgeFrameDecoderV1,
  encodePublicAuditCaptureBridgeFrameV1,
  type PublicAuditCaptureBridgeFrameV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import {
  listenPublicAuditCaptureBridgeServerV1,
  type PublicAuditCaptureBridgeSessionV1,
  type PublicAuditCaptureBridgeServerV1Options,
  type PublicAuditCaptureBridgeSnapshotInputV1,
} from "./public-audit-capture-bridge-server-v1.js";
import { runPublicAuditCaptureBridgeClientV1 } from "./public-audit-capture-bridge-client-v1.js";

const analysisId = "123e4567-e89b-42d3-a456-426614174000";
const runId = "123e4567-e89b-42d3-a456-426614174001";
const requestId = "123e4567-e89b-42d3-a456-426614174002";
const selection = { intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 0 };
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

describe("public audit capture bridge server v1", () => {
  let directory: string | undefined;
  let server: Awaited<ReturnType<typeof listenPublicAuditCaptureBridgeServerV1>> | undefined;
  let sockets: Socket[] = [];

  afterEach(async () => {
    for (const socket of sockets) socket.destroy();
    sockets = [];
    await server?.close();
    server = undefined;
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it("requires valid start and public destination authorization before making a session", async () => {
    directory = await makeDirectory();
    const createSession = vi.fn(async () => session());
    const authorizeHostname = vi.fn(async () => { throw new Error("destination_denied"); });
    server = await start(directory, { createSession, authorizeHostname });
    const client = await connect(directory);
    await send(client, { protocolVersion: 1, kind: "start", analysisId, runId, requestId, hostname: "example.com" });
    await expect(readFrame(client)).rejects.toThrow();
    expect(authorizeHostname).toHaveBeenCalledWith("example.com", expect.any(AbortSignal));
    expect(createSession).not.toHaveBeenCalled();
  });

  it("validates start before resources, correlates an action, sends next snapshot, and closes cleanly", async () => {
    directory = await makeDirectory();
    const calls: string[] = [];
    const capture = vi.fn(async (): Promise<PublicAuditCaptureBridgeSnapshotInputV1> => {
      calls.push("capture");
      return calls.length === 1
        ? { phase: "before_consent", turnId: 1, viewport: { width: 1280, height: 800 }, nodes: [{ role: "button", text: selection.label, states: { disabled: false } }], png }
        : { phase: "rejected", turnId: 2, viewport: { width: 1280, height: 800 }, nodes: [], png };
    });
    const apply = vi.fn(async () => { calls.push("apply"); return { status: "applied" as const, causeCode: null }; });
    const close = vi.fn(async () => { calls.push("close"); });
    const createSession = vi.fn(async () => ({ captureSnapshot: capture, apply, close }));
    server = await start(directory, { createSession });
    const client = await connect(directory);

    await send(client, { protocolVersion: 1, kind: "start", analysisId, runId, requestId, hostname: "example.com" });
    const first = await readSnapshot(client);
    expect(first.control).toMatchObject({ kind: "snapshot", analysisId, runId, requestId, phase: "before_consent", turnId: 1 });
    expect(first.png).toEqual(png);

    await send(client, {
      protocolVersion: 1, kind: "decision", analysisId, runId, requestId, turnId: 1,
      snapshotId: first.control.snapshotId, phase: "before_consent",
      command: { protocolVersion: 1, kind: "reject", requestId, turnId: 1, snapshotId: first.control.snapshotId, phase: "before_consent", selection },
    });
    expect(await readControl(client)).toMatchObject({ kind: "action_result", status: "applied", commandKind: "reject", snapshotId: first.control.snapshotId });
    const second = await readSnapshot(client);
    expect(second.control).toMatchObject({ kind: "snapshot", phase: "rejected", turnId: 2 });
    await send(client, {
      protocolVersion: 1, kind: "close", analysisId, runId, requestId, turnId: 2,
      snapshotId: second.control.snapshotId, phase: "rejected",
    });
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(calls).toEqual(["capture", "apply", "capture", "close"]);
  });

  it("rejects malformed or out-of-order start without creating capture resources", async () => {
    directory = await makeDirectory();
    const createSession = vi.fn(async () => session());
    const diagnostics: unknown[] = [];
    server = await start(directory, { createSession, onDiagnostic: (event) => diagnostics.push(event) });
    const client = await connect(directory);
    await send(client, { protocolVersion: 1, kind: "decision", analysisId, runId, requestId, turnId: 1, snapshotId: requestId, phase: "before_consent", command: {} });
    await expect(readFrame(client)).rejects.toThrow();
    expect(createSession).not.toHaveBeenCalled();
    expect(diagnostics).toEqual([{ stage: "start_validation", causeCode: "capture_protocol_failed" }]);
  });

  it("rejects a pipelined duplicate start before destination authorization or resource creation", async () => {
    directory = await makeDirectory();
    const authorizeHostname = vi.fn(async () => undefined);
    const createSession = vi.fn(async () => session());
    server = await start(directory, { authorizeHostname, createSession });
    const client = await connect(directory);
    const startFrame = { protocolVersion: 1, kind: "start", analysisId, runId, requestId, hostname: "example.com" };
    await sendMany(client, [startFrame, startFrame]);
    await expect(readFrame(client)).rejects.toThrow();
    expect(authorizeHostname).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("rejects unclaimed jobs before authorization or session creation", async () => {
    directory = await makeDirectory();
    const authorizeHostname = vi.fn(async () => undefined);
    const createSession = vi.fn(async () => session());
    server = await start(directory, { authorizeHostname, createSession, isClaimedAnalysisId: () => false });
    const client = await connect(directory);
    await send(client, { protocolVersion: 1, kind: "start", analysisId, runId, requestId, hostname: "example.com" });
    await expect(readFrame(client)).rejects.toThrow();
    expect(authorizeHostname).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("applies the channel budget across both directions and closes the session on overflow", async () => {
    directory = await makeDirectory();
    const largePng = Buffer.concat([png, Buffer.alloc(512 * 1024 - png.length)]);
    const close = vi.fn(async () => undefined);
    let turn = 0;
    const snapshots: PublicAuditCaptureBridgeSnapshotInputV1[] = [
      { phase: "before_consent", turnId: 1, viewport: { width: 1280, height: 800 }, nodes: [], png: largePng },
      { phase: "accepted", turnId: 2, viewport: { width: 1280, height: 800 }, nodes: [], png: largePng },
      { phase: "accepted", turnId: 3, viewport: { width: 1280, height: 800 }, nodes: [], png: largePng },
      { phase: "after_withdrawal", turnId: 4, viewport: { width: 1280, height: 800 }, nodes: [], png: largePng },
    ];
    const createSession = vi.fn(async () => ({
      captureSnapshot: async (): Promise<PublicAuditCaptureBridgeSnapshotInputV1> => snapshots[turn++]!,
      apply: async () => ({ status: "applied" as const, causeCode: null }),
      close,
    }));
    server = await start(directory, { createSession });
    const client = await connect(directory);
    await send(client, { protocolVersion: 1, kind: "start", analysisId, runId, requestId, hostname: "example.com" });
    let current = await readSnapshot(client);
    for (const [command, phase, turnId, nextPhase, nextTurn] of [
      ["accept", "before_consent", 1, "accepted", 2],
      ["reload_after_accept", "accepted", 2, "accepted", 3],
      ["withdraw", "accepted", 3, "after_withdrawal", 4],
    ] as const) {
      await send(client, {
        protocolVersion: 1, kind: "decision", analysisId, runId, requestId, turnId,
        snapshotId: current.control.snapshotId, phase,
        command: {
          protocolVersion: 1, kind: command, requestId, turnId, snapshotId: current.control.snapshotId, phase,
          ...(command === "accept" ? { selection: { intent: "accept_all", role: "button", label: "Accept all", nodeIndex: 0 } } : {}),
          ...(command === "withdraw" ? { selection: { intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0 } } : {}),
        },
      });
      await expect(readControl(client)).resolves.toMatchObject({ kind: "action_result", status: "applied" });
      if (nextTurn === 4) {
        const attemptedSnapshot = await readControl(client);
        expect(attemptedSnapshot).toMatchObject({ kind: "snapshot", phase: nextPhase, turnId: nextTurn });
        await expect(readFrame(client)).rejects.toThrow();
      } else {
        current = await readSnapshot(client);
        expect(current.control).toMatchObject({ phase: nextPhase, turnId: nextTurn });
      }
    }
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  });

  it("limits concurrent sessions to the configured capacity", async () => {
    directory = await makeDirectory();
    let releaseFirst: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const createSession = vi.fn(async () => {
      await gate;
      return session();
    });
    server = await start(directory, { createSession, maxConnections: 1 });
    const first = await connect(directory);
    const second = await connect(directory);
    sockets = [first, second];
    await send(first, { protocolVersion: 1, kind: "start", analysisId, runId, requestId, hostname: "example.com" });
    await send(second, { protocolVersion: 1, kind: "start", analysisId, runId, requestId, hostname: "example.com" }).catch(() => undefined);
    await expect(readFrame(second)).rejects.toThrow();
    releaseFirst?.();
    first.destroy();
    await waitFor(() => expect(createSession).toHaveBeenCalledTimes(1));
  });

  it("round-trips through the real client and gives an orderly EOF after a not-applied action", async () => {
    directory = await makeDirectory();
    const close = vi.fn(async () => undefined);
    server = await start(directory, {
      createSession: async () => ({
        captureSnapshot: async () => ({
          phase: "before_consent", turnId: 1, viewport: { width: 800, height: 600 },
          nodes: [{ role: "button", text: selection.label, states: { disabled: false } }], png,
        }),
        apply: async () => ({ status: "not_applied", causeCode: "consent_control_not_actionable" }),
        close,
      }),
    });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));
    const result = await runPublicAuditCaptureBridgeClientV1({
      socketPath: join(directory, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId,
      hostname: "example.com",
      signal: new AbortController().signal,
      onSnapshot: async (snapshot) => ({
        protocolVersion: 1, kind: "reject", requestId: snapshot.requestId, turnId: 1,
        snapshotId: snapshot.snapshotId, phase: "before_consent", selection,
      }),
    });
    expect(result).toEqual({ status: "not_applied", causeCode: "consent_control_not_actionable" });
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  });
});

async function start(
  directory: string,
  overrides: Partial<PublicAuditCaptureBridgeServerV1Options> = {},
): Promise<Awaited<ReturnType<typeof listenPublicAuditCaptureBridgeServerV1>>> {
  const directoryStats = await stat(directory);
  return listenPublicAuditCaptureBridgeServerV1({
    socketPath: join(directory, "capture-bridge.sock"),
    socketUid: process.getuid?.() ?? 0,
    socketGid: directoryStats.gid,
    isClaimedAnalysisId: (value) => value === analysisId,
    authorizeHostname: async () => undefined,
    createSession: async () => session(),
    sessionTimeoutMs: 2_000,
    ...overrides,
  });
}

function session(): PublicAuditCaptureBridgeSessionV1 {
  let captured = false;
  return {
    captureSnapshot: async () => {
      if (captured) return { phase: "rejected", turnId: 2, viewport: { width: 1280, height: 800 }, nodes: [], png };
      captured = true;
      return { phase: "before_consent", turnId: 1, viewport: { width: 1280, height: 800 }, nodes: [], png };
    },
    apply: async () => ({ status: "applied", causeCode: null }),
    close: async () => undefined,
  };
}

async function makeDirectory(): Promise<string> { return mkdtemp(join(tmpdir(), "ds-capture-bridge-")); }

async function connect(directory: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(join(directory, "capture-bridge.sock"));
    socket.once("connect", () => resolve(socket));
    socket.once("error", reject);
  });
}

async function send(socket: Socket, value: unknown): Promise<void> {
  const budget = createPublicAuditCaptureBridgeByteBudgetV1();
  const frame = encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from(JSON.stringify(value)), budget);
  await new Promise<void>((resolve, reject) => socket.write(frame, (error) => error ? reject(error) : resolve()));
}

async function sendMany(socket: Socket, values: unknown[]): Promise<void> {
  const budget = createPublicAuditCaptureBridgeByteBudgetV1();
  const frames = values.map((value) => encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from(JSON.stringify(value)), budget));
  await new Promise<void>((resolve, reject) => socket.write(Buffer.concat(frames), (error) => error ? reject(error) : resolve()));
}

const readers = new WeakMap<Socket, ReturnType<typeof createPublicAuditCaptureBridgeFrameDecoderV1>>();
const queues = new WeakMap<Socket, PublicAuditCaptureBridgeFrameV1[]>();
async function readFrame(socket: Socket): Promise<PublicAuditCaptureBridgeFrameV1> {
  let decoder = readers.get(socket);
  if (!decoder) {
    decoder = createPublicAuditCaptureBridgeFrameDecoderV1(createPublicAuditCaptureBridgeByteBudgetV1());
    readers.set(socket, decoder);
    queues.set(socket, []);
  }
  const queue = queues.get(socket)!;
  if (queue.length) return queue.shift()!;
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      try {
        queue.push(...decoder!.feed(chunk));
        if (queue.length) {
          socket.removeListener("data", onData);
          resolve(queue.shift()!);
        }
      } catch (error) { socket.removeListener("data", onData); reject(error); }
    };
    socket.once("error", reject);
    socket.once("close", () => reject(new Error("socket_closed")));
    socket.on("data", onData);
  });
}

async function readControl(socket: Socket): Promise<Record<string, unknown>> {
  const frame = await readFrame(socket);
  if (frame.type !== "control") throw new Error("expected_control");
  return JSON.parse(frame.payload.toString("utf8")) as Record<string, unknown>;
}

async function readSnapshot(socket: Socket): Promise<{ control: Record<string, unknown>; png: Buffer }> {
  const control = await readControl(socket);
  const image = await readFrame(socket);
  if (image.type !== "png") throw new Error("expected_png");
  return { control, png: image.payload };
}

async function waitFor(assertion: () => void): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try { assertion(); return; } catch (error) { lastError = error; await new Promise((resolve) => setTimeout(resolve, 10)); }
  }
  throw lastError;
}
