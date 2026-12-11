import { describe, expect, it, vi } from "vitest";
import { PUBLIC_SERVICE_PROVIDER_INFO } from "@desarrolloseguro/core";
import { computeProviderCatalogVersion, type ProviderCatalogSnapshot } from "@desarrolloseguro/persistence/provider-catalog";
import type { PublicAuditCaptureDuplexProcessV1 } from "./public-audit-capture-duplex-process-v1.js";
import { publicAuditCaptureSessionWorkerRuntimeV1 } from "./public-audit-capture-session-worker-runtime-v1.js";

const configuration = {
  runId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: "https://example.org/privacy",
  dockerBinary: "/usr/bin/docker",
  dockerSocketPath: "/var/run/docker.sock",
  egressNetwork: "public-egress",
  captureImage: `registry.example/worker@sha256:${"a".repeat(64)}`,
  proxyImage: `registry.example/proxy@sha256:${"b".repeat(64)}`,
};
const baseline = {
  protocolVersion: 1,
  kind: "snapshot",
  requestId: configuration.runId,
  turnId: 1,
  snapshotId: "123e4567-e89b-42d3-a456-426614174002",
  phase: "before_consent",
  navigation: {
    status: "complete",
    causeCode: null,
    hostname: configuration.hostname,
    finalHostname: "final.example.net",
    redirectChain: [{ fromHostname: configuration.hostname, toHostname: "final.example.net", statusCode: 302 }],
    timeline: { events: [], complete: true, causeCode: null },
  },
  consentUi: {
    status: "complete",
    causeCode: null,
    phase: "before_consent",
    viewport: { width: 1440, height: 900 },
    screenshotBase64: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64"),
    nodes: [{ role: "button", text: "Reject optional cookies", states: { disabled: false } }],
  },
};
const rejectedSnapshot = {
  ...baseline,
  turnId: 2,
  snapshotId: "123e4567-e89b-42d3-a456-426614174003",
  phase: "rejected",
  consentUi: { ...baseline.consentUi, phase: "rejected" },
};
const acceptedSnapshot = {
  ...baseline,
  turnId: 2,
  snapshotId: "123e4567-e89b-42d3-a456-426614174004",
  phase: "accepted",
  consentUi: { ...baseline.consentUi, phase: "accepted" },
};
const acceptedAfterReloadSnapshot = {
  ...acceptedSnapshot,
  turnId: 3,
  snapshotId: "123e4567-e89b-42d3-a456-426614174004",
};
const googleAnalytics = PUBLIC_SERVICE_PROVIDER_INFO["google-analytics"];
if (!googleAnalytics) throw new Error("fixture_provider_missing");
const providerFacts = [{ providerId: "google-analytics", displayName: googleAnalytics.displayName }];
const providerSources: ProviderCatalogSnapshot["sources"] = [{
  providerId: "google-analytics",
  documentId: "google-analytics-service-source",
  title: "Google Analytics service documentation",
  url: googleAnalytics.serviceSourceUrl,
  status: "seeded",
  sha256: null,
  checkedAt: "2026-12-01T00:00:00.000Z",
}];
const providerCatalog: ProviderCatalogSnapshot = {
  catalogVersion: computeProviderCatalogVersion(providerFacts, [], providerSources),
  providerFacts,
  legalRules: [],
  sources: providerSources,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
};

describe("public audit capture session Worker runtime v1", () => {
  it("creates isolated resources, exposes a validated baseline, and closes without an action", async () => {
    const calls: string[][] = [];
    const duplex = createDuplex([JSON.stringify(baseline)], calls);
    const result = await publicAuditCaptureSessionWorkerRuntimeV1({
      configuration,
      signal: new AbortController().signal,
      runDocker: async (_binary, args) => {
        calls.push(args);
        return args[0] === "logs" ? '{"event":"privacy_proxy_ready"}' : "";
      },
      openDuplex: async (options) => {
        calls.push(options.args);
        return duplex;
      },
      chooseAction: async (snapshot) => {
        expect(snapshot.navigation.finalHostname).toBe("final.example.net");
        return null;
      },
    });

    expect(result).toEqual({ baseline: expect.objectContaining({ phase: "before_consent" }), action: null });
    expect(duplex.sendLine.mock.calls.map(([line]) => JSON.parse(line as string).kind)).toEqual(["start", "close"]);
    expect(JSON.parse(duplex.sendLine.mock.calls[0]?.[0] as string)).toMatchObject({
      kind: "start",
      request: { hostname: configuration.hostname, targetUrl: configuration.targetUrl },
    });
    expect(calls.some((args) => args[0] === "network" && args[1] === "create" && args.includes("--internal"))).toBe(true);
    expect(calls.some((args) => args[0] === "run" && args.includes("--network") &&
      args.includes(`development-security-public-${configuration.runId}`))).toBe(true);
    expect(calls.flat()).toContain("apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint.js");
    expect(calls.flat()).not.toContain(configuration.dockerSocketPath);
    expect(duplex.close).toHaveBeenCalledOnce();
    expect(duplex.terminate).not.toHaveBeenCalled();
    expect(calls.filter(([command]) => command === "rm").map(([command, flag, name]) => [command, flag, name]))
      .toEqual([
        ["rm", "--force", `development-security-public-capture-${configuration.runId}`],
        ["rm", "--force", `development-security-public-proxy-${configuration.runId}`],
      ]);
    expect(calls.some((args) => args[0] === "network" && args[1] === "rm" && args[2] === `development-security-public-${configuration.runId}`)).toBe(true);
  });

  it("correlates one rejection to the validated baseline and returns only a validated rejected snapshot", async () => {
    const calls: string[][] = [];
    const resultEnvelope = {
      protocolVersion: 1,
      kind: "result",
      requestId: configuration.runId,
      turnId: 2,
      status: "applied",
      phase: "rejected",
      causeCode: null,
      snapshot: rejectedSnapshot,
    };
    const duplex = createDuplex([JSON.stringify(baseline), JSON.stringify(resultEnvelope)], calls);
    const result = await publicAuditCaptureSessionWorkerRuntimeV1({
      configuration,
      runDocker: readyDocker(calls),
      openDuplex: async (options) => { calls.push(options.args); return duplex; },
      chooseAction: async () => ({ kind: "reject", selection: {
        intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 0,
      } }),
    });

    expect(result.action).toMatchObject({ status: "applied", snapshot: { phase: "rejected", turnId: 2 } });
    const command = JSON.parse(duplex.sendLine.mock.calls[1]?.[0] as string) as Record<string, unknown>;
    expect(command).toMatchObject({ kind: "reject", requestId: configuration.runId, turnId: 1,
      snapshotId: baseline.snapshotId, phase: "before_consent" });
    expect(duplex.close).toHaveBeenCalledOnce();
  });

  it("allows a caller to request one reload after the accepted snapshot", async () => {
    const calls: string[][] = [];
    const resultEnvelope = {
      protocolVersion: 1,
      kind: "result",
      requestId: configuration.runId,
      turnId: 2,
      status: "applied",
      phase: "accepted",
      causeCode: null,
      snapshot: acceptedSnapshot,
    };
    const duplex = createDuplex([
      JSON.stringify(baseline),
      JSON.stringify(resultEnvelope),
      JSON.stringify(acceptedAfterReloadSnapshot),
    ], calls);
    let decisionCount = 0;
    const result = await publicAuditCaptureSessionWorkerRuntimeV1({
      configuration,
      runDocker: readyDocker(calls),
      openDuplex: async (options) => { calls.push(options.args); return duplex; },
      chooseAction: async (snapshot) => {
        decisionCount += 1;
        return snapshot.phase === "before_consent"
          ? { kind: "accept", selection: {
            intent: "accept_all", role: "button", label: "Accept all cookies", nodeIndex: 1,
          } }
          : snapshot.turnId === 2 ? { kind: "reload_after_accept" } : null;
      },
    });

    expect(result.action).toMatchObject({ status: "applied", phase: "accepted", snapshot: { turnId: 2 } });
    expect(result.followupSnapshot).toMatchObject({ turnId: 3, phase: "accepted" });
    expect(decisionCount).toBe(3);
    expect(JSON.parse(duplex.sendLine.mock.calls[1]?.[0] as string)).toMatchObject({
      kind: "accept", requestId: configuration.runId, turnId: 1, snapshotId: baseline.snapshotId,
      phase: "before_consent", selection: { intent: "accept_all", nodeIndex: 1 },
    });
    expect(JSON.parse(duplex.sendLine.mock.calls[2]?.[0] as string)).toMatchObject({
      kind: "reload_after_accept", requestId: configuration.runId, turnId: 2, phase: "accepted",
    });
  });

  it("correlates one withdrawal to the reloaded accepted snapshot and returns only its after-action capture", async () => {
    const calls: string[][] = [];
    const acceptedResult = {
      protocolVersion: 1, kind: "result", requestId: configuration.runId, turnId: 2,
      status: "applied", phase: "accepted", causeCode: null, snapshot: acceptedSnapshot,
    };
    const afterWithdrawalSnapshot = {
      ...acceptedAfterReloadSnapshot,
      turnId: 4,
      snapshotId: "123e4567-e89b-42d3-a456-426614174006",
      phase: "after_withdrawal",
      navigation: { ...acceptedAfterReloadSnapshot.navigation,
        timeline: { events: [], complete: true, causeCode: null } },
      consentUi: { ...acceptedAfterReloadSnapshot.consentUi, phase: "after_withdrawal" },
    };
    const withdrawalResult = {
      protocolVersion: 1, kind: "result", requestId: configuration.runId, turnId: 3,
      status: "applied", phase: "after_withdrawal", causeCode: null, snapshot: afterWithdrawalSnapshot,
    };
    const duplex = createDuplex([
      JSON.stringify(baseline), JSON.stringify(acceptedResult), JSON.stringify(acceptedAfterReloadSnapshot),
      JSON.stringify(withdrawalResult),
    ], calls);
    const result = await publicAuditCaptureSessionWorkerRuntimeV1({
      configuration,
      runDocker: readyDocker(calls),
      openDuplex: async (options) => { calls.push(options.args); return duplex; },
      chooseAction: async (snapshot) => snapshot.phase === "before_consent"
        ? { kind: "accept", selection: { intent: "accept_all", role: "button", label: "Accept all cookies", nodeIndex: 1 } }
        : snapshot.turnId === 2 ? { kind: "reload_after_accept" }
          : snapshot.turnId === 3 ? { kind: "withdraw", selection: { intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 2 } }
            : null,
    });

    expect(result.withdrawal).toMatchObject({ status: "applied", phase: "after_withdrawal", snapshot: { turnId: 4 } });
    expect(duplex.sendLine.mock.calls.map(([line]) => JSON.parse(line as string).kind))
      .toEqual(["start", "accept", "reload_after_accept", "withdraw", "close"]);
    expect(JSON.parse(duplex.sendLine.mock.calls[3]?.[0] as string)).toMatchObject({
      kind: "withdraw", turnId: 3, snapshotId: acceptedAfterReloadSnapshot.snapshotId,
      phase: "accepted", selection: { intent: "withdraw", label: "Withdraw consent", nodeIndex: 2 },
    });
    expect(duplex.close).toHaveBeenCalledOnce();
  });

  it("reloads once after an applied withdrawal and exposes only the turn-five capture", async () => {
    const calls: string[][] = [];
    const acceptedResult = {
      protocolVersion: 1, kind: "result", requestId: configuration.runId, turnId: 2,
      status: "applied", phase: "accepted", causeCode: null, snapshot: acceptedSnapshot,
    };
    const afterWithdrawalSnapshot = {
      ...acceptedAfterReloadSnapshot,
      turnId: 4,
      snapshotId: "123e4567-e89b-42d3-a456-426614174006",
      phase: "after_withdrawal",
      navigation: { ...acceptedAfterReloadSnapshot.navigation,
        timeline: { events: [], complete: true, causeCode: null } },
      consentUi: { ...acceptedAfterReloadSnapshot.consentUi, phase: "after_withdrawal" },
    };
    const withdrawalResult = {
      protocolVersion: 1, kind: "result", requestId: configuration.runId, turnId: 3,
      status: "applied", phase: "after_withdrawal", causeCode: null, snapshot: afterWithdrawalSnapshot,
    };
    const afterReloadSnapshot = {
      ...afterWithdrawalSnapshot,
      turnId: 5,
      snapshotId: "123e4567-e89b-42d3-a456-426614174007",
      phase: "after_withdrawal_reload",
      consentUi: { ...afterWithdrawalSnapshot.consentUi, phase: "after_withdrawal_reload",
        nodes: [{ role: "switch", text: googleAnalytics.displayName, states: { visible: true, checked: false } }] },
    };
    const duplex = createDuplex([
      JSON.stringify(baseline), JSON.stringify(acceptedResult), JSON.stringify(acceptedAfterReloadSnapshot),
      JSON.stringify(withdrawalResult), JSON.stringify(afterReloadSnapshot),
    ], calls);
    const result = await publicAuditCaptureSessionWorkerRuntimeV1({
      configuration,
      providerCatalog,
      runDocker: readyDocker(calls),
      openDuplex: async (options) => { calls.push(options.args); return duplex; },
      chooseAction: async (snapshot) => snapshot.phase === "before_consent"
        ? { kind: "accept", selection: { intent: "accept_all", role: "button", label: "Accept all cookies", nodeIndex: 1 } }
        : snapshot.turnId === 2 ? { kind: "reload_after_accept" }
          : snapshot.turnId === 3
            ? { kind: "withdraw", selection: { intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 2 } }
            : { kind: "reload_after_withdrawal" },
    });

    expect(result.withdrawalReloadSnapshot).toMatchObject({
      requestId: configuration.runId, turnId: 5, phase: "after_withdrawal_reload",
      snapshotId: afterReloadSnapshot.snapshotId,
    });
    expect(result.withdrawalPersistence).toMatchObject({
      status: "evaluated", withdrawalPersistedAfterReload: true, causeCode: null,
      providerIds: ["google-analytics"], catalogVersion: providerCatalog.catalogVersion,
    });
    expect(duplex.sendLine.mock.calls.map(([line]) => JSON.parse(line as string).kind))
      .toEqual(["start", "accept", "reload_after_accept", "withdraw", "reload_after_withdrawal", "close"]);
    expect(JSON.parse(duplex.sendLine.mock.calls[4]?.[0] as string)).toMatchObject({
      kind: "reload_after_withdrawal", requestId: configuration.runId, turnId: 4,
      snapshotId: afterWithdrawalSnapshot.snapshotId, phase: "after_withdrawal",
    });
    expect(JSON.parse(duplex.sendLine.mock.calls[5]?.[0] as string)).toMatchObject({
      kind: "close", requestId: configuration.runId, turnId: 6,
    });
  });

  it("fails closed on an invalid baseline and still removes resources that may exist", async () => {
    const calls: string[][] = [];
    const duplex = createDuplex([JSON.stringify({ ...baseline, rawTraffic: "secret" })], calls);
    await expect(publicAuditCaptureSessionWorkerRuntimeV1({
      configuration,
      runDocker: readyDocker(calls),
      openDuplex: async (options) => { calls.push(options.args); return duplex; },
      chooseAction: async () => null,
    })).rejects.toThrow("public_audit_capture_session_event_invalid");

    expect(duplex.terminate).toHaveBeenCalledOnce();
    expect(calls.some((args) => args[0] === "rm" && args[2] === `development-security-public-capture-${configuration.runId}`)).toBe(true);
    expect(calls.some((args) => args[0] === "rm" && args[2] === `development-security-public-proxy-${configuration.runId}`)).toBe(true);
    expect(calls.some((args) => args[0] === "network" && args[1] === "rm")).toBe(true);
  });

  it("fails closed on a malformed rejection result and never returns a publishable snapshot", async () => {
    const calls: string[][] = [];
    const invalidResult = {
      protocolVersion: 1,
      kind: "result",
      requestId: configuration.runId,
      turnId: 2,
      status: "applied",
      phase: "rejected",
      causeCode: null,
      snapshot: null,
    };
    const duplex = createDuplex([JSON.stringify(baseline), JSON.stringify(invalidResult)], calls);
    await expect(publicAuditCaptureSessionWorkerRuntimeV1({
      configuration,
      runDocker: readyDocker(calls),
      openDuplex: async (options) => { calls.push(options.args); return duplex; },
      chooseAction: async () => ({ kind: "reject", selection: { intent: "reject_all", role: "button", label: "Reject optional cookies", nodeIndex: 0 } }),
    })).rejects.toThrow("public_audit_capture_session_event_invalid");

    expect(duplex.terminate).toHaveBeenCalledOnce();
    expect(calls.some((args) => args[0] === "rm" && args[2] === `development-security-public-capture-${configuration.runId}`)).toBe(true);
  });

  it("does not return a result when one resource cannot be cleaned up", async () => {
    const calls: string[][] = [];
    const duplex = createDuplex([JSON.stringify(baseline)], calls);
    const runDocker = async (_binary: string, args: string[]) => {
      calls.push(args);
      if (args[0] === "rm" && args[2] === `development-security-public-proxy-${configuration.runId}`) {
        throw new Error("docker cleanup failed");
      }
      return args[0] === "logs" ? '{"event":"privacy_proxy_ready"}' : "";
    };
    await expect(publicAuditCaptureSessionWorkerRuntimeV1({
      configuration,
      runDocker,
      openDuplex: async (options) => { calls.push(options.args); return duplex; },
      chooseAction: async () => null,
    })).rejects.toThrow("public_audit_capture_cleanup_failed");

    expect(calls.filter((args) => args[0] === "rm" && args[2] === `development-security-public-proxy-${configuration.runId}`)).toHaveLength(3);
    expect(calls.some((args) => args[0] === "network" && args[1] === "rm")).toBe(true);
  });

  it("rejects mutable image references before creating Docker resources", async () => {
    const runDocker = vi.fn(async () => "");
    await expect(publicAuditCaptureSessionWorkerRuntimeV1({
      configuration: { ...configuration, captureImage: "latest" },
      runDocker,
      chooseAction: async () => null,
    })).rejects.toThrow("public_capture_runtime_config_invalid");
    expect(runDocker).not.toHaveBeenCalled();
  });
});

function readyDocker(calls: string[][]) {
  return async (_binary: string, args: string[]) => {
    calls.push(args);
    return args[0] === "logs" ? '{"event":"privacy_proxy_ready"}' : "";
  };
}

function createDuplex(frames: string[], calls: string[][]) {
  const sendLine = vi.fn(async (line: string) => {
    calls.push(["stdin", line]);
  });
  return {
    sendLine,
    receiveLine: vi.fn(async () => {
      const frame = frames.shift();
      if (frame === undefined) throw new Error("unexpected_duplex_read");
      return frame;
    }),
    close: vi.fn(async () => undefined),
    terminate: vi.fn(async () => undefined),
  } satisfies PublicAuditCaptureDuplexProcessV1;
}
