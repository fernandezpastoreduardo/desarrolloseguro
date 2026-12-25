import { mkdtemp, rm, stat } from "node:fs/promises";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";
import { startRuntimeCoordinator } from "./runtime-coordinator-entrypoint.js";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

const ENVIRONMENT: NodeJS.ProcessEnv = {
  DS_RUNTIME_COORDINATOR_SOCKET: "/run/desarrollo-seguro/coordinator.sock",
  DS_RUNTIME_COORDINATOR_UID: "1101",
  DS_RUNTIME_COORDINATOR_GID: "1101",
  DS_RUNTIME_EXECUTOR_IMAGE: "development-security-executor:local",
  DS_RUNTIME_BROKER_IMAGE: "development-security-egress-broker:local",
  DS_RUNTIME_PRIVACY_BROWSER_IMAGE: "development-security-privacy-browser:local",
  DS_RUNTIME_PRIVACY_EGRESS_IMAGE: "development-security-privacy-egress:local",
};

describe("startRuntimeCoordinator", () => {
  it("connects the configured Docker runner to the protected Unix socket server", async () => {
    const runner: RuntimeCoordinatorRunner = {
      execute: vi.fn(async () => {
        throw new Error("unused_test_runner");
      }),
    };
    const createRunner = vi.fn(() => runner);
    const close = vi.fn(async () => undefined);
    const listen = vi.fn(async () => ({ close }));

    await expect(
      startRuntimeCoordinator(ENVIRONMENT, { createRunner, listen }),
    ).resolves.toEqual({ close });

    expect(createRunner).toHaveBeenCalledWith({
      socketPath: "/run/desarrollo-seguro/coordinator.sock",
      socketUid: 1101,
      socketGid: 1101,
      executorImage: "development-security-executor:local",
      brokerImage: "development-security-egress-broker:local",
      privacyBrowserImage: "development-security-privacy-browser:local",
      privacyEgressImage: "development-security-privacy-egress:local",
      dockerBinary: "/usr/bin/docker",
      dockerSocketPath: "/var/run/docker.sock",
      egressNetwork: "none",
      publicAuditCaptureBridge: { status: "disabled", diagnosticCode: null },
    });
    expect(listen).toHaveBeenCalledExactlyOnceWith(
      {
        socketPath: "/run/desarrollo-seguro/coordinator.sock",
        socketUid: 1101,
        socketGid: 1101,
      },
      runner,
    );
  });

  it("opens a second slot only with DS_PUBLIC_AUDIT_V2_CONCURRENCY=2 and rejects other values", async () => {
    const runner: RuntimeCoordinatorRunner = { execute: vi.fn() };
    const listen = vi.fn(async () => ({ close: vi.fn(async () => undefined) }));

    await startRuntimeCoordinator(
      { ...ENVIRONMENT, DS_PUBLIC_AUDIT_V2_CONCURRENCY: "2" },
      { createRunner: () => runner, listen },
    );
    expect(listen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ maxConcurrentJobs: 2 }), runner);

    await expect(startRuntimeCoordinator(
      { ...ENVIRONMENT, DS_PUBLIC_AUDIT_V2_CONCURRENCY: "3" },
      { createRunner: () => runner, listen },
    )).rejects.toThrow("public_audit_v2_concurrency_invalid");
    expect(listen).toHaveBeenCalledOnce();
  });

  it("rejects invalid runtime configuration before opening the socket", async () => {
    const listen = vi.fn();

    await expect(
      startRuntimeCoordinator({ ...ENVIRONMENT, DS_RUNTIME_COORDINATOR_UID: "invalid" }, {
        listen: listen as never,
      }),
    ).rejects.toThrow("runtime_coordinator_configuration_invalid");
    expect(listen).not.toHaveBeenCalled();
  });

  it("rejects an invalid browser flag before opening the socket", async () => {
    const listen = vi.fn();

    await expect(
      startRuntimeCoordinator({ ...ENVIRONMENT, DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "TRUE" }, {
        listen: listen as never,
      }),
    ).rejects.toThrow("public_audit_v2_browser_flag_invalid");
    expect(listen).not.toHaveBeenCalled();
  });

  it("rejects an invalid cookieless flag before opening the socket (C2a)", async () => {
    const listen = vi.fn();

    await expect(
      startRuntimeCoordinator({ ...ENVIRONMENT, DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED: "TRUE" }, {
        listen: listen as never,
      }),
    ).rejects.toThrow("public_audit_v2_browser_cookieless_flag_invalid");
    expect(listen).not.toHaveBeenCalled();
  });

  it("fails closed on cookieless requests while the cookieless flag is off, before any Docker resource (C2a)", async () => {
    const { listen, runnerOf } = capturingListen();

    await startRuntimeCoordinator({ ...ENVIRONMENT, DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" }, { listen: listen as never });

    const observe = runnerOf().observePublicAuditV2Browser;
    if (observe === undefined) throw new Error("expected the V2 operation");
    const input = { protocolVersion: 1, requestId: "123e4567-e89b-42d3-a456-426614174051", targetUrl: "https://example.org/", budget: {
      timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 67108864,
    }, cookieless: true } as never;
    await expect(observe(input, new AbortController().signal)).rejects.toMatchObject({ codes: ["cookieless_disabled"] });
  });

  it("rejects an invalid tracker capture flag before opening the socket (T4)", async () => {
    const listen = vi.fn();

    await expect(
      startRuntimeCoordinator({ ...ENVIRONMENT, DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED: "TRUE" }, {
        listen: listen as never,
      }),
    ).rejects.toThrow("public_audit_v2_tracker_capture_flag_invalid");
    expect(listen).not.toHaveBeenCalled();
  });

  it("rejects an invalid reject flag before opening the socket (paso 2a)", async () => {
    const listen = vi.fn();

    await expect(
      startRuntimeCoordinator({ ...ENVIRONMENT, DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED: "1" }, {
        listen: listen as never,
      }),
    ).rejects.toThrow("public_audit_v2_browser_reject_flag_invalid");
    expect(listen).not.toHaveBeenCalled();
  });

  it("fails closed on afterReject requests while the reject flag is off, before any Docker resource (paso 2a)", async () => {
    const { listen, runnerOf } = capturingListen();

    await startRuntimeCoordinator({ ...ENVIRONMENT, DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" }, { listen: listen as never });

    const observe = runnerOf().observePublicAuditV2Browser;
    if (observe === undefined) throw new Error("expected the V2 operation");
    const input = { protocolVersion: 1, requestId: "123e4567-e89b-42d3-a456-426614174050", targetUrl: "https://example.org/", budget: {
      timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 67108864,
    }, afterReject: true } as never;
    await expect(observe(input, new AbortController().signal)).rejects.toMatchObject({ codes: ["after_reject_disabled"] });
  });

  it.each([
    ["absent", {}],
    ["false", { DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "false" }],
  ])("keeps the exact V1 runner when the browser flag is %s", async (_label, flag) => {
    const { listen, runnerOf } = capturingListen();

    await startRuntimeCoordinator({ ...ENVIRONMENT, ...flag }, { listen: listen as never });

    const runner = runnerOf();
    expect(Object.keys(runner)).toEqual(["execute"]);
    expect(runner.observePublicAuditV2Browser).toBeUndefined();
  });

  it("adds the V2 browser operation only when the browser flag is true", async () => {
    const { listen, runnerOf } = capturingListen();

    await startRuntimeCoordinator({ ...ENVIRONMENT, DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" }, {
      listen: listen as never,
    });

    const runner = runnerOf();
    expect(typeof runner.observePublicAuditV2Browser).toBe("function");
  });

  it.each([
    ["absent", {}],
    ["false", { DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "false" }],
  ])("answers a budget request with request_invalid when the browser flag is %s", async (_label, flag) => {
    const directory = await mkdtemp(join(tmpdir(), "ds-coordinator-entry-"));
    directories.push(directory);
    const { uid, gid } = await stat(directory);
    const server = await startRuntimeCoordinator({
      ...ENVIRONMENT,
      ...flag,
      DS_RUNTIME_COORDINATOR_SOCKET: join(directory, "coordinator.sock"),
      DS_RUNTIME_COORDINATOR_UID: String(uid),
      DS_RUNTIME_COORDINATOR_GID: String(gid),
    });
    try {
      const response = await exchangeRaw(join(directory, "coordinator.sock"), {
        protocolVersion: 1,
        requestId: "11111111-1111-4111-8111-111111111111",
        hostname: "sample.example.net",
        targetUrl: null,
        profileVersion: "transport-v1",
        budget: { maxSeconds: 10 },
      });
      expect(response.errorCode).toBe("request_invalid");
    } finally {
      await server.close();
    }
  });
});

function capturingListen(): {
  listen: (options: unknown, runner: RuntimeCoordinatorRunner) => Promise<{ close: () => Promise<void> }>;
  runnerOf: () => RuntimeCoordinatorRunner;
} {
  let captured: RuntimeCoordinatorRunner | undefined;
  return {
    listen: async (options, runner) => {
      void options;
      captured = runner;
      return { close: async () => undefined };
    },
    runnerOf: () => {
      if (!captured) throw new Error("runner_not_captured");
      return captured;
    },
  };
}

function exchangeRaw(socketPath: string, request: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    const chunks: Buffer[] = [];
    socket.once("connect", () => socket.write(`${JSON.stringify(request)}\n`));
    socket.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    socket.once("error", reject);
    socket.once("end", () => {
      try {
        const line = Buffer.concat(chunks).toString("utf8").split("\n").find(Boolean) ?? "{}";
        resolve(JSON.parse(line) as Record<string, unknown>);
      } catch (error) {
        reject(error);
      }
    });
  });
}
