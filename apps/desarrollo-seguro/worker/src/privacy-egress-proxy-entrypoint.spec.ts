import { describe, expect, it, vi } from "vitest";
import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import {
  startPrivacyEgressProxyEntrypointV1,
  type PrivacyEgressProxyEntrypointDependenciesV1,
} from "./privacy-egress-proxy-entrypoint.js";
import type { PublicAuditCaptureProxyDnsControlServerOptionsV1 } from "./public-audit-capture-proxy-dns-control-server-v1.js";
import type { PublicAuditLunaRecheckProxyControlServerOptionsV2 } from "./public-audit-luna-recheck-proxy-control-server-v2.js";

const ENV = {
  DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED: "1",
  DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID: "11111111-1111-4111-8111-111111111111",
  DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID: "22222222-2222-4222-8222-222222222222",
  DS_PUBLIC_AUDIT_CAPTURE_DNS_REQUEST_ID: "33333333-3333-4333-8333-333333333333",
  DS_PUBLIC_AUDIT_CAPTURE_DNS_BRANCH: "reject",
  DS_PUBLIC_AUDIT_CAPTURE_DNS_MAX_ATTEMPTS: "240",
} as const;

function dependencies(): {
  dependencies: PrivacyEgressProxyEntrypointDependenciesV1;
  events: string[];
  proxyFactory: ReturnType<typeof vi.fn>;
  controlFactory: ReturnType<typeof vi.fn>;
  recheckControlFactory: ReturnType<typeof vi.fn>;
  stdout: ReturnType<typeof vi.fn>;
  stderr: ReturnType<typeof vi.fn>;
} {
  const events: string[] = [];
  const proxy = {
    listen: vi.fn(async () => { events.push("proxy_listen"); return { address: "0.0.0.0", family: "IPv4", port: 3128 }; }),
    close: vi.fn(async () => { events.push("proxy_close"); }),
    stats: vi.fn(() => ({ activeConnections: 0, openedConnections: 2, receivedBytes: 123, budgetExceeded: false })),
  };
  const control = {
    close: vi.fn(async () => { events.push("control_close"); }),
  };
  const proxyFactory = vi.fn(() => proxy);
  const controlFactory = vi.fn(async (options: PublicAuditCaptureProxyDnsControlServerOptionsV1) => {
    events.push("control_listen");
    return { ...control, address: { address: "127.0.0.1", family: "IPv4", port: 43_177 }, options };
  });
  const recheckControlFactory = vi.fn(async (options: PublicAuditLunaRecheckProxyControlServerOptionsV2) => {
    events.push("recheck_control_listen");
    return { close: vi.fn(async () => { events.push("recheck_control_close"); }),
      address: { address: "127.0.0.1", family: "IPv4", port: 43_178 }, options };
  });
  const stdout = vi.fn((line: string) => { events.push(`stdout:${line.trim()}`); });
  const stderr = vi.fn((line: string) => { events.push(`stderr:${line.trim()}`); });

  return {
    dependencies: {
      createProxy: proxyFactory,
      startControlServer: controlFactory,
      startRecheckControlServer: recheckControlFactory,
      writeStdout: stdout,
      writeStderr: stderr,
      setExitCode: vi.fn(),
    },
    events,
    proxyFactory,
    controlFactory,
    recheckControlFactory,
    stdout,
    stderr,
  };
}

describe("privacy egress proxy entrypoint", () => {
  it("keeps private startup, readiness, shutdown, and stats unchanged by default", async () => {
    const setup = dependencies();
    const running = await startPrivacyEgressProxyEntrypointV1({}, setup.dependencies);

    expect(setup.controlFactory).not.toHaveBeenCalled();
    expect(setup.recheckControlFactory).not.toHaveBeenCalled();
    expect(setup.proxyFactory).toHaveBeenCalledWith({
      host: "0.0.0.0", port: 3128, maxReceivedBytes: PRIVACY_BROWSER_BUDGET.receivedBytes,
    });
    expect(setup.stdout).toHaveBeenCalledTimes(1);
    expect(setup.stdout.mock.calls[0]?.[0]).toBe('{"event":"privacy_proxy_ready","port":3128}\n');

    await running.close();

    expect(setup.events).toEqual([
      "proxy_listen",
      'stdout:{"event":"privacy_proxy_ready","port":3128}',
      "proxy_close",
      'stdout:{"event":"privacy_proxy_stats","activeConnections":0,"openedConnections":2,"receivedBytes":123,"budgetExceeded":false}',
    ]);
    expect(setup.dependencies.setExitCode).toHaveBeenCalledWith(0);
  });

  it("starts DNS control before proxy readiness and injects the configured collector", async () => {
    const setup = dependencies();
    const running = await startPrivacyEgressProxyEntrypointV1(ENV, setup.dependencies);
    const serverOptions = setup.controlFactory.mock.calls[0]?.[0];

    expect(setup.events.slice(0, 3)).toEqual([
      "control_listen",
      "proxy_listen",
      'stdout:{"event":"privacy_proxy_ready","port":3128}',
    ]);
    expect(setup.proxyFactory).toHaveBeenCalledWith(expect.objectContaining({
      host: "0.0.0.0",
      port: 3128,
      dnsObserver: expect.objectContaining({
        beginResolution: expect.any(Function),
        completeResolution: expect.any(Function),
      }),
    }));
    expect(serverOptions?.setContext).toEqual(expect.any(Function));
    expect(serverOptions?.readFacts).toEqual(expect.any(Function));

    await serverOptions?.setContext({
      protocolVersion: 1,
      kind: "set_context",
      analysisId: ENV.DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID,
      runId: ENV.DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID,
      requestId: ENV.DS_PUBLIC_AUDIT_CAPTURE_DNS_REQUEST_ID,
      branch: "reject",
      phase: "before_consent",
      checkpoint: "initial",
      contextSequence: 1,
    });
    const observer = setup.proxyFactory.mock.calls[0]?.[0].dnsObserver;
    for (let index = 0; index < 240; index += 1) {
      const attempt = observer?.beginResolution("lookup.example.net");
      expect(attempt).not.toBeNull();
      observer?.completeResolution(attempt!, {
        hostname: "lookup.example.net",
        status: "resolved",
        aRecordCount: 1,
        aaaaRecordCount: 0,
        addressClass: "all_public",
        authorization: "authorized",
      });
    }
    expect(observer?.beginResolution("lookup.example.net")).toBeNull();
    expect(serverOptions?.readFacts({
      protocolVersion: 1,
      kind: "read_dns_facts",
      analysisId: ENV.DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID,
      runId: ENV.DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID,
      requestId: ENV.DS_PUBLIC_AUDIT_CAPTURE_DNS_REQUEST_ID,
    })).toMatchObject({ status: "incomplete", causeCode: "dns_observation_limit_exceeded", attemptsConsumed: 240 });

    await running.close();

    expect(setup.events.slice(-3)).toEqual([
      "proxy_close",
      "control_close",
      'stdout:{"event":"privacy_proxy_stats","activeConnections":0,"openedConnections":2,"receivedBytes":123,"budgetExceeded":false}',
    ]);
  });

  it("keeps DNS observation disabled when the explicit flag is zero", async () => {
    const setup = dependencies();
    const running = await startPrivacyEgressProxyEntrypointV1({ ...ENV, DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED: "0" }, setup.dependencies);

    expect(setup.controlFactory).not.toHaveBeenCalled();
    expect(setup.proxyFactory).toHaveBeenCalledWith({
      host: "0.0.0.0", port: 3128, maxReceivedBytes: PRIVACY_BROWSER_BUDGET.receivedBytes,
    });
    await running.close();
  });

  it("starts the isolated Luna recheck control only with an explicit run identity", async () => {
    const setup = dependencies();
    const environment = {
      DS_PUBLIC_AUDIT_LUNA_RECHECK_ENABLED: "1",
      DS_PUBLIC_AUDIT_LUNA_RECHECK_ANALYSIS_ID: "11111111-1111-4111-8111-111111111111",
      DS_PUBLIC_AUDIT_LUNA_RECHECK_RUN_ID: "22222222-2222-4222-8222-222222222222",
      DS_PUBLIC_AUDIT_LUNA_RECHECK_REQUEST_ID: "33333333-3333-4333-8333-333333333333",
    };
    const running = await startPrivacyEgressProxyEntrypointV1(environment, setup.dependencies);

    expect(setup.recheckControlFactory).toHaveBeenCalledOnce();
    expect(setup.recheckControlFactory.mock.calls[0]?.[0]).toMatchObject({
      identity: {
        analysisId: environment.DS_PUBLIC_AUDIT_LUNA_RECHECK_ANALYSIS_ID,
        runId: environment.DS_PUBLIC_AUDIT_LUNA_RECHECK_RUN_ID,
        requestId: environment.DS_PUBLIC_AUDIT_LUNA_RECHECK_REQUEST_ID,
      },
      execute: expect.any(Function),
    });
    await running.close();
    expect(setup.events).toContain("recheck_control_close");
  });

  it.each([
    ["invalid enable value", { DS_PUBLIC_AUDIT_LUNA_RECHECK_ENABLED: "yes" }],
    ["missing run identity", { DS_PUBLIC_AUDIT_LUNA_RECHECK_ENABLED: "1" }],
    ["duplicate identities", {
      DS_PUBLIC_AUDIT_LUNA_RECHECK_ENABLED: "1",
      DS_PUBLIC_AUDIT_LUNA_RECHECK_ANALYSIS_ID: "11111111-1111-4111-8111-111111111111",
      DS_PUBLIC_AUDIT_LUNA_RECHECK_RUN_ID: "11111111-1111-4111-8111-111111111111",
      DS_PUBLIC_AUDIT_LUNA_RECHECK_REQUEST_ID: "33333333-3333-4333-8333-333333333333",
    }],
  ])("rejects invalid Luna recheck config (%s) before startup", async (_label, recheckEnvironment) => {
    const setup = dependencies();

    await expect(startPrivacyEgressProxyEntrypointV1(recheckEnvironment, setup.dependencies))
      .rejects.toThrow("privacy_proxy_public_recheck_config_invalid");

    expect(setup.recheckControlFactory).not.toHaveBeenCalled();
    expect(setup.proxyFactory).not.toHaveBeenCalled();
  });

  it.each([
    ["missing IDs", { ...ENV, DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID: undefined }],
    ["invalid branch", { ...ENV, DS_PUBLIC_AUDIT_CAPTURE_DNS_BRANCH: "accept" }],
    ["invalid attempt count", { ...ENV, DS_PUBLIC_AUDIT_CAPTURE_DNS_MAX_ATTEMPTS: "301" }],
    ["duplicate IDs", { ...ENV, DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID: ENV.DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID }],
    ["invalid enable value", { ...ENV, DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED: "yes" }],
  ])("rejects %s without creating either server", async (_label, environment) => {
    const setup = dependencies();

    await expect(startPrivacyEgressProxyEntrypointV1(environment, setup.dependencies))
      .rejects.toThrow("privacy_proxy_public_capture_config_invalid");

    expect(setup.controlFactory).not.toHaveBeenCalled();
    expect(setup.proxyFactory).not.toHaveBeenCalled();
    expect(setup.stdout).not.toHaveBeenCalled();
  });

  it("cleans up control server if proxy binding fails, without emitting readiness", async () => {
    const setup = dependencies();
    setup.proxyFactory.mockReturnValueOnce({
      listen: vi.fn(async () => { throw new Error("listen_failed"); }),
      close: vi.fn(async () => { setup.events.push("proxy_close"); }),
      stats: vi.fn(() => ({ activeConnections: 0, openedConnections: 0, receivedBytes: 0, budgetExceeded: false })),
    });

    await expect(startPrivacyEgressProxyEntrypointV1(ENV, setup.dependencies)).rejects.toThrow("privacy_proxy_start_failed");

    expect(setup.events).toContain("control_close");
    expect(setup.stdout).not.toHaveBeenCalled();
  });
});
