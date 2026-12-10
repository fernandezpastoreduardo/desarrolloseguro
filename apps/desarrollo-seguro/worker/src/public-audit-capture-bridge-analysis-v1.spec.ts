import { describe, expect, it, vi } from "vitest";
import type {
  PublicAuditCaptureBridgeDecisionV1,
  PublicAuditCaptureBridgeScenarioV1,
  PublicAuditCaptureBridgeSnapshotV1,
} from "./public-audit-capture-bridge-protocol-v1.js";
import {
  runPublicAuditCaptureBridgeAnalysisV1,
  type PublicAuditCaptureBridgeAnalysisOptionsV1,
  type PublicAuditCaptureBridgeAnalysisSessionOptionsV1,
} from "./public-audit-capture-bridge-analysis-v1.js";

const analysisId = "123e4567-e89b-42d3-a456-426614174000";
const snapshotIds = [
  "123e4567-e89b-42d3-a456-426614174001",
  "123e4567-e89b-42d3-a456-426614174002",
  "123e4567-e89b-42d3-a456-426614174003",
  "123e4567-e89b-42d3-a456-426614174004",
  "123e4567-e89b-42d3-a456-426614174005",
];
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function makeSnapshot(
  scenario: PublicAuditCaptureBridgeScenarioV1,
  phase: PublicAuditCaptureBridgeSnapshotV1["phase"],
  turnId: PublicAuditCaptureBridgeSnapshotV1["turnId"],
  index: number,
): PublicAuditCaptureBridgeSnapshotV1 {
  return {
    protocolVersion: 1,
    kind: "snapshot",
    analysisId,
    runId: scenario === "reject" ? "123e4567-e89b-42d3-a456-426614174010" : "123e4567-e89b-42d3-a456-426614174020",
    requestId: scenario === "reject" ? "123e4567-e89b-42d3-a456-426614174011" : "123e4567-e89b-42d3-a456-426614174021",
    turnId,
    snapshotId: snapshotIds[index]!,
    phase,
    viewport: { width: 1280, height: 800 },
    nodes: [],
    screenshotBytes: png.byteLength,
    screenshotSha256: "a".repeat(64),
  };
}

function makeOptions(
  runSession: NonNullable<PublicAuditCaptureBridgeAnalysisOptionsV1["runSession"]>,
  onSnapshot: PublicAuditCaptureBridgeAnalysisOptionsV1["onSnapshot"] = async () => ({ kind: "close" }),
): PublicAuditCaptureBridgeAnalysisOptionsV1 {
  return {
    socketPath: "/run/development-security/public-capture.sock",
    expectedSocketUid: 0,
    expectedSocketGid: 1000,
    analysisId,
    hostname: "example.org",
    signal: new AbortController().signal,
    onSnapshot,
    runSession,
  };
}

function command(kind: "reject" | "accept" | "withdraw", snapshot: PublicAuditCaptureBridgeSnapshotV1): PublicAuditCaptureBridgeDecisionV1["command"] {
  const envelope = {
    protocolVersion: 1 as const,
    requestId: snapshot.requestId,
    turnId: snapshot.turnId,
    snapshotId: snapshot.snapshotId,
    phase: snapshot.phase,
  };
  if (kind === "reject") return { ...envelope, kind, phase: "before_consent", selection: {
    intent: "reject_all", role: "button", label: "Reject optional cookies", nodeIndex: 0,
  } };
  if (kind === "accept") return { ...envelope, kind, phase: "before_consent", selection: {
    intent: "accept_all", role: "button", label: "Accept all", nodeIndex: 0,
  } };
  return { ...envelope, kind, turnId: 3, phase: "accepted", selection: {
    intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0,
  } };
}

async function completeSession(options: PublicAuditCaptureBridgeAnalysisSessionOptionsV1): Promise<{ status: "closed" }> {
  options.byteBudget.charge(10);
  const before = makeSnapshot(options.scenario, "before_consent", 1, 0);
  const first = await options.onSnapshot(before, png, options.signal) as { kind: string };
  if (options.scenario === "reject") {
    if (first.kind !== "reject") throw new Error("fixture_reject_command_wrong");
    const rejected = makeSnapshot(options.scenario, "rejected", 2, 1);
    expect(await options.onSnapshot(rejected, png, options.signal)).toEqual({ kind: "close" });
    return { status: "closed" };
  }
  if (first.kind !== "accept") throw new Error("fixture_accept_command_wrong");
  const accepted = makeSnapshot(options.scenario, "accepted", 2, 1);
  await expect(options.onSnapshot(accepted, png, options.signal)).resolves.toMatchObject({ kind: "reload_after_accept" });
  const acceptedReload = makeSnapshot(options.scenario, "accepted", 3, 2);
  const withdraw = await options.onSnapshot(acceptedReload, png, options.signal) as { kind: string };
  if (withdraw.kind !== "withdraw") throw new Error("fixture_withdraw_command_wrong");
  const withdrawn = makeSnapshot(options.scenario, "after_withdrawal", 4, 3);
  await expect(options.onSnapshot(withdrawn, png, options.signal)).resolves.toMatchObject({ kind: "reload_after_withdrawal" });
  const withdrawalReload = makeSnapshot(options.scenario, "after_withdrawal_reload", 5, 4);
  expect(await options.onSnapshot(withdrawalReload, png, options.signal)).toEqual({ kind: "close" });
  return { status: "closed" };
}

describe("public audit capture bridge analysis v1", () => {
  it("runs rejection then acceptance and withdrawal with one byte budget", async () => {
    const runSession = vi.fn(completeSession);
    const onSnapshot = vi.fn(async (scenario: PublicAuditCaptureBridgeScenarioV1, snapshot: PublicAuditCaptureBridgeSnapshotV1) => {
      if (scenario === "reject") return command("reject", snapshot);
      if (snapshot.phase === "before_consent") return command("accept", snapshot);
      if (snapshot.phase === "accepted" && snapshot.turnId === 3) return command("withdraw", snapshot);
      return { kind: "close" };
    });

    const result = await runPublicAuditCaptureBridgeAnalysisV1(makeOptions(runSession, onSnapshot));

    expect(result).toMatchObject({
      analysisId,
      status: "complete",
      scenarios: {
        reject: { scenario: "reject", status: "complete", causeCode: null },
        accept_withdraw: { scenario: "accept_withdraw", status: "complete", causeCode: null },
      },
      bytesUsed: 20,
    });
    expect(runSession).toHaveBeenCalledTimes(2);
    expect(runSession.mock.calls[0]?.[0].scenario).toBe("reject");
    expect(runSession.mock.calls[1]?.[0].scenario).toBe("accept_withdraw");
    expect(runSession.mock.calls[0]?.[0].byteBudget).toBe(runSession.mock.calls[1]?.[0].byteBudget);
    expect(onSnapshot.mock.calls.map(([scenario]) => scenario)).toEqual([
      "reject", "accept_withdraw", "accept_withdraw",
    ]);
  });

  it("keeps an early rejection failure incomplete and still runs acceptance/withdrawal", async () => {
    const runSession = vi.fn(async (session: PublicAuditCaptureBridgeAnalysisSessionOptionsV1) => {
      if (session.scenario === "reject") {
        session.byteBudget.charge(5);
        await session.onSnapshot(makeSnapshot("reject", "before_consent", 1, 0), png, session.signal);
        return { status: "not_applied" as const, causeCode: "consent_control_not_actionable" };
      }
      return completeSession(session);
    });
    const onSnapshot = vi.fn(async (scenario: PublicAuditCaptureBridgeScenarioV1, snapshot: PublicAuditCaptureBridgeSnapshotV1) => {
      if (scenario === "reject") return command("reject", snapshot);
      if (snapshot.phase === "before_consent") return command("accept", snapshot);
      if (snapshot.phase === "accepted" && snapshot.turnId === 3) return command("withdraw", snapshot);
      return { kind: "close" };
    });

    const result = await runPublicAuditCaptureBridgeAnalysisV1(makeOptions(runSession, onSnapshot));

    expect(result.status).toBe("incomplete");
    expect(result.scenarios.reject).toEqual({
      scenario: "reject", status: "incomplete", causeCode: "consent_control_not_actionable",
    });
    expect(result.scenarios.accept_withdraw.status).toBe("complete");
    expect(runSession).toHaveBeenCalledTimes(2);
  });

  it("continues after an early close and marks the rejection branch incomplete", async () => {
    const runSession = vi.fn(async (session: PublicAuditCaptureBridgeAnalysisSessionOptionsV1) => {
      if (session.scenario === "reject") {
        const baseline = makeSnapshot("reject", "before_consent", 1, 0);
        expect(await session.onSnapshot(baseline, png, session.signal)).toEqual({ kind: "close" });
        return { status: "closed" as const };
      }
      return completeSession(session);
    });
    const onSnapshot = vi.fn(async (scenario: PublicAuditCaptureBridgeScenarioV1, snapshot: PublicAuditCaptureBridgeSnapshotV1) => {
      if (scenario === "reject") return { kind: "close" };
      if (snapshot.phase === "before_consent") return command("accept", snapshot);
      if (snapshot.phase === "accepted" && snapshot.turnId === 3) return command("withdraw", snapshot);
      return { kind: "close" };
    });

    const result = await runPublicAuditCaptureBridgeAnalysisV1(makeOptions(runSession, onSnapshot));

    expect(result.scenarios.reject).toEqual({ scenario: "reject", status: "incomplete", causeCode: "capture_observation_incomplete" });
    expect(result.scenarios.accept_withdraw.status).toBe("complete");
  });

  it("marks a nonfatal branch observation failure and still runs the next branch", async () => {
    const runSession = vi.fn(async (session: PublicAuditCaptureBridgeAnalysisSessionOptionsV1) => {
      if (session.scenario === "reject") throw new Error("capture_navigation_failed");
      return completeSession(session);
    });
    const onSnapshot = vi.fn(async (scenario: PublicAuditCaptureBridgeScenarioV1, snapshot: PublicAuditCaptureBridgeSnapshotV1) => {
      if (scenario === "reject") return command("reject", snapshot);
      if (snapshot.phase === "before_consent") return command("accept", snapshot);
      if (snapshot.phase === "accepted" && snapshot.turnId === 3) return command("withdraw", snapshot);
      return { kind: "close" };
    });

    const result = await runPublicAuditCaptureBridgeAnalysisV1(makeOptions(runSession, onSnapshot));

    expect(result.status).toBe("failed");
    expect(result.scenarios.reject).toEqual({ scenario: "reject", status: "failed", causeCode: "capture_navigation_failed" });
    expect(result.scenarios.accept_withdraw.status).toBe("complete");
  });

  it("passes only the remaining analysis deadline to the second session", async () => {
    let time = 10_000;
    const timeouts: number[] = [];
    const runSession = vi.fn(async (session: PublicAuditCaptureBridgeAnalysisSessionOptionsV1) => {
      timeouts.push(session.timeoutMs);
      if (session.scenario === "reject") {
        session.byteBudget.charge(1);
        time += 40_000;
        return { status: "not_applied" as const, causeCode: "consent_control_not_actionable" };
      }
      return completeSession(session);
    });
    const onSnapshot = vi.fn(async (scenario: PublicAuditCaptureBridgeScenarioV1, snapshot: PublicAuditCaptureBridgeSnapshotV1) => {
      if (scenario === "reject") return command("reject", snapshot);
      if (snapshot.phase === "before_consent") return command("accept", snapshot);
      if (snapshot.phase === "accepted" && snapshot.turnId === 3) return command("withdraw", snapshot);
      return { kind: "close" };
    });

    const options = makeOptions(runSession, onSnapshot);
    options.timeoutMs = 60_000;
    options.now = () => time;
    await runPublicAuditCaptureBridgeAnalysisV1(options);

    expect(timeouts).toEqual([60_000, 20_000]);
  });

  it.each([
    "request_aborted",
    "capture_socket_unavailable",
    "capture_timeout",
    "capture_budget_exceeded",
    "public_audit_capture_bridge_budget_exceeded",
  ])("stops without starting acceptance after fatal %s", async (causeCode) => {
    const runSession = vi.fn(async () => { throw new Error(causeCode); });
    await expect(runPublicAuditCaptureBridgeAnalysisV1(makeOptions(runSession as never)))
      .rejects.toThrow(causeCode);
    expect(runSession).toHaveBeenCalledOnce();
  });

  it("does not report complete if the acceptance branch skips a required state", async () => {
    const runSession = vi.fn(async (session: PublicAuditCaptureBridgeAnalysisSessionOptionsV1) => {
      if (session.scenario === "reject") return completeSession(session);
      const before = makeSnapshot("accept_withdraw", "before_consent", 1, 0);
      await session.onSnapshot(before, png, session.signal);
      const accepted = makeSnapshot("accept_withdraw", "accepted", 2, 1);
      await session.onSnapshot(accepted, png, session.signal);
      const final = makeSnapshot("accept_withdraw", "after_withdrawal_reload", 5, 4);
      await session.onSnapshot(final, png, session.signal);
      return { status: "closed" as const };
    });
    const onSnapshot = vi.fn(async (scenario: PublicAuditCaptureBridgeScenarioV1, snapshot: PublicAuditCaptureBridgeSnapshotV1) => {
      if (scenario === "reject") return command("reject", snapshot);
      if (snapshot.phase === "before_consent") return command("accept", snapshot);
      if (snapshot.phase === "accepted" && snapshot.turnId === 3) return command("withdraw", snapshot);
      return { kind: "close" };
    });

    await expect(runPublicAuditCaptureBridgeAnalysisV1(makeOptions(runSession, onSnapshot)))
      .rejects.toThrow("capture_protocol_failed");
  });
});
