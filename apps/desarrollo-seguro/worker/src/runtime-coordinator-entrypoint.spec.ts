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
