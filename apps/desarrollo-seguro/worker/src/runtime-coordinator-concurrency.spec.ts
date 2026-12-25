import { mkdtemp, rm, stat } from "node:fs/promises";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2BrowserRunInput } from "./public-audit-v2-browser-run-contract.js";
import { listenRuntimeCoordinator } from "./runtime-coordinator-server.js";

const BUSY = JSON.stringify({ protocolVersion: 1, slot: "busy" });
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Coordinador real sobre un socket temporal; cada observación V2 queda abierta hasta que la prueba la libera. */
async function start(maxConcurrentJobs?: 1 | 2) {
  const directory = await mkdtemp(join(tmpdir(), "ds-coordinator-concurrency-"));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  const metadata = await stat(directory);
  const socketPath = join(directory, "coordinator.sock");
  const running: Array<{ performance: boolean; release: () => void }> = [];
  const coordinator = await listenRuntimeCoordinator({
    socketPath, socketUid: metadata.uid, socketGid: metadata.gid,
    ...(maxConcurrentJobs === undefined ? {} : { maxConcurrentJobs }),
    writeTrace: () => undefined, writeSlotLog: () => undefined,
  }, {
    execute: async () => { throw new Error("executor_failed"); },
    observePublicAuditV2Browser: (input: PublicAuditV2BrowserRunInput) => new Promise<PublicAuditV2BrowserObservation>((_resolve, reject) => {
      const entry = {
        performance: input.performance === true,
        release: () => { running.splice(running.indexOf(entry), 1); reject(new Error("released")); },
      };
      running.push(entry);
    }),
  });
  cleanups.push(async () => {
    for (const entry of [...running]) entry.release();
    await coordinator.close();
  });

  /** Envía una petición y resuelve con `busy` o `admitted` según lo que haga el coordinador. */
  async function request(performance: boolean): Promise<"busy" | "admitted"> {
    const before = running.length;
    const socket = createConnection(socketPath);
    cleanups.push(async () => socket.destroy());
    let received = "";
    socket.on("error", () => undefined);
    socket.on("data", (chunk) => { received += chunk.toString("utf8"); });
    socket.once("connect", () => socket.write(`${JSON.stringify({
      protocolVersion: 1, requestId: "123e4567-e89b-42d3-a456-426614174020", targetUrl: "https://example.org/",
      budget: { timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 67108864 },
      ...(performance ? { performance: true } : {}),
    })}\n`));
    const deadline = Date.now() + 2_000;
    while (Date.now() < deadline) {
      if (received.includes(BUSY)) return "busy";
      if (running.length > before) return "admitted";
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("coordinator_did_not_answer");
  }

  async function releaseOne(performance: boolean): Promise<void> {
    running.find((entry) => entry.performance === performance)!.release();
    await new Promise((resolve) => setTimeout(resolve, 30));
  }

  return { request, releaseOne, running };
}

describe("runtime coordinator concurrency", () => {
  it("by default still runs one request at a time", async () => {
    const coordinator = await start();
    expect(await coordinator.request(false)).toBe("admitted");
    expect(await coordinator.request(false)).toBe("busy");
  });

  it("with two slots runs two non-measuring browser requests, never a third", async () => {
    const coordinator = await start(2);
    expect(await coordinator.request(false)).toBe("admitted");
    expect(await coordinator.request(false)).toBe("admitted");
    expect(await coordinator.request(false)).toBe("busy");
  });

  it("never runs a performance measurement next to anything else", async () => {
    const coordinator = await start(2);
    expect(await coordinator.request(false)).toBe("admitted");
    expect(await coordinator.request(true)).toBe("busy");
    await coordinator.releaseOne(false);
    expect(await coordinator.request(true)).toBe("admitted");
    expect(await coordinator.request(false)).toBe("busy");
    expect(await coordinator.request(true)).toBe("busy");
    expect(coordinator.running).toHaveLength(1);
  });

  it("keeps a waiting measurement from being starved by later browser requests", async () => {
    const coordinator = await start(2);
    expect(await coordinator.request(false)).toBe("admitted");
    expect(await coordinator.request(true)).toBe("busy");
    expect(await coordinator.request(false)).toBe("busy");
    await coordinator.releaseOne(false);
    expect(await coordinator.request(true)).toBe("admitted");
  });
});
