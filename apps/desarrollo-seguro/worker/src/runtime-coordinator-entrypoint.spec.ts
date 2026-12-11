import { describe, expect, it, vi } from "vitest";
import type { RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";
import type { RuntimeCoordinatorServerOptions } from "./runtime-coordinator-server.js";
import type { PublicAuditCaptureBridgeServerV1Options } from "./public-audit-capture-bridge-server-v1.js";
import type { PublicAuditCaptureSessionOpenInputV1 } from "./public-audit-capture-bridge-server-v1.js";
import { createPublicAuditCaptureBridgeByteBudgetV1 } from "./public-audit-capture-bridge-frame-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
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
      runId: "123e4567-e89b-42d3-a456-426614174102",
      requestId: "123e4567-e89b-42d3-a456-426614174103",
      scenario: "reject",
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
      hostname: openInput.hostname,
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

  it("keeps the generic listener available without public readiness when bridge setup fails", async () => {
    const runner = { execute: vi.fn(async () => { throw new Error("unused"); }) } satisfies RuntimeCoordinatorRunner;
    const genericClose = vi.fn(async () => undefined);
    let genericOptions: RuntimeCoordinatorServerOptions | undefined;
    const listenCaptureBridge = vi.fn(async () => { throw new Error("bridge_listener_failed"); });
    const listen = vi.fn(async (options: RuntimeCoordinatorServerOptions) => {
      genericOptions = options;
      return { close: genericClose };
    });

    const server = await startRuntimeCoordinator({
      ...ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "1101",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1101",
    }, {
      createRunner: () => runner,
      listen: listen as never,
      listenCaptureBridge,
    });

    expect(listenCaptureBridge).toHaveBeenCalledOnce();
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
});
