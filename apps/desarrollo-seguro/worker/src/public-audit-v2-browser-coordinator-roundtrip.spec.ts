import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import { createPublicAuditV2BrowserCoordinatorSocketExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import { PublicAuditV2BrowserRunFailedError } from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";
import type { PublicAuditV2BrowserObserve } from "./runtime-coordinator-public-audit-v2-browser.js";
import { listenRuntimeCoordinator, type RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";

/**
 * Recorrido por el socket real: cliente del worker -> transporte -> servidor del coordinador -> ruta V2 -> operación.
 * La operación Docker se sustituye por una función simulada; el resto es el código de producción.
 */
const directories: string[] = [];
const closers: Array<() => Promise<void>> = [];

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

const OBSERVATION: PublicAuditV2BrowserObservation = {
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0, observedAt: "2026-12-16T10:00:04.000Z",
  cookies: [{ name: "_sa", domain: "example.org", secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" }],
  webStorage: [], thirdPartyRequests: [], discardedEntries: 0,
};

async function startCoordinator(runner: RuntimeCoordinatorRunner) {
  const directory = await mkdtemp(join(tmpdir(), "ds-v2-roundtrip-"));
  directories.push(directory);
  const metadata = await stat(directory);
  const socketPath = join(directory, "coordinator.sock");
  const coordinator = await listenRuntimeCoordinator({
    socketPath,
    socketUid: metadata.uid,
    socketGid: metadata.gid,
    writeTrace: () => undefined,
  }, runner);
  closers.push(() => coordinator.close());
  return {
    socketPath,
    options: { socketPath, expectedSocketUid: metadata.uid, expectedSocketGid: metadata.gid },
  };
}

function workerClient(options: { socketPath: string; expectedSocketUid: number; expectedSocketGid: number }) {
  return createPublicAuditV2BrowserCoordinatorClient({
    exchange: createPublicAuditV2BrowserCoordinatorSocketExchange(options),
  });
}

function unusedV1Runner(): RuntimeCoordinatorRunner {
  return {
    execute: vi.fn(async () => {
      throw new Error("unused_v1_runner");
    }),
  };
}

describe("worker to coordinator V2 browser round trip", () => {
  it("returns the observation produced by the coordinator operation for the canonical request", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => OBSERVATION);
    const coordinator = await startCoordinator({ ...unusedV1Runner(), observePublicAuditV2Browser: observe });
    const client = workerClient(coordinator.options);

    const result = await client.observe("https://EXAMPLE.org/", new AbortController().signal);

    expect(result).toEqual(OBSERVATION);
    expect(observe).toHaveBeenCalledOnce();
    expect(observe.mock.calls[0][0]).toMatchObject({
      protocolVersion: 1,
      targetUrl: "https://example.org/",
      budget: { timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 67108864 },
    });
  });

  it("surfaces the closed failure codes of the operation through the socket", async () => {
    const coordinator = await startCoordinator({
      ...unusedV1Runner(),
      observePublicAuditV2Browser: vi.fn(async () => {
        throw new PublicAuditV2BrowserRunFailedError(["proxy_budget_exceeded"]);
      }),
    });
    const client = workerClient(coordinator.options);

    const error = await client.observe("https://example.org/", new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditV2BrowserRunFailedError);
    expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["proxy_budget_exceeded"]);
  });

  it("answers an input with an extra field with its closed code and never runs the operation", async () => {
    const observe = vi.fn(async () => OBSERVATION);
    const coordinator = await startCoordinator({ ...unusedV1Runner(), observePublicAuditV2Browser: observe });
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options);
    const line = `${JSON.stringify({
      protocolVersion: 1,
      requestId: "123e4567-e89b-42d3-a456-426614174030",
      targetUrl: "https://example.org/",
      budget: { timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 67108864 },
      proxyUrl: "http://attacker.example:3128",
    })}\n`;

    const text = await exchange(line, new AbortController().signal);

    expect(observe).not.toHaveBeenCalled();
    expect(JSON.parse(text)).toEqual({ protocolVersion: 1, failure: { codes: ["input_shape_invalid"] } });
  });

  it("keeps the V1 route unchanged: a V1 request through the V1 client still reaches the V1 runner", async () => {
    const execute = vi.fn(async () => {
      throw new Error("executor_failed");
    });
    const observe = vi.fn(async () => OBSERVATION);
    const coordinator = await startCoordinator({ execute, observePublicAuditV2Browser: observe });
    const v1 = new RuntimeCoordinatorExecutor({
      socketPath: coordinator.options.socketPath,
      expectedSocketUid: coordinator.options.expectedSocketUid,
      expectedSocketGid: coordinator.options.expectedSocketGid,
    });

    await expect(v1.execute(
      { hostname: "example.org", targetUrl: null, profileVersion: "transport-v1" },
      new AbortController().signal,
    )).rejects.toThrow("executor_failed");

    expect(observe).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledOnce();
  });

  it("answers a V2 line with request_invalid when the coordinator has no V2 operation (flag off in the coordinator)", async () => {
    const coordinator = await startCoordinator(unusedV1Runner());
    const exchange = createPublicAuditV2BrowserCoordinatorSocketExchange(coordinator.options);
    const line = `${JSON.stringify({
      protocolVersion: 1,
      requestId: "123e4567-e89b-42d3-a456-426614174032",
      targetUrl: "https://example.org/",
      budget: { timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 67108864 },
    })}\n`;

    const text = await exchange(line, new AbortController().signal);

    expect(JSON.parse(text)).toMatchObject({ errorCode: "request_invalid" });
  });
});
