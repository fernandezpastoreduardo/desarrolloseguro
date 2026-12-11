import { createHash } from "node:crypto";
import { chmod, lstat, mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  PublicAuditCaptureBridgeByteBudgetV1,
  createPublicAuditCaptureBridgeByteBudgetV1,
  createPublicAuditCaptureBridgeFrameDecoderV1,
  encodePublicAuditCaptureBridgeTerminalFrameV1,
  encodePublicAuditCaptureBridgeFrameV1,
  type PublicAuditCaptureBridgeFrameV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import { runPublicAuditCaptureBridgeClientV1 } from "./public-audit-capture-bridge-client-v1.js";

const analysisId = "123e4567-e89b-42d3-a456-426614174000";
const runId = "123e4567-e89b-42d3-a456-426614174010";
const requestId = "123e4567-e89b-42d3-a456-426614174011";
const targetUrl = "https://example.com/privacy";
const snapshotId1 = "123e4567-e89b-42d3-a456-426614174001";
const snapshotId2 = "123e4567-e89b-42d3-a456-426614174002";
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);

describe("public audit capture bridge client v1", () => {
  let directory: string | undefined;
  let server: Server | undefined;
  let sockets: Socket[] = [];

  afterEach(async () => {
    sockets.forEach((socket) => socket.destroy());
    sockets = [];
    if (server?.listening) await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = undefined;
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it("sends start first, validates the PNG, and closes the exact snapshot", async () => {
    const endpoint = await startEndpoint((socket) => {
      const reader = new TestFrameReader(socket);
      void (async () => {
        const start = parseControl(await reader.read());
        expect(start).toMatchObject({ kind: "start", analysisId, runId, requestId, hostname: "example.com", targetUrl });
        await sendSnapshot(socket, start, 1, "before_consent", snapshotId1);
        expect(parseControl(await reader.read())).toMatchObject({
          kind: "close", analysisId, runId: start.runId, requestId: start.requestId, snapshotId: snapshotId1,
        });
        socket.end();
      })().catch((error: unknown) => socket.destroy(error instanceof Error ? error : undefined));
    });

    const observed: Buffer[] = [];
    const result = await runPublicAuditCaptureBridgeClientV1({
      ...endpoint,
      analysisId,
      runId,
      requestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject",
      signal: new AbortController().signal,
      onSnapshot: async (_snapshot, image) => { observed.push(image); return { kind: "close" }; },
    });

    expect(result).toEqual({ status: "closed" });
    expect(observed).toEqual([png]);
  });

  it.each([false, true])(
    "acknowledges client-side quota exhaustion and rejects extra traffic while awaiting the ACK (extra=%s)",
    async (sendExtraTraffic) => runQuotaTerminalClient(sendExtraTraffic),
  );

  it("follows only the accepted action transition after an applied rejection", async () => {
    const endpoint = await startEndpoint((socket) => {
      const reader = new TestFrameReader(socket);
      void (async () => {
        const start = parseControl(await reader.read());
        await sendSnapshot(socket, start, 1, "before_consent", snapshotId1);
        const decision = parseControl(await reader.read());
        expect(decision).toMatchObject({ kind: "decision", command: { kind: "reject" } });
        await sendControl(socket, {
          protocolVersion: 1, kind: "action_result", analysisId, runId: start.runId, requestId: start.requestId,
          turnId: 1, snapshotId: snapshotId1, phase: "before_consent", commandKind: "reject", status: "applied", causeCode: null,
        });
        await sendSnapshot(socket, start, 2, "rejected", snapshotId2);
        expect(parseControl(await reader.read())).toMatchObject({ kind: "close", snapshotId: snapshotId2, phase: "rejected" });
        socket.end();
      })().catch((error: unknown) => socket.destroy(error instanceof Error ? error : undefined));
    });

    let turns = 0;
    await expect(runPublicAuditCaptureBridgeClientV1({
      ...endpoint,
      analysisId,
      runId,
      requestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject",
      signal: new AbortController().signal,
      onSnapshot: async (snapshot) => {
        turns += 1;
        if (snapshot.turnId === 1) return {
          protocolVersion: 1, kind: "reject", requestId: snapshot.requestId, turnId: 1,
          snapshotId: snapshot.snapshotId, phase: "before_consent",
          selection: { intent: "reject_optional", role: "button", label: "Reject optional", nodeIndex: 0 },
        };
        return { kind: "close" };
      },
    })).resolves.toEqual({ status: "closed" });
    expect(turns).toBe(2);
  });

  it("rejects a frame whose image digest does not match the advertised snapshot", async () => {
    const endpoint = await startEndpoint((socket) => {
      const reader = new TestFrameReader(socket);
      void (async () => {
        const start = parseControl(await reader.read());
        const altered = {
          protocolVersion: 1, kind: "snapshot", analysisId, runId: start.runId, requestId: start.requestId,
          turnId: 1, snapshotId: snapshotId1, phase: "before_consent", viewport: { width: 800, height: 600 },
          nodes: [], screenshotBytes: png.length, screenshotSha256: "0".repeat(64),
        };
        await sendControl(socket, altered);
        await sendPng(socket, png);
      })().catch((error: unknown) => socket.destroy(error instanceof Error ? error : undefined));
    });

    await expect(runPublicAuditCaptureBridgeClientV1({
      ...endpoint,
      analysisId,
      runId,
      requestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject",
      signal: new AbortController().signal,
      onSnapshot: async () => ({ kind: "close" }),
    })).rejects.toThrow("capture_protocol_failed");
  });

  it("rejects an endpoint with an unexpected coordinator owner", async () => {
    const endpoint = await startEndpoint(() => undefined);
    await expect(runPublicAuditCaptureBridgeClientV1({
      ...endpoint,
      expectedSocketUid: endpoint.expectedSocketUid + 1,
      analysisId,
      runId,
      requestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject",
      signal: new AbortController().signal,
      onSnapshot: async () => ({ kind: "close" }),
    })).rejects.toThrow("capture_socket_untrusted");
  });

  it("times out while a snapshot handler is still running and closes the socket", async () => {
    const endpoint = await startEndpoint((socket) => {
      const reader = new TestFrameReader(socket);
      void (async () => {
        const start = parseControl(await reader.read());
        await sendSnapshot(socket, start, 1, "before_consent", snapshotId1);
      })().catch((error: unknown) => socket.destroy(error instanceof Error ? error : undefined));
    });

    await expect(runPublicAuditCaptureBridgeClientV1({
      ...endpoint,
      analysisId,
      runId,
      requestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject",
      signal: new AbortController().signal,
      timeoutMs: 20,
      onSnapshot: async () => new Promise<never>(() => undefined),
    })).rejects.toThrow("capture_timeout");
  });

  it("keeps distinct run IDs while two clients share the analysis byte budget", async () => {
    const starts: Record<string, unknown>[] = [];
    const endpoint = await startEndpoint((socket) => {
      const reader = new TestFrameReader(socket);
      void (async () => {
        const start = parseControl(await reader.read());
        starts.push(start);
        await sendSnapshot(socket, start, 1, "before_consent", snapshotId1);
        await reader.read();
        socket.end();
      })().catch((error: unknown) => socket.destroy(error instanceof Error ? error : undefined));
    });
    const byteBudget = new PublicAuditCaptureBridgeByteBudgetV1();
    let runNumber = 0;
    const run = () => {
      runNumber += 1;
      const currentRunId = runNumber === 1 ? runId : "123e4567-e89b-42d3-a456-426614174012";
      const currentRequestId = runNumber === 1 ? requestId : "123e4567-e89b-42d3-a456-426614174013";
      return runPublicAuditCaptureBridgeClientV1({
      ...endpoint,
      analysisId,
      runId: currentRunId,
      requestId: currentRequestId,
      hostname: "example.com",
      targetUrl,
      scenario: "accept_withdraw",
      signal: new AbortController().signal,
      byteBudget,
      onSnapshot: async () => ({ kind: "close" }),
      });
    };

    await expect(run()).resolves.toEqual({ status: "closed" });
    const firstSessionBytes = byteBudget.bytesUsed;
    await expect(run()).resolves.toEqual({ status: "closed" });

    expect(firstSessionBytes).toBeGreaterThan(0);
    expect(byteBudget.bytesUsed).toBeGreaterThan(firstSessionBytes);
    expect(starts).toHaveLength(2);
    expect(starts[0]?.runId).toBe(runId);
    expect(starts[0]?.requestId).toBe(requestId);
    expect(starts[1]?.runId).toBe("123e4567-e89b-42d3-a456-426614174012");
    expect(starts[1]?.requestId).toBe("123e4567-e89b-42d3-a456-426614174013");
    expect(starts.map((start) => start.scenario)).toEqual(["accept_withdraw", "accept_withdraw"]);
  });

  async function startEndpoint(onConnection: (socket: Socket) => void) {
    directory = await mkdtemp(join(tmpdir(), "ds-capture-bridge-"));
    const socketPath = join(directory, "bridge.sock");
    server = createServer((socket) => {
      sockets.push(socket);
      onConnection(socket);
    });
    await new Promise<void>((resolve, reject) => {
      server?.once("error", reject);
      server?.listen(socketPath, () => resolve());
    });
    await chmod(socketPath, 0o660);
    const socketStats = await lstat(socketPath);
    return {
      socketPath,
      expectedSocketUid: socketStats.uid,
      expectedSocketGid: socketStats.gid,
    };
  }

  async function runQuotaTerminalClient(sendExtraTraffic: boolean): Promise<void> {
    let serverTask: Promise<void> = Promise.resolve();
    const endpoint = await startEndpoint((socket) => {
      const coordinatorBudget = createPublicAuditCaptureBridgeByteBudgetV1();
      coordinatorBudget.enableTerminalReserve();
      const reader = new TestFrameReader(socket, coordinatorBudget, "worker");
      serverTask = (async () => {
        const start = parseControl(await reader.read());
        coordinatorBudget.charge(coordinatorBudget.remainingBytes - 1);
        await sendSnapshot(socket, start, 1, "before_consent", snapshotId1);
        const workerTerminal = parseControl(await reader.read());
        expect(workerTerminal).toMatchObject({
          protocolVersion: 1,
          kind: "capture_incomplete",
          analysisId,
          runId,
          requestId,
          scenario: "reject",
          causeCode: "capture_budget_exceeded",
        });

        if (sendExtraTraffic) {
          await sendControl(socket, {
            protocolVersion: 1, kind: "action_result", analysisId, runId, requestId,
            turnId: 1, snapshotId: snapshotId1, phase: "before_consent", commandKind: "reject",
            status: "applied", causeCode: null,
          });
          await new Promise<void>((resolve) => socket.once("close", () => resolve()));
          return;
        }
        const acknowledgement = Buffer.from(JSON.stringify({
          protocolVersion: 1,
          kind: "capture_incomplete",
          analysisId,
          runId,
          requestId,
          scenario: "reject",
          causeCode: "capture_budget_exceeded",
          blockedFrameBytes: workerTerminal.blockedFrameBytes,
        }), "utf8");
        const frame = encodePublicAuditCaptureBridgeTerminalFrameV1(acknowledgement, "coordinator", coordinatorBudget);
        await new Promise<void>((resolve, reject) => {
          socket.write(frame, (error?: Error | null) => error ? reject(error) : resolve());
        });
        socket.end();
      })();
      void serverTask.catch((error: unknown) => socket.destroy(error instanceof Error ? error : undefined));
    });

    const budgetWithNoCaptureCapacity = new class extends PublicAuditCaptureBridgeByteBudgetV1 {
      private primed = false;

      override charge(bytes: number): void {
        super.charge(bytes);
        if (!this.primed) {
          this.primed = true;
          super.charge(this.remainingBytes);
        }
      }
    }();
    budgetWithNoCaptureCapacity.enableTerminalReserve();

    const clientPromise = runPublicAuditCaptureBridgeClientV1({
      ...endpoint,
      analysisId,
      runId,
      requestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject",
      signal: new AbortController().signal,
      byteBudget: budgetWithNoCaptureCapacity,
      timeoutMs: 1_000,
      onSnapshot: async () => { throw new Error("must_not_reach_luna"); },
    });

    if (sendExtraTraffic) {
      await expect(clientPromise).rejects.toThrow("capture_protocol_failed");
    } else {
      await expect(clientPromise).resolves.toEqual({ status: "incomplete", causeCode: "capture_budget_exceeded" });
    }
    await serverTask;
  }
});

async function sendSnapshot(socket: Socket, start: Record<string, unknown>, turnId: number, phase: string, snapshotId: string): Promise<void> {
  await sendControl(socket, {
    protocolVersion: 1, kind: "snapshot", analysisId, runId: start.runId, requestId: start.requestId,
    turnId, snapshotId, phase, viewport: { width: 800, height: 600 }, nodes: [], screenshotBytes: png.length,
    screenshotSha256: createHash("sha256").update(png).digest("hex"),
  });
  await sendPng(socket, png);
}

async function sendControl(socket: Socket, value: unknown): Promise<void> {
  await write(socket, "control", Buffer.from(JSON.stringify(value), "utf8"));
}

async function sendPng(socket: Socket, value: Buffer): Promise<void> {
  await write(socket, "png", value);
}

async function write(socket: Socket, type: "control" | "png", value: Buffer): Promise<void> {
  const frame = encodePublicAuditCaptureBridgeFrameV1(type, value, createPublicAuditCaptureBridgeByteBudgetV1());
  await new Promise<void>((resolve, reject) => socket.write(frame, (error?: Error | null) => error ? reject(error) : resolve()));
}

function parseControl(frame: PublicAuditCaptureBridgeFrameV1): Record<string, unknown> {
  expect(frame.type).toBe("control");
  return JSON.parse(frame.payload.toString("utf8")) as Record<string, unknown>;
}

class TestFrameReader {
  private readonly queue: PublicAuditCaptureBridgeFrameV1[] = [];
  private readonly decoder: ReturnType<typeof createPublicAuditCaptureBridgeFrameDecoderV1>;
  private waiter: (() => void) | undefined;

  constructor(
    socket: Socket,
    budget = createPublicAuditCaptureBridgeByteBudgetV1(),
    terminalDirection: "worker" | "coordinator" = "coordinator",
  ) {
    this.decoder = createPublicAuditCaptureBridgeFrameDecoderV1(budget, terminalDirection);
    socket.on("data", (chunk: Buffer | string) => {
      this.queue.push(...this.decoder.feed(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk));
      this.waiter?.();
      this.waiter = undefined;
    });
  }

  async read(): Promise<PublicAuditCaptureBridgeFrameV1> {
    while (this.queue.length === 0) await new Promise<void>((resolve) => { this.waiter = resolve; });
    return this.queue.shift() as PublicAuditCaptureBridgeFrameV1;
  }
}
