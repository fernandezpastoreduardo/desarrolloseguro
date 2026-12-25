import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";

const servers: Server[] = [];
const sockets: Socket[] = [];
const directories: string[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.destroy();
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

/**
 * Coordinador falso: `answer(n)` decide la respuesta de la conexión n (1-based). Devuelve la ruta y el contador.
 * Con `"busy"` escribe la línea explícita de ocupado y cierra; con `"close"` cierra sin ningún byte.
 */
async function startFakeCoordinator(answer: (connection: number) => "busy" | "close" | "empty" | "result"): Promise<{ socketPath: string; connections: () => number }> {
  const directory = await mkdtemp(join(tmpdir(), "ds-runtime-busy-"));
  directories.push(directory);
  const socketPath = join(directory, "coordinator.sock");
  let connections = 0;
  const server = createServer((socket) => {
    sockets.push(socket);
    connections += 1;
    const current = connections;
    const action = answer(current);
    if (action === "close") {
      socket.destroy();
      return;
    }
    if (action === "empty") {
      // Responde con cierre limpio y ningún byte: el cliente no recibe respuesta alguna.
      socket.on("data", () => socket.end());
      return;
    }
    if (action === "busy") {
      // Igual que el coordinador real: se drena la petición que llega después de la línea de ocupado.
      socket.resume();
      socket.end(`${JSON.stringify({ protocolVersion: 1, slot: "busy" })}\n`);
      return;
    }
    let buffered = "";
    socket.on("data", (chunk) => {
      buffered += chunk.toString("utf8");
      const newline = buffered.indexOf("\n");
      if (newline < 0) return;
      const request = JSON.parse(buffered.slice(0, newline)) as { requestId: string };
      socket.end(`${JSON.stringify({ protocolVersion: 1, requestId: request.requestId, result: makeResult() })}\n`);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, resolve);
  });
  await chmod(socketPath, 0o660);
  return { socketPath, connections: () => connections };
}

function clientFor(socketPath: string, busyRetryBudgetMs: number): RuntimeCoordinatorExecutor {
  return new RuntimeCoordinatorExecutor({
    socketPath,
    expectedSocketUid: process.getuid?.() ?? 0,
    expectedSocketGid: process.getgid?.() ?? 0,
    busyRetryBudgetMs,
  });
}

const JOB = { hostname: "sample.example.net", profileVersion: "transport-v1" as const, targetUrl: null };

describe("RuntimeCoordinatorExecutor busy slot", () => {
  it("retries after the explicit busy line and succeeds when the slot frees", async () => {
    const coordinator = await startFakeCoordinator((connection) => (connection === 1 ? "busy" : "result"));
    const executor = clientFor(coordinator.socketPath, 10_000);

    await expect(executor.execute(JOB, new AbortController().signal)).resolves.toMatchObject({
      scannerVersion: "transport-v1-network-adapter-1",
    });
    expect(coordinator.connections()).toBe(2);
  });

  it("reports coordinator_unavailable once the bounded busy budget is spent", async () => {
    const coordinator = await startFakeCoordinator(() => "busy");
    const executor = clientFor(coordinator.socketPath, 0);

    await expect(executor.execute(JOB, new AbortController().signal)).rejects.toThrow("coordinator_unavailable");
    expect(coordinator.connections()).toBe(1);
  });

  it("does not retry a connection closed without the busy line", async () => {
    const coordinator = await startFakeCoordinator(() => "close");
    const executor = clientFor(coordinator.socketPath, 10_000);

    await expect(executor.execute(JOB, new AbortController().signal)).rejects.toThrow();
    expect(coordinator.connections()).toBe(1);
  });

  it("reports the reason and sizes of a closed exchange with no answer, never its content (DG4 LAB-04)", async () => {
    const coordinator = await startFakeCoordinator(() => "empty");
    const shapes: unknown[] = [];
    const executor = new RuntimeCoordinatorExecutor({
      socketPath: coordinator.socketPath,
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: process.getgid?.() ?? 0,
      busyRetryBudgetMs: 0,
      writeShape: (event) => shapes.push(event),
    });

    await expect(executor.execute(JOB, new AbortController().signal)).rejects.toThrow("transport_failed");
    expect(shapes).toEqual([
      { type: "runtime_coordinator_exchange_shape", reason: "no_response", bytes: 0, lines: 0, lineKinds: [] },
    ]);
  });

  it("stops waiting for a busy slot when the caller aborts", async () => {
    const coordinator = await startFakeCoordinator(() => "busy");
    const executor = clientFor(coordinator.socketPath, 10_000);
    const controller = new AbortController();
    const pending = executor.execute(JOB, controller.signal);
    setTimeout(() => controller.abort(), 50);

    await expect(pending).rejects.toThrow("request_aborted");
    expect(coordinator.connections()).toBeLessThanOrEqual(2);
  });
});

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
