import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicAuditCaptureBridgeByteBudgetV1 } from "./public-audit-capture-bridge-frame-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
import { runPublicAuditCaptureBridgeClientV1 } from "./public-audit-capture-bridge-client-v1.js";
import { openPublicAuditCaptureBridgeSessionAdapterV1 } from "./public-audit-capture-bridge-session-adapter-v1.js";
import { listenPublicAuditCaptureBridgeServerV1 } from "./public-audit-capture-bridge-server-v1.js";
import { PublicAuditCaptureRendezvousRegistryV1 } from "./public-audit-capture-rendezvous-registry-v1.js";

const analysisId = "123e4567-e89b-42d3-a456-426614174100";
const internalRequestId = "123e4567-e89b-42d3-a456-426614174101";
const hostname = "example.org";
const pngs = [
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]),
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 2]),
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 3]),
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 4]),
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 5]),
];

describe("public audit capture bridge session integration", () => {
  let directory: string | undefined;
  let closeServer: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await closeServer?.();
    closeServer = undefined;
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it("runs ordered reject and accept-withdraw scenarios through real transport and adapter", async () => {
    directory = await mkdtemp(join(tmpdir(), "ds-capture-bridge-flow-"));
    const socketPath = join(directory, "capture-bridge.sock");
    const directoryStat = await stat(directory);
    const { driver, snapshots } = makeDriver();
    const { driver: rejectDriver } = makeDriver();
    const drivers = [rejectDriver, driver];
    let driverIndex = 0;
    const rendezvousRegistry = registerRendezvous(hostname, 5_000);
    const adapterOpen = vi.fn(async (requestedHostname: string, signal: AbortSignal) => {
      const selectedDriver = drivers[driverIndex++];
      if (!selectedDriver) throw new Error("integration_driver_fixture_unavailable");
      return openPublicAuditCaptureBridgeSessionAdapterV1(requestedHostname, signal, async () => selectedDriver);
    });

    const coordinator = await listenPublicAuditCaptureBridgeServerV1({
      socketPath,
      socketUid: process.getuid?.() ?? 0,
      socketGid: directoryStat.gid,
      authorizeHostname: async (target) => { expect(target).toBe(hostname); },
      rendezvousRegistry,
      createSession: ({ hostname: target, signal }) => adapterOpen(target, signal),
      sessionTimeoutMs: 5_000,
    });
    closeServer = coordinator.close;

    const sharedByteBudget = createPublicAuditCaptureBridgeByteBudgetV1();
    const bridgeIds: Array<{ scenario: string; analysisId: string; runId: string; requestId: string; snapshotId: string }> = [];
    await expect(runPublicAuditCaptureBridgeClientV1({
      socketPath,
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: directoryStat.gid,
      analysisId,
      hostname,
      scenario: "reject",
      signal: new AbortController().signal,
      byteBudget: sharedByteBudget,
      timeoutMs: 5_000,
      onSnapshot: async (snapshot) => {
        bridgeIds.push({ scenario: "reject", analysisId: snapshot.analysisId, runId: snapshot.runId,
          requestId: snapshot.requestId, snapshotId: snapshot.snapshotId });
        return snapshot.turnId === 1 ? {
          protocolVersion: 1, kind: "reject", requestId: snapshot.requestId, turnId: 1,
          snapshotId: snapshot.snapshotId, phase: "before_consent",
          selection: { intent: "reject_all", role: "button", label: "Reject all", nodeIndex: 0 },
        } : { kind: "close" };
      },
    })).resolves.toEqual({ status: "closed" });
    // The client resolves only after its reader observes the server FIN; the next branch connects immediately.
    const byteCountAfterReject = sharedByteBudget.bytesUsed;

    const observed: Array<{ phase: string; turnId: number; imageHash: string; snapshotKeys: string[] }> = [];
    // This callback simulates the worker's bounded Luna decision adapter; it never calls OpenAI.
    const result = await runPublicAuditCaptureBridgeClientV1({
      socketPath,
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: directoryStat.gid,
      analysisId,
      hostname,
      scenario: "accept_withdraw",
      signal: new AbortController().signal,
      byteBudget: sharedByteBudget,
      timeoutMs: 5_000,
      onSnapshot: async (snapshot, image) => {
        bridgeIds.push({ scenario: "accept_withdraw", analysisId: snapshot.analysisId, runId: snapshot.runId,
          requestId: snapshot.requestId, snapshotId: snapshot.snapshotId });
        observed.push({
          phase: snapshot.phase,
          turnId: snapshot.turnId,
          imageHash: createHash("sha256").update(image).digest("hex"),
          snapshotKeys: Object.keys(snapshot).sort(),
        });
        expect(snapshot).not.toHaveProperty("navigation");
        expect(snapshot).not.toHaveProperty("hostname");
        expect(snapshot.nodes).toEqual(snapshots[snapshot.turnId - 1]!.consentUi.nodes);

        if (snapshot.phase === "before_consent") return {
          protocolVersion: 1, kind: "accept", requestId: snapshot.requestId, turnId: snapshot.turnId,
          snapshotId: snapshot.snapshotId, phase: "before_consent",
          selection: { intent: "accept_all", role: "button", label: "Accept all", nodeIndex: 0 },
        };
        if (snapshot.phase === "accepted" && snapshot.turnId === 2) return {
          protocolVersion: 1, kind: "reload_after_accept", requestId: snapshot.requestId, turnId: 2,
          snapshotId: snapshot.snapshotId, phase: "accepted",
        };
        if (snapshot.phase === "accepted" && snapshot.turnId === 3) return {
          protocolVersion: 1, kind: "withdraw", requestId: snapshot.requestId, turnId: 3,
          snapshotId: snapshot.snapshotId, phase: "accepted",
          selection: { intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0 },
        };
        if (snapshot.phase === "after_withdrawal" && snapshot.turnId === 4) return {
          protocolVersion: 1, kind: "reload_after_withdrawal", requestId: snapshot.requestId, turnId: 4,
          snapshotId: snapshot.snapshotId, phase: "after_withdrawal",
        };
        return { kind: "close" };
      },
    });

    expect(result).toEqual({ status: "closed" });
    expect(observed.map(({ phase, turnId }) => ({ phase, turnId }))).toEqual([
      { phase: "before_consent", turnId: 1 },
      { phase: "accepted", turnId: 2 },
      { phase: "accepted", turnId: 3 },
      { phase: "after_withdrawal", turnId: 4 },
      { phase: "after_withdrawal_reload", turnId: 5 },
    ]);
    expect(observed.map(({ imageHash }) => imageHash)).toEqual(
      pngs.map((image) => createHash("sha256").update(image).digest("hex")),
    );
    expect(observed.every(({ snapshotKeys }) => !snapshotKeys.includes("navigation"))).toBe(true);
    expect(bridgeIds.every(({ analysisId: id }) => id === analysisId)).toBe(true);
    expect(new Set(bridgeIds.map(({ runId }) => runId)).size).toBe(2);
    expect(new Set(bridgeIds.map(({ requestId }) => requestId)).size).toBe(2);
    expect(new Set(bridgeIds.map(({ snapshotId }) => snapshotId)).size).toBe(7);
    expect(sharedByteBudget.bytesUsed).toBeGreaterThan(byteCountAfterReject);
    expect(adapterOpen).toHaveBeenCalledTimes(2);
    expect(adapterOpen).toHaveBeenNthCalledWith(1, hostname, expect.any(AbortSignal));
    expect(adapterOpen).toHaveBeenNthCalledWith(2, hostname, expect.any(AbortSignal));

    expect(rejectDriver.reject).toHaveBeenCalledOnce();
    expect(rejectDriver.close).toHaveBeenCalledOnce();
    expect(driver.accept).toHaveBeenCalledWith(
      { intent: "accept_all", role: "button", label: "Accept all", nodeIndex: 0 }, snapshots[0]!.consentUi,
    );
    expect(driver.setAcceptedPhase).toHaveBeenCalledOnce();
    expect(driver.reloadAfterAccept).toHaveBeenCalledOnce();
    expect(driver.withdraw).toHaveBeenCalledWith(
      { intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0 }, snapshots[2]!.consentUi,
    );
    expect(driver.setWithdrawnPhase).toHaveBeenCalledOnce();
    expect(driver.reloadAfterWithdrawal).toHaveBeenCalledOnce();
    expect(driver.close).toHaveBeenCalledOnce();

    await coordinator.close();
    closeServer = undefined;
    await expect(lstat(socketPath)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("terminates on not-applied consent and closes the driver without advancing the capture", async () => {
    directory = await mkdtemp(join(tmpdir(), "ds-capture-bridge-stop-"));
    const socketPath = join(directory, "capture-bridge.sock");
    const directoryStat = await stat(directory);
    const { driver } = makeDriver();
    driver.reject = vi.fn(async () => ({ status: "not_applied" as const, phase: "before_consent" as const, causeCode: "consent_control_not_actionable" as const }));
    const rendezvousRegistry = registerRendezvous(hostname, 5_000);
    const coordinator = await listenPublicAuditCaptureBridgeServerV1({
      socketPath,
      socketUid: process.getuid?.() ?? 0,
      socketGid: directoryStat.gid,
      authorizeHostname: async () => undefined,
      rendezvousRegistry,
      createSession: ({ hostname: target, signal }) => openPublicAuditCaptureBridgeSessionAdapterV1(target, signal, async () => driver),
      sessionTimeoutMs: 5_000,
    });
    closeServer = coordinator.close;
    let snapshotCount = 0;

    await expect(runPublicAuditCaptureBridgeClientV1({
      socketPath,
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: directoryStat.gid,
      analysisId,
      hostname,
      scenario: "reject",
      signal: new AbortController().signal,
      timeoutMs: 5_000,
      onSnapshot: async (snapshot) => {
        snapshotCount += 1;
        return {
          protocolVersion: 1, kind: "reject", requestId: snapshot.requestId, turnId: 1,
          snapshotId: snapshot.snapshotId, phase: "before_consent",
          selection: { intent: "reject_all", role: "button", label: "Reject all", nodeIndex: 0 },
        };
      },
    })).resolves.toEqual({ status: "not_applied", causeCode: "consent_control_not_actionable" });

    expect(snapshotCount).toBe(1);
    expect(driver.reject).toHaveBeenCalledOnce();
    expect(driver.rejectedSnapshot).not.toHaveBeenCalled();
    expect(driver.close).toHaveBeenCalledOnce();
  });
});

function registerRendezvous(targetHostname: string, deadlineMs: number): PublicAuditCaptureRendezvousRegistryV1 {
  const registry = new PublicAuditCaptureRendezvousRegistryV1();
  const registration = registry.register({
    analysisId,
    hostname: targetHostname,
    genericRequestId: randomUUID(),
    signal: new AbortController().signal,
    deadlineAt: Date.now() + deadlineMs,
  });
  if (!registration) throw new Error("integration_rendezvous_unavailable");
  registration.markGenericTerminal();
  return registry;
}

function makeDriver(): { driver: PublicAuditCaptureSessionDriverV1; snapshots: PublicAuditCaptureSessionSnapshotV1[] } {
  const snapshots = [
    makeSnapshot(1, "before_consent", 0),
    makeSnapshot(2, "accepted", 1),
    makeSnapshot(3, "accepted", 2),
    makeSnapshot(4, "after_withdrawal", 3),
    makeSnapshot(5, "after_withdrawal_reload", 4),
  ];
  const driver: PublicAuditCaptureSessionDriverV1 = {
    navigate: vi.fn(async () => snapshots[0]!),
    reject: vi.fn(async () => ({ status: "applied" as const, phase: "rejected" as const, causeCode: null })),
    accept: vi.fn(async () => ({ status: "applied" as const, phase: "accepted" as const, causeCode: null })),
    setRejectedPhase: vi.fn(),
    rejectedSnapshot: vi.fn(async () => makeSnapshot(2, "rejected", 1)),
    setAcceptedPhase: vi.fn(),
    acceptedSnapshot: vi.fn(async () => snapshots[1]!),
    reloadAfterAccept: vi.fn(async () => snapshots[2]!),
    withdraw: vi.fn(async () => ({ status: "applied" as const, causeCode: null })),
    setWithdrawnPhase: vi.fn(),
    withdrawnSnapshot: vi.fn(async () => snapshots[3]!),
    reloadAfterWithdrawal: vi.fn(async () => snapshots[4]!),
    close: vi.fn(async () => undefined),
  };
  return { driver, snapshots };
}

function makeSnapshot(
  turnId: 1 | 2 | 3 | 4 | 5,
  phase: PublicAuditCaptureSessionSnapshotV1["phase"],
  index: number,
): PublicAuditCaptureSessionSnapshotV1 {
  const image = pngs[index]!;
  return {
    protocolVersion: 1,
    kind: "snapshot",
    requestId: internalRequestId,
    turnId,
    snapshotId: `123e4567-e89b-42d3-a456-42661417411${index}`,
    phase,
    navigation: {
      status: "complete",
      causeCode: null,
      hostname,
      finalHostname: hostname,
      redirectChain: [],
      timeline: { events: [], complete: true, causeCode: null },
    },
    consentUi: {
      status: "complete",
      causeCode: null,
      phase,
      viewport: { width: 1280, height: 800 },
      screenshotBase64: image.toString("base64"),
      nodes: [{ role: "button", text: phase === "before_consent" ? "Accept all" : "Withdraw consent", states: { disabled: false } }],
    },
  };
}
