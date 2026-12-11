import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";
import type { RuntimeCoordinatorServerOptions } from "./runtime-coordinator-server.js";
import type { PublicAuditCaptureBridgeServerV1Options } from "./public-audit-capture-bridge-server-v1.js";
import type { PublicAuditCaptureSessionOpenInputV1 } from "./public-audit-capture-bridge-server-v1.js";
import { createPublicAuditCaptureBridgeByteBudgetV1 } from "./public-audit-capture-bridge-frame-v1.js";
import {
  aggregatePublicAuditCaptureSessionBranchResultsV1,
  createPublicAuditCaptureSessionBranchResultV1,
} from "./public-audit-capture-session-facts-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
import type { PublicAuditCaptureOnlyCoordinatorServerOptionsV1 } from "./public-audit-capture-only-coordinator-server-v1.js";
import { executePublicAuditCaptureOnlyWorkerClientV1 } from "./public-audit-capture-only-worker-client-v1.js";
import { listenPublicAuditCaptureOnlyCoordinatorV1 } from "./public-audit-capture-only-coordinator-server-v1.js";
import { startRuntimeCoordinator } from "./runtime-coordinator-entrypoint.js";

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

    const coordinator = await startRuntimeCoordinator(ENVIRONMENT, { createRunner, listen });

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
      publicAuditCaptureOnly: { status: "disabled", diagnosticCode: null },
    });
    expect(listen).toHaveBeenCalledExactlyOnceWith(
      {
        socketPath: "/run/desarrollo-seguro/coordinator.sock",
        socketUid: 1101,
        socketGid: 1101,
      },
      runner,
    );
    await coordinator.close();
    await coordinator.close();
    expect(close).toHaveBeenCalledOnce();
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

  it("starts the public bridge first, shares its rendezvous, maps the driver context, and closes both listeners", async () => {
    const calls: string[] = [];
    const bridgeClose = vi.fn(async () => { calls.push("bridge_close"); });
    const genericClose = vi.fn(async () => { calls.push("generic_close"); });
    let bridgeOptions: PublicAuditCaptureBridgeServerV1Options | undefined;
    let genericOptions: RuntimeCoordinatorServerOptions | undefined;
    const environment = {
      ...ENVIRONMENT,
      DS_RUNTIME_EGRESS_NETWORK: "controlled-egress",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "1101",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1101",
    };
    const driver: PublicAuditCaptureSessionDriverV1 = {
      navigate: vi.fn(async () => { throw new Error("unused"); }),
      reject: vi.fn(async () => { throw new Error("unused"); }),
      accept: vi.fn(async () => { throw new Error("unused"); }),
      setRejectedPhase: vi.fn(),
      rejectedSnapshot: vi.fn(async () => { throw new Error("unused"); }),
      setAcceptedPhase: vi.fn(),
      acceptedSnapshot: vi.fn(async () => { throw new Error("unused"); }),
      reloadAfterAccept: vi.fn(async () => { throw new Error("unused"); }),
      withdraw: vi.fn(async () => { throw new Error("unused"); }),
      setWithdrawnPhase: vi.fn(),
      withdrawnSnapshot: vi.fn(async () => { throw new Error("unused"); }),
      reloadAfterWithdrawal: vi.fn(async () => { throw new Error("unused"); }),
      close: vi.fn(async () => undefined),
    };
    const openCaptureSession = vi.fn(async () => driver);
    const listenCaptureBridge = vi.fn(async (options: PublicAuditCaptureBridgeServerV1Options) => {
      calls.push("bridge_listen");
      bridgeOptions = options;
      return { close: bridgeClose };
    });
    const listen = vi.fn(async (options: RuntimeCoordinatorServerOptions) => {
      calls.push("generic_listen");
      genericOptions = options;
      return { close: genericClose };
    });
    const runCaptureDocker = vi.fn(async () => "");
    const authorizeHostname = vi.fn(async () => undefined);

    const server = await startRuntimeCoordinator(environment, {
      listen: listen as never,
      listenCaptureBridge,
      openCaptureSessionDriver: openCaptureSession,
      runCaptureDocker,
      authorizeCaptureHostname: authorizeHostname,
    });

    expect(calls.slice(0, 2)).toEqual(["bridge_listen", "generic_listen"]);
    expect(bridgeOptions?.socketPath).toBe("/run/desarrollo-seguro/capture.sock");
    expect(genericOptions?.registerPublicAuditCaptureRendezvous).toBeTypeOf("function");
    const analysisId = "123e4567-e89b-42d3-a456-426614174100";
    const genericRequestId = "123e4567-e89b-42d3-a456-426614174101";
    const registration = genericOptions!.registerPublicAuditCaptureRendezvous!({
      analysisId,
      hostname: "example.com",
      requestId: genericRequestId,
      signal: new AbortController().signal,
      deadlineAt: Date.now() + 10_000,
    });
    expect(registration).not.toBeNull();
    expect(bridgeOptions!.rendezvousRegistry.isActivePublicAudit(analysisId, "example.com")).toBe(true);

    const byteBudget = createPublicAuditCaptureBridgeByteBudgetV1();
    const signal = new AbortController().signal;
    const openInput: PublicAuditCaptureSessionOpenInputV1 = {
      analysisId,
      hostname: "example.com",
      targetUrl: "https://example.com/privacy",
      runId: "123e4567-e89b-42d3-a456-426614174102",
      requestId: "123e4567-e89b-42d3-a456-426614174103",
      scenario: "reject",
      dnsMaxAttempts: 300,
      deadlineAt: Date.now() + 5_000,
      signal,
      byteBudget,
    };
    await bridgeOptions!.authorizeHostname("example.com", signal);
    const bridgeSession = await bridgeOptions!.createSession(openInput);
    await bridgeSession.close();
    expect(openCaptureSession).toHaveBeenCalledWith({
      configuration: {
        egressNetwork: "controlled-egress",
        dockerBinary: "/usr/bin/docker",
        dockerSocketPath: "/var/run/docker.sock",
        captureImage: ENVIRONMENT.DS_RUNTIME_PRIVACY_BROWSER_IMAGE,
        proxyImage: ENVIRONMENT.DS_RUNTIME_PRIVACY_EGRESS_IMAGE,
      },
      runDocker: expect.any(Function),
      analysisId,
      runId: openInput.runId,
      requestId: openInput.requestId,
      branch: "reject",
      maxAttempts: 300,
      hostname: openInput.hostname,
      targetUrl: openInput.targetUrl,
      deadlineAt: openInput.deadlineAt,
      signal,
      captureBudget: byteBudget,
    });
    expect(authorizeHostname).toHaveBeenCalledWith("example.com", expect.any(AbortSignal));

    await server.close();
    await server.close();
    expect(calls.slice(-2)).toEqual(["generic_close", "bridge_close"]);
    expect(genericClose).toHaveBeenCalledOnce();
    expect(bridgeClose).toHaveBeenCalledOnce();
    await registration?.abort();
  });

  it("starts the capture-only listener between bridge and generic listener and shuts it down first", async () => {
    const calls: string[] = [];
    const bridgeClose = vi.fn(async () => { calls.push("bridge_close"); });
    const captureOnlyClose = vi.fn(async () => { calls.push("capture_only_close"); });
    const genericClose = vi.fn(async () => { calls.push("generic_close"); });
    let bridgeOptions: PublicAuditCaptureBridgeServerV1Options | undefined;
    let captureOnlyOptions: PublicAuditCaptureOnlyCoordinatorServerOptionsV1 | undefined;
    const environment = {
      ...ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture-bridge.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    };
    const coordinator = await startRuntimeCoordinator(environment, {
      createRunner: () => ({ execute: vi.fn(async () => { throw new Error("legacy_path_unused"); }) }),
      listenCaptureBridge: vi.fn(async (options) => {
        calls.push("bridge_start");
        bridgeOptions = options;
        return { close: bridgeClose };
      }),
      listenCaptureOnly: vi.fn(async (options) => {
        calls.push("capture_only_start");
        captureOnlyOptions = options;
        return { close: captureOnlyClose };
      }),
      listen: vi.fn(async () => {
        calls.push("generic_start");
        return { close: genericClose };
      }),
    });

    expect(calls).toEqual(["bridge_start", "capture_only_start", "generic_start"]);
    expect(captureOnlyOptions).toMatchObject({
      socketPath: "/run/desarrollo-seguro/capture-only.sock",
      socketUid: 0,
      socketGid: 1000,
    });
    expect(captureOnlyOptions?.createSession).toBeTypeOf("function");
    expect(bridgeOptions?.onCaptureResult).toBeTypeOf("function");

    const request = {
      protocolVersion: 1,
      kind: "public_audit_capture",
      analysisId: "123e4567-e89b-42d3-a456-426614174110",
      runId: "123e4567-e89b-42d3-a456-426614174111",
      requestId: "123e4567-e89b-42d3-a456-426614174112",
      requestedHostname: "example.org",
      targetUrl: "https://example.org/",
      deadlineAt: Date.now() + 10_000,
    } as const;
    const signal = new AbortController().signal;
    const captureSession = await captureOnlyOptions!.createSession(request, signal);
    const result = aggregatePublicAuditCaptureSessionBranchResultsV1([
      createPublicAuditCaptureSessionBranchResultV1({
        analysisId: request.analysisId,
        runId: request.runId,
        requestId: request.requestId,
        hostname: request.requestedHostname,
      }, "reject", []),
      createPublicAuditCaptureSessionBranchResultV1({
        analysisId: request.analysisId,
        runId: request.runId,
        requestId: request.requestId,
        hostname: request.requestedHostname,
      }, "accept_withdraw", []),
    ]);
    const resultWait = captureSession.waitForResult(signal);
    await bridgeOptions!.onCaptureResult?.(result);
    expect(await resultWait).toEqual(result);
    await captureSession.close();

    await coordinator.close();
    await coordinator.close();
    expect(calls.slice(-3)).toEqual(["capture_only_close", "bridge_close", "generic_close"]);
    expect(captureOnlyClose).toHaveBeenCalledOnce();
    expect(bridgeClose).toHaveBeenCalledOnce();
    expect(genericClose).toHaveBeenCalledOnce();
  });

  it("round-trips the capture-only socket through the composed bridge result callback", async () => {
    const directory = await mkdtemp(join(tmpdir(), "rt-cap-"));
    const socketUid = process.getuid?.() ?? 0;
    const socketGid = process.getgid?.() ?? 0;
    let bridgeOptions: PublicAuditCaptureBridgeServerV1Options | undefined;
    const coordinator = await startRuntimeCoordinator({
      ...ENVIRONMENT,
      DS_RUNTIME_COORDINATOR_SOCKET: join(directory, "g.sock"),
      DS_RUNTIME_COORDINATOR_UID: String(socketUid),
      DS_RUNTIME_COORDINATOR_GID: String(socketGid),
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: join(directory, "b.sock"),
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: String(socketUid),
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: String(socketGid),
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: join(directory, "c.sock"),
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: String(socketUid),
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: String(socketGid),
    }, {
      createRunner: () => ({ execute: vi.fn(async () => { throw new Error("legacy_path_unused"); }) }),
      listenCaptureBridge: vi.fn(async (options) => {
        bridgeOptions = options;
        return { close: vi.fn(async () => undefined) };
      }),
      listenCaptureOnly: listenPublicAuditCaptureOnlyCoordinatorV1,
      listen: vi.fn(async () => ({ close: vi.fn(async () => undefined) })),
    });

    try {
      const request = {
        protocolVersion: 1,
        kind: "public_audit_capture",
        analysisId: "123e4567-e89b-42d3-a456-426614174120",
        runId: "123e4567-e89b-42d3-a456-426614174121",
        requestId: "123e4567-e89b-42d3-a456-426614174122",
        requestedHostname: "example.org",
        targetUrl: "https://example.org/",
        deadlineAt: Date.now() + 10_000,
      } as const;
      const result = aggregatePublicAuditCaptureSessionBranchResultsV1([
        createPublicAuditCaptureSessionBranchResultV1({
          analysisId: request.analysisId,
          runId: request.runId,
          requestId: request.requestId,
          hostname: request.requestedHostname,
        }, "reject", []),
        createPublicAuditCaptureSessionBranchResultV1({
          analysisId: request.analysisId,
          runId: request.runId,
          requestId: request.requestId,
          hostname: request.requestedHostname,
        }, "accept_withdraw", []),
      ]);
      const response = await executePublicAuditCaptureOnlyWorkerClientV1({
        socketPath: join(directory, "c.sock"),
        expectedSocketUid: socketUid,
        expectedSocketGid: socketGid,
        request,
        signal: new AbortController().signal,
        onReady: async (ready) => {
          expect(ready).toMatchObject({
            analysisId: request.analysisId,
            runId: request.runId,
            requestId: request.requestId,
            requestedHostname: request.requestedHostname,
          });
          await bridgeOptions!.onCaptureResult?.(result);
        },
      });

      expect(response.captureResult).toEqual(result);
      expect(bridgeOptions?.onCaptureResult).toBeTypeOf("function");
    } finally {
      await coordinator.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("keeps the generic listener available without public readiness when bridge setup fails", async () => {
    const runner = { execute: vi.fn(async () => { throw new Error("unused"); }) } satisfies RuntimeCoordinatorRunner;
    const genericClose = vi.fn(async () => undefined);
    let genericOptions: RuntimeCoordinatorServerOptions | undefined;
    const listenCaptureBridge = vi.fn(async () => { throw new Error("bridge_listener_failed"); });
    const listenCaptureOnly = vi.fn();
    const listen = vi.fn(async (options: RuntimeCoordinatorServerOptions) => {
      genericOptions = options;
      return { close: genericClose };
    });

    const server = await startRuntimeCoordinator({
      ...ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "1101",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1101",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "1101",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1101",
    }, {
      createRunner: () => runner,
      listen: listen as never,
      listenCaptureBridge,
      listenCaptureOnly,
    });

    expect(listenCaptureBridge).toHaveBeenCalledOnce();
    expect(listenCaptureOnly).not.toHaveBeenCalled();
    expect(listen).toHaveBeenCalledOnce();
    expect(genericOptions?.registerPublicAuditCaptureRendezvous).toBeUndefined();
    await server.close();
    expect(genericClose).toHaveBeenCalledOnce();
  });

  it("keeps the generic listener available when the bridge configuration is invalid", async () => {
    const genericClose = vi.fn(async () => undefined);
    let genericOptions: RuntimeCoordinatorServerOptions | undefined;
    const listenCaptureBridge = vi.fn();
    const listen = vi.fn(async (options: RuntimeCoordinatorServerOptions) => {
      genericOptions = options;
      return { close: genericClose };
    });

    const server = await startRuntimeCoordinator({
      ...ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "invalid",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1101",
    }, {
      listen: listen as never,
      listenCaptureBridge: listenCaptureBridge as never,
    });

    expect(listenCaptureBridge).not.toHaveBeenCalled();
    expect(listen).toHaveBeenCalledOnce();
    expect(genericOptions?.registerPublicAuditCaptureRendezvous).toBeUndefined();
    await server.close();
    expect(genericClose).toHaveBeenCalledOnce();
  });

  it("keeps the generic listener available when capture-only has no optional bridge", async () => {
    const listenCaptureOnly = vi.fn();
    const listen = vi.fn(async () => ({ close: vi.fn(async () => undefined) }));

    const coordinator = await startRuntimeCoordinator({
      ...ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }, {
      listen: listen as never,
      listenCaptureOnly,
    });

    expect(listenCaptureOnly).not.toHaveBeenCalled();
    expect(listen).toHaveBeenCalledOnce();
    await coordinator.close();
  });

  it("rejects an explicit partial capture-only configuration before opening any socket", async () => {
    const listen = vi.fn();
    const listenCaptureBridge = vi.fn();
    const listenCaptureOnly = vi.fn();

    await expect(startRuntimeCoordinator({
      ...ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/capture-only.sock",
    }, { listen: listen as never, listenCaptureBridge, listenCaptureOnly })).rejects.toThrow(
      "public_audit_capture_only_configuration_invalid",
    );

    expect(listen).not.toHaveBeenCalled();
    expect(listenCaptureBridge).not.toHaveBeenCalled();
    expect(listenCaptureOnly).not.toHaveBeenCalled();
  });

  it("rolls back the bridge when capture-only listener startup fails", async () => {
    const bridgeClose = vi.fn(async () => undefined);
    const genericListen = vi.fn();
    const listenCaptureOnly = vi.fn(async () => { throw new Error("capture_only_socket_failed"); });

    await expect(startRuntimeCoordinator({
      ...ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture-bridge.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }, {
      listenCaptureBridge: vi.fn(async () => ({ close: bridgeClose })),
      listenCaptureOnly,
      listen: genericListen as never,
    })).rejects.toThrow();

    expect(bridgeClose).toHaveBeenCalledOnce();
    expect(genericListen).not.toHaveBeenCalled();
  });

  it("closes the bridge if the generic listener fails after bridge startup", async () => {
    const bridgeClose = vi.fn(async () => undefined);
    const listenCaptureBridge = vi.fn(async () => ({ close: bridgeClose }));
    const listen = vi.fn(async () => { throw new Error("generic_listener_failed"); });

    await expect(startRuntimeCoordinator({
      ...ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "1101",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1101",
    }, {
      listen: listen as never,
      listenCaptureBridge,
    })).rejects.toThrow("generic_listener_failed");
    expect(bridgeClose).toHaveBeenCalledOnce();
  });

  it("rolls back capture-only before the bridge when generic listener startup fails", async () => {
    const calls: string[] = [];
    const bridgeClose = vi.fn(async () => { calls.push("bridge_close"); });
    const captureOnlyClose = vi.fn(async () => { calls.push("capture_only_close"); });

    await expect(startRuntimeCoordinator({
      ...ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture-bridge.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }, {
      listenCaptureBridge: vi.fn(async () => ({ close: bridgeClose })),
      listenCaptureOnly: vi.fn(async () => ({ close: captureOnlyClose })),
      listen: vi.fn(async () => { throw new Error("generic_listener_failed"); }) as never,
    })).rejects.toThrow("generic_listener_failed");

    expect(calls).toEqual(["capture_only_close", "bridge_close"]);
    expect(captureOnlyClose).toHaveBeenCalledOnce();
    expect(bridgeClose).toHaveBeenCalledOnce();
  });
});
