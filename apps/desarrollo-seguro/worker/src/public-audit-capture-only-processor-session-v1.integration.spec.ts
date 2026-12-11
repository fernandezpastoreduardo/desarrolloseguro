import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
import { runPublicAuditCaptureBridgeClientV1 } from "./public-audit-capture-bridge-client-v1.js";
import { openPublicAuditCaptureOnlyProcessorSessionV1 } from "./public-audit-capture-only-processor-session-v1.js";
import type { PublicAuditCaptureSessionResultV1 } from "./public-audit-capture-session-facts-v1.js";
import { startRuntimeCoordinator } from "./runtime-coordinator-entrypoint.js";

const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174030";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174031";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174032";
const HOSTNAME = "example.org";
const TARGET_URL = "https://example.org/privacy";
const IMAGE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);

describe("public audit capture-only processor session socket integration", () => {
  let directory: string | undefined;
  let closeCoordinator: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await closeCoordinator?.();
    closeCoordinator = undefined;
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it("returns the correlated aggregate only after cleanup of ordered reject and accept-withdraw captures", async () => {
    directory = await mkdtemp(join(tmpdir(), "ds-capture-processor-flow-"));
    const uid = process.getuid?.() ?? 0;
    const gid = process.getgid?.() ?? 0;
    const bridgeSocket = join(directory, "bridge.sock");
    const captureOnlySocket = join(directory, "capture-only.sock");
    const coordinatorDirectory = await stat(directory);
    const cleanupStarted = [deferred(), deferred()];
    const releaseCleanup = [deferred(), deferred()];
    const driverInputs: Array<{ analysisId: string; runId: string; requestId: string; targetUrl: string }> = [];
    const closeOrder: string[] = [];
    const actionOrder: string[] = [];
    let observedAt = Date.parse("2026-01-01T00:00:00.000Z");
    const coordinator = await startRuntimeCoordinator({
      DS_RUNTIME_COORDINATOR_SOCKET: join(directory, "generic.sock"),
      DS_RUNTIME_COORDINATOR_UID: String(uid),
      DS_RUNTIME_COORDINATOR_GID: String(gid),
      DS_RUNTIME_EXECUTOR_IMAGE: "development-security-executor:local",
      DS_RUNTIME_BROKER_IMAGE: "development-security-egress-broker:local",
      DS_RUNTIME_PRIVACY_BROWSER_IMAGE: "development-security-privacy-browser:local",
      DS_RUNTIME_PRIVACY_EGRESS_IMAGE: "development-security-privacy-egress:local",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: bridgeSocket,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: String(uid),
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: String(gid),
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: captureOnlySocket,
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: String(uid),
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: String(gid),
    }, {
      createRunner: () => ({ execute: vi.fn(async () => { throw new Error("legacy_path_unused"); }) }),
      listen: vi.fn(async () => ({ close: vi.fn(async () => undefined) })),
      authorizeCaptureHostname: async () => undefined,
      now: () => observedAt++,
      openCaptureSessionDriver: async (input) => {
        driverInputs.push({
          analysisId: input.analysisId,
          runId: input.runId,
          requestId: input.requestId,
          targetUrl: input.targetUrl,
        });
        const index = driverInputs.length - 1;
        return fixtureDriver(index === 0 ? "reject" : "accept_withdraw", actionOrder, async () => {
          closeOrder.push(index === 0 ? "reject" : "accept_withdraw");
          cleanupStarted[index]!.resolve();
          await releaseCleanup[index]!.promise;
        });
      },
    });
    closeCoordinator = coordinator.close;

    const session = await openPublicAuditCaptureOnlyProcessorSessionV1({
      socketPath: captureOnlySocket,
      expectedSocketUid: uid,
      expectedSocketGid: coordinatorDirectory.gid,
      runBridgeAnalysis: async ({ analysisId, runId, requestId, hostname, targetUrl, signal, timeoutMs, byteBudget }) => {
        expect({ analysisId, runId, requestId, hostname, targetUrl }).toEqual({
          analysisId: ANALYSIS_ID,
          runId: RUN_ID,
          requestId: REQUEST_ID,
          hostname: HOSTNAME,
          targetUrl: TARGET_URL,
        });
        for (const scenario of ["reject", "accept_withdraw"] as const) {
          const result = await runPublicAuditCaptureBridgeClientV1({
            socketPath: bridgeSocket,
            expectedSocketUid: uid,
            expectedSocketGid: coordinatorDirectory.gid,
            analysisId,
            runId,
            requestId,
            hostname,
            targetUrl,
            scenario,
            signal,
            byteBudget,
            timeoutMs,
            onSnapshot: async (snapshot) => {
              expect(snapshot.requestId).toBe(requestId);
              if (scenario === "reject") {
                return snapshot.turnId === 1 ? {
                  protocolVersion: 1,
                  kind: "reject",
                  requestId: snapshot.requestId,
                  turnId: 1,
                  snapshotId: snapshot.snapshotId,
                  phase: "before_consent",
                  selection: { intent: "reject_all", role: "button", label: "Reject all", nodeIndex: 0 },
                } : { kind: "close" };
              }
              if (snapshot.phase === "before_consent") return {
                protocolVersion: 1,
                kind: "accept",
                requestId: snapshot.requestId,
                turnId: snapshot.turnId,
                snapshotId: snapshot.snapshotId,
                phase: "before_consent",
                selection: { intent: "accept_all", role: "button", label: "Accept all", nodeIndex: 0 },
              };
              if (snapshot.phase === "accepted" && snapshot.turnId === 2) return {
                protocolVersion: 1, kind: "reload_after_accept", requestId: snapshot.requestId,
                turnId: 2, snapshotId: snapshot.snapshotId, phase: "accepted",
              };
              if (snapshot.phase === "accepted" && snapshot.turnId === 3) return {
                protocolVersion: 1, kind: "withdraw", requestId: snapshot.requestId,
                turnId: 3, snapshotId: snapshot.snapshotId, phase: "accepted",
                selection: { intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0 },
              };
              if (snapshot.phase === "after_withdrawal" && snapshot.turnId === 4) return {
                protocolVersion: 1, kind: "reload_after_withdrawal", requestId: snapshot.requestId,
                turnId: 4, snapshotId: snapshot.snapshotId, phase: "after_withdrawal",
              };
              return { kind: "close" };
            },
          });
          expect(result).toEqual({ status: "closed" });
        }
        return {
          analysisId,
          status: "incomplete",
          scenarios: {
            reject: { scenario: "reject", status: "incomplete", causeCode: "capture_observation_incomplete" },
            accept_withdraw: { scenario: "accept_withdraw", status: "incomplete", causeCode: "capture_observation_incomplete" },
          },
          bytesUsed: byteBudget.bytesUsed,
        };
      },
    }, {
      analysisId: ANALYSIS_ID,
      runId: RUN_ID,
      requestId: REQUEST_ID,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      target: { hostname: HOSTNAME, finalHostname: HOSTNAME, redirectChain: [] },
      signal: new AbortController().signal,
      onProgress: vi.fn(),
    });

    const ready = await session.waitUntilReady(new AbortController().signal);
    expect(ready).toEqual({ analysisId: ANALYSIS_ID, requestId: REQUEST_ID });
    let finishSettled = false;
    const finishPromise = session.finish(new AbortController().signal).finally(() => { finishSettled = true; });

    await cleanupStarted[0]!.promise;
    expect(closeOrder).toEqual(["reject"]);
    expect(finishSettled).toBe(false);
    releaseCleanup[0]!.resolve();

    await cleanupStarted[1]!.promise;
    expect(closeOrder).toEqual(["reject", "accept_withdraw"]);
    expect(finishSettled).toBe(false);
    releaseCleanup[1]!.resolve();

    const result = await finishPromise as PublicAuditCaptureSessionResultV1;
    expect(driverInputs).toEqual([
      { analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, targetUrl: TARGET_URL },
      { analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, targetUrl: TARGET_URL },
    ]);
    expect(result.analysisId).toBe(ANALYSIS_ID);
    expect(result.runId).toBe(RUN_ID);
    expect(result.requestId).toBe(REQUEST_ID);
    expect(result.requestedHostname).toBe(HOSTNAME);
    expect(result.deterministicFacts.phases).toHaveLength(4);
    expect(result.captureComplete).toBe(false);
    expect(closeOrder).toEqual(["reject", "accept_withdraw"]);
    expect(actionOrder).toEqual(["reject", "accept", "reload_after_accept", "withdraw", "reload_after_withdrawal"]);
    await session.close();
  });
});

function fixtureDriver(
  scenario: "reject" | "accept_withdraw",
  actionOrder: string[],
  close: () => Promise<void>,
): PublicAuditCaptureSessionDriverV1 {
  const requestId = REQUEST_ID;
  const snapshot = (turnId: 1 | 2 | 3 | 4 | 5, phase: PublicAuditCaptureSessionSnapshotV1["phase"]): PublicAuditCaptureSessionSnapshotV1 => ({
    protocolVersion: 1,
    kind: "snapshot",
    requestId,
    turnId,
    snapshotId: `123e4567-e89b-42d3-a456-4266141741${String(turnId).padStart(2, "0")}`,
    phase,
    navigation: {
      status: "complete", causeCode: null, hostname: HOSTNAME, finalHostname: HOSTNAME, redirectChain: [],
      timeline: { events: [], complete: true, causeCode: null },
    },
    consentUi: {
      status: "complete", causeCode: null, phase, viewport: { width: 1280, height: 800 },
      screenshotBase64: IMAGE.toString("base64"),
      nodes: [{ role: "button", text: phase === "before_consent"
        ? scenario === "reject" ? "Reject all" : "Accept all"
        : "Withdraw consent", states: { disabled: false } }],
    },
  });
  return {
    navigate: vi.fn(async () => snapshot(1, "before_consent")),
    reject: vi.fn(async () => { actionOrder.push("reject"); return { status: "applied" as const, phase: "rejected" as const, causeCode: null }; }),
    accept: vi.fn(async () => { actionOrder.push("accept"); return { status: "applied" as const, phase: "accepted" as const, causeCode: null }; }),
    setRejectedPhase: vi.fn(),
    rejectedSnapshot: vi.fn(async () => snapshot(2, "rejected")),
    setAcceptedPhase: vi.fn(),
    acceptedSnapshot: vi.fn(async () => snapshot(2, "accepted")),
    reloadAfterAccept: vi.fn(async () => { actionOrder.push("reload_after_accept"); return snapshot(3, "accepted"); }),
    withdraw: vi.fn(async () => { actionOrder.push("withdraw"); return { status: "applied" as const, causeCode: null }; }),
    setWithdrawnPhase: vi.fn(),
    withdrawnSnapshot: vi.fn(async () => snapshot(4, "after_withdrawal")),
    reloadAfterWithdrawal: vi.fn(async () => { actionOrder.push("reload_after_withdrawal"); return snapshot(5, "after_withdrawal_reload"); }),
    close: vi.fn(close),
  };
}

function deferred(): { promise: Promise<void>; resolve(): void } {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => { resolve = complete; });
  return { promise, resolve };
}
