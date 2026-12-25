import { chmod, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScanRunInput } from "@desarrolloseguro/persistence";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import { createPublicAuditV2BrowserCoordinatorSocketExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import { parsePublicAuditV2BrowserRunOutputText } from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";
import {
  listenRuntimeCoordinator,
  type RuntimeCoordinatorRunner,
  type RuntimeCoordinatorSlotLogEvent,
} from "./runtime-coordinator-server.js";
import { parseTransportV1ExecutorResponse } from "./transport-v1-executor-protocol.js";

/**
 * Integración del slot «ocupado» (DG4): coordinador real de producción en un socket Unix real, con el único slot
 * tomado por una ejecución que no termina hasta que el test lo libera. Los clientes V1 y V2 son los reales. Solo se
 * sustituye la operación del runner (Docker/navegador) por dobles en memoria.
 */

const TARGET_URL = "https://example.org/";
const JOB = { hostname: "sample.example.net", targetUrl: null, profileVersion: "transport-v1" as const };
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174099";
const BUSY_LINE = `${JSON.stringify({ protocolVersion: 1, slot: "busy" })}\n`;
/** Presupuesto holgado para que el reintento complete dentro del test; el valor de producción se prueba en los unitarios. */
const RETRY_BUDGET_MS = 20_000;

const OBSERVATION: PublicAuditV2BrowserObservation = {
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0, observedAt: "2026-12-16T10:00:04.000Z",
  cookies: [{ name: "_sa", domain: "example.org", secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" }],
  webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0,
};

const directories: string[] = [];
const closers: Array<() => Promise<void>> = [];
const sockets: Socket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.destroy();
  await Promise.all(closers.splice(0).map((close) => close()));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

type CoordinatorHandle = {
  socketPath: string;
  options: { socketPath: string; expectedSocketUid: number; expectedSocketGid: number };
  slotLog: RuntimeCoordinatorSlotLogEvent[];
};

async function makeSocketDirectory(): Promise<{ directory: string; socketPath: string; uid: number; gid: number }> {
  const directory = await mkdtemp(join(tmpdir(), "ds-busy-integration-"));
  directories.push(directory);
  const metadata = await stat(directory);
  return { directory, socketPath: join(directory, "coordinator.sock"), uid: metadata.uid, gid: metadata.gid };
}

async function startCoordinator(runner: RuntimeCoordinatorRunner): Promise<CoordinatorHandle> {
  const { socketPath, uid, gid } = await makeSocketDirectory();
  const slotLog: RuntimeCoordinatorSlotLogEvent[] = [];
  const coordinator = await listenRuntimeCoordinator({
    socketPath,
    socketUid: uid,
    socketGid: gid,
    writeTrace: () => undefined,
    writeSlotLog: (event) => slotLog.push(event),
  }, runner);
  closers.push(() => coordinator.close());
  return { socketPath, options: { socketPath, expectedSocketUid: uid, expectedSocketGid: gid }, slotLog };
}

/** Ejecución que ocupa el slot hasta `release()`; las siguientes terminan enseguida. */
function holdingRunner() {
  const first = createDeferred<ReturnType<typeof makeResult>>();
  const execute = vi.fn<RuntimeCoordinatorRunner["execute"]>();
  execute.mockImplementationOnce(() => first.promise);
  execute.mockImplementation(async () => makeResult());
  const runner: RuntimeCoordinatorRunner = {
    execute,
    observePublicAuditV2Browser: vi.fn(async () => OBSERVATION),
  };
  return { runner, release: () => first.resolve(makeResult()) };
}

function v1Client(coordinator: CoordinatorHandle, busyRetryBudgetMs: number): RuntimeCoordinatorExecutor {
  return new RuntimeCoordinatorExecutor({ ...coordinator.options, busyRetryBudgetMs });
}

function v2Client(coordinator: CoordinatorHandle, busyRetryBudgetMs: number) {
  return createPublicAuditV2BrowserCoordinatorClient({
    exchange: createPublicAuditV2BrowserCoordinatorSocketExchange({ ...coordinator.options, busyRetryBudgetMs }),
  });
}

function busyRejections(coordinator: CoordinatorHandle): number {
  return coordinator.slotLog.filter((event) => event.event === "rejected_busy").length;
}

function acquisitions(coordinator: CoordinatorHandle): number {
  return coordinator.slotLog.filter((event) => event.event === "acquired").length;
}

/** Cliente que se conecta con el slot tomado y corta: `readBusyLine` lee la línea antes de cerrar con datos sin leer. */
function cutBusyConnection(socketPath: string, readBusyLine: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    sockets.push(socket);
    socket.once("error", reject);
    socket.once("connect", () => {
      if (readBusyLine) {
        socket.once("data", () => {
          socket.destroy();
          resolve();
        });
        return;
      }
      // Sin leer nada: al cerrar, el núcleo envía RST, como un cliente que se rinde.
      socket.pause();
      setTimeout(() => {
        socket.destroy();
        resolve();
      }, 50);
    });
  });
}

/** Lee todos los bytes que el coordinador escribe en una conexión y la cierra: el comportamiento de un worker antiguo. */
function rawExchangeAll(socketPath: string, line: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    sockets.push(socket);
    let received = "";
    socket.on("data", (chunk) => { received += chunk.toString("utf8"); });
    socket.once("error", reject);
    socket.once("end", () => resolve(received));
    socket.once("connect", () => socket.write(line));
  });
}

describe("coordinador real con el slot ocupado (DG4)", () => {
  it("V1 y V2 reciben la línea de ocupado con el slot tomado y completan al liberarlo", async () => {
    const { runner, release } = holdingRunner();
    const coordinator = await startCoordinator(runner);
    const signal = new AbortController().signal;
    const holding = v1Client(coordinator, 0).execute(JOB, signal);
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());

    // Un rechazo por ocupado no es una respuesta inválida: el diagnóstico de forma no debe registrarlo.
    const shapes: unknown[] = [];
    const v1Pending = new RuntimeCoordinatorExecutor({
      ...coordinator.options,
      busyRetryBudgetMs: RETRY_BUDGET_MS,
      writeShape: (event) => shapes.push(event),
    }).execute(JOB, signal);
    const v2Pending = v2Client(coordinator, RETRY_BUDGET_MS).observe(TARGET_URL, signal);
    // Cada cliente se conecta con el slot tomado: al menos dos rechazos antes de liberar.
    await vi.waitFor(() => expect(busyRejections(coordinator)).toBeGreaterThanOrEqual(2), { timeout: 5_000 });
    expect(runner.observePublicAuditV2Browser).not.toHaveBeenCalled();

    release();

    await expect(holding).resolves.toMatchObject({ scannerVersion: "transport-v1-network-adapter-1" });
    await expect(v1Pending).resolves.toMatchObject({ scannerVersion: "transport-v1-network-adapter-1" });
    await expect(v2Pending).resolves.toEqual(OBSERVATION);
    // Un job por vez: la ejecución de V1 y la observación de V2 se ejecutaron una sola vez cada una.
    expect(runner.execute).toHaveBeenCalledTimes(2);
    expect(runner.observePublicAuditV2Browser).toHaveBeenCalledOnce();
    expect(acquisitions(coordinator)).toBe(3);
    expect(shapes).toEqual([]);
    expect(coordinator.slotLog.every((event) => event.event === "rejected_busy" || event.active <= 1)).toBe(true);
  });

  it("un cliente que corta la conexión con el slot ocupado no tumba el coordinador", async () => {
    const { runner, release } = holdingRunner();
    const coordinator = await startCoordinator(runner);
    const signal = new AbortController().signal;
    const holding = v1Client(coordinator, 0).execute(JOB, signal);
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());

    const uncaught: unknown[] = [];
    const onUncaught = (error: unknown) => { uncaught.push(error); };
    process.on("uncaughtException", onUncaught);
    try {
      await cutBusyConnection(coordinator.socketPath, true);
      await cutBusyConnection(coordinator.socketPath, false);
      // Un V2 que se aborta mientras espera el slot: solo su conexión se cierra.
      const abort = new AbortController();
      const aborted = v2Client(coordinator, RETRY_BUDGET_MS).observe(TARGET_URL, abort.signal);
      await vi.waitFor(() => expect(busyRejections(coordinator)).toBeGreaterThanOrEqual(3), { timeout: 5_000 });
      abort.abort();
      await expect(aborted).rejects.toThrow("request_aborted");
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(uncaught).toEqual([]);
    } finally {
      process.off("uncaughtException", onUncaught);
    }

    // El coordinador sigue sirviendo: tras liberar, un cliente nuevo completa y el slot vuelve a usarse.
    release();
    await expect(holding).resolves.toMatchObject({ scannerVersion: "transport-v1-network-adapter-1" });
    await expect(v1Client(coordinator, 0).execute(JOB, signal)).resolves.toMatchObject({
      scannerVersion: "transport-v1-network-adapter-1",
    });
    expect(runner.execute).toHaveBeenCalledTimes(2);
  });

  it("compatibilidad: un worker nuevo con un coordinador anterior a DG4 no reintenta y falla como antes", async () => {
    // Coordinador anterior a DG4 con el slot tomado: cierra la conexión sin ningún byte, sin línea de ocupado.
    const { socketPath, uid, gid } = await makeSocketDirectory();
    let connections = 0;
    const legacy: Server = createServer((socket) => {
      sockets.push(socket);
      connections += 1;
      socket.on("error", () => socket.destroy());
      socket.destroy();
    });
    await new Promise<void>((resolve, reject) => {
      legacy.once("error", reject);
      legacy.listen(socketPath, resolve);
    });
    await chmod(socketPath, 0o660);
    closers.push(() => new Promise<void>((resolve) => legacy.close(() => resolve())));
    const options = { socketPath, expectedSocketUid: uid, expectedSocketGid: gid };

    await expect(
      new RuntimeCoordinatorExecutor({ ...options, busyRetryBudgetMs: RETRY_BUDGET_MS }).execute(JOB, new AbortController().signal),
    ).rejects.toThrow();
    await expect(
      createPublicAuditV2BrowserCoordinatorClient({
        exchange: createPublicAuditV2BrowserCoordinatorSocketExchange({ ...options, busyRetryBudgetMs: RETRY_BUDGET_MS }),
      }).observe(TARGET_URL, new AbortController().signal),
    ).rejects.toThrow();
    // Sin línea de ocupado no hay reintento: una conexión por cliente.
    expect(connections).toBe(2);
  });

  it("compatibilidad: un worker antiguo con el coordinador nuevo recibe la línea como respuesta inválida", async () => {
    const { runner, release } = holdingRunner();
    const coordinator = await startCoordinator(runner);
    const signal = new AbortController().signal;
    const holding = v1Client(coordinator, 0).execute(JOB, signal);
    await vi.waitFor(() => expect(runner.execute).toHaveBeenCalledOnce());

    // El worker antiguo no conoce la línea: la toma por la respuesta final del coordinador.
    const v1Line = JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, ...JOB });
    const v1Text = await rawExchangeAll(coordinator.socketPath, `${v1Line}\n`);
    expect(v1Text).toBe(BUSY_LINE);
    expect(() => parseTransportV1ExecutorResponse(JSON.parse(v1Text) as unknown, REQUEST_ID)).toThrow();

    const v2Line = JSON.stringify({
      protocolVersion: 1,
      requestId: REQUEST_ID,
      targetUrl: TARGET_URL,
      budget: { timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 67108864 },
    });
    const v2Text = await rawExchangeAll(coordinator.socketPath, `${v2Line}\n`);
    expect(v2Text).toBe(BUSY_LINE);
    expect(() =>
      parsePublicAuditV2BrowserRunOutputText(v2Text, { requestId: REQUEST_ID, targetUrl: TARGET_URL }),
    ).toThrow();

    release();
    await expect(holding).resolves.toMatchObject({ scannerVersion: "transport-v1-network-adapter-1" });
  });
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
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
