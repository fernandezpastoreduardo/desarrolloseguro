import { createHash } from "node:crypto";
import type { PublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";
import { describe, expect, it, vi } from "vitest";
import { createPublicAuditCaptureBridgeByteBudgetV1 } from "./public-audit-capture-bridge-frame-v1.js";
import {
  createPublicAuditCaptureBridgeLunaAnalysisRunnerV1,
  type PublicAuditCaptureBridgeLunaAnalysisRunnerOptionsV1,
} from "./public-audit-capture-bridge-luna-analysis-runner-v1.js";
import type {
  PublicAuditCaptureBridgeScenarioV1,
  PublicAuditCaptureBridgeSessionCommandV1,
  PublicAuditCaptureBridgeSnapshotV1,
} from "./public-audit-capture-bridge-protocol-v1.js";
import type { PublicAuditCaptureBridgeAnalysisSessionOptionsV1 } from "./public-audit-capture-bridge-analysis-v1.js";

const analysisId = "123e4567-e89b-42d3-a456-426614174200";
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const screenshotSha256 = createHash("sha256").update(png).digest("hex");
const ids = [
  "123e4567-e89b-42d3-a456-426614174201",
  "123e4567-e89b-42d3-a456-426614174202",
  "123e4567-e89b-42d3-a456-426614174203",
  "123e4567-e89b-42d3-a456-426614174204",
  "123e4567-e89b-42d3-a456-426614174205",
];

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
    runId: scenario === "reject" ? "123e4567-e89b-42d3-a456-426614174210" : "123e4567-e89b-42d3-a456-426614174220",
    requestId: scenario === "reject" ? "123e4567-e89b-42d3-a456-426614174211" : "123e4567-e89b-42d3-a456-426614174221",
    turnId,
    snapshotId: ids[index]!,
    phase,
    viewport: { width: 1280, height: 800 },
    nodes: [
      { role: "button", text: "Reject all", states: {} },
      { role: "button", text: "Accept all", states: {} },
      { role: "button", text: "Withdraw consent", states: {} },
    ],
    screenshotBytes: png.byteLength,
    screenshotSha256,
  };
}

function interpretation(intent: "reject_all" | "accept_all" | "withdraw"): PublicAuditConsentUiInterpretationV1 {
  const label = intent === "reject_all" ? "Reject all" : intent === "accept_all" ? "Accept all" : "Withdraw consent";
  const nodeIndex = intent === "reject_all" ? 0 : intent === "accept_all" ? 1 : 2;
  return {
    policyVersion: "public-audit-consent-ui-interpretation-v1",
    bannerPresence: "visible",
    certainty: "confirmed",
    controls: [{ intent, role: "button", label, nodeIndex, certainty: "confirmed" }],
  };
}

function makeOptions(
  runSession: NonNullable<PublicAuditCaptureBridgeLunaAnalysisRunnerOptionsV1["runSession"]>,
  overrides: Partial<PublicAuditCaptureBridgeLunaAnalysisRunnerOptionsV1> = {},
): PublicAuditCaptureBridgeLunaAnalysisRunnerOptionsV1 {
  return {
    socketPath: "/run/development-security/public-capture.sock",
    expectedSocketUid: 0,
    expectedSocketGid: 1000,
    analysisId,
    hostname: "example.org",
    signal: new AbortController().signal,
    timeoutMs: 120_000,
    runSession,
    ...overrides,
  };
}

async function completeSession(options: PublicAuditCaptureBridgeAnalysisSessionOptionsV1): Promise<{ status: "closed" }> {
  options.byteBudget.charge(13);
  const initial = makeSnapshot(options.scenario, "before_consent", 1, 0);
  const first = await options.onSnapshot(initial, png, options.signal) as PublicAuditCaptureBridgeSessionCommandV1;
  if (options.scenario === "reject") {
    if (first.kind !== "reject") throw new Error(`fixture_expected_reject:${JSON.stringify(first)}`);
    expect(await options.onSnapshot(makeSnapshot(options.scenario, "rejected", 2, 1), png, options.signal))
      .toMatchObject({ kind: "close" });
    return { status: "closed" };
  }

  if (first.kind !== "accept") throw new Error(`fixture_expected_accept:${JSON.stringify(first)}`);
  const accepted = makeSnapshot(options.scenario, "accepted", 2, 1);
  expect(await options.onSnapshot(accepted, png, options.signal)).toMatchObject({ kind: "reload_after_accept" });
  const acceptedReload = makeSnapshot(options.scenario, "accepted", 3, 2);
  expect(await options.onSnapshot(acceptedReload, png, options.signal)).toMatchObject({ kind: "withdraw" });
  expect(await options.onSnapshot(makeSnapshot(options.scenario, "after_withdrawal", 4, 3), png, options.signal))
    .toMatchObject({ kind: "reload_after_withdrawal" });
  expect(await options.onSnapshot(makeSnapshot(options.scenario, "after_withdrawal_reload", 5, 4), png, options.signal))
    .toMatchObject({ kind: "close" });
  return { status: "closed" };
}

describe("public audit capture bridge Luna analysis runner v1", () => {
  it("routes only three consent snapshots through the injected interpreter and shares budget and deadline", async () => {
    const calls: Array<{ phase: string; signal: AbortSignal }> = [];
    const interpret = vi.fn(async (capture, { signal }: { signal: AbortSignal }) => {
      calls.push({ phase: capture.phase, signal });
      const intent = calls.length === 1 ? "reject_all" : calls.length === 2 ? "accept_all" : "withdraw";
      return interpretation(intent);
    });
    const runSession = vi.fn(async (options: PublicAuditCaptureBridgeAnalysisSessionOptionsV1) => {
      const result = await completeSession(options);
      if (options.scenario === "reject") now += 20;
      return result;
    });
    let now = 1_000;
    const byteBudget = createPublicAuditCaptureBridgeByteBudgetV1();
    const runner = createPublicAuditCaptureBridgeLunaAnalysisRunnerV1({ interpret });

    const result = await runner.run(makeOptions(runSession, { timeoutMs: 100, byteBudget, now: () => now }));

    expect(result.status).toBe("complete");
    expect(result.bytesUsed).toBe(26);
    expect(interpret).toHaveBeenCalledTimes(3);
    expect(calls.map(({ phase }) => phase)).toEqual(["before_consent", "before_consent", "accepted"]);
    expect(calls.every(({ signal }) => signal === calls[0]?.signal)).toBe(true);
    expect(runSession).toHaveBeenCalledTimes(2);
    expect(runSession.mock.calls[0]?.[0].byteBudget).toBe(byteBudget);
    expect(runSession.mock.calls[1]?.[0].byteBudget).toBe(byteBudget);
    expect(runSession.mock.calls[0]?.[0].timeoutMs).toBe(100);
    expect(runSession.mock.calls[1]?.[0].timeoutMs).toBe(80);
  });

  it("closes each branch without completing it when consent interpretation is unauthorized", async () => {
    const interpret = vi.fn(async () => ({
      policyVersion: "public-audit-consent-ui-interpretation-v1",
      bannerPresence: "indeterminate",
      certainty: "uncertain",
      controls: [],
    }) as PublicAuditConsentUiInterpretationV1);
    const runSession = vi.fn(async (options: PublicAuditCaptureBridgeAnalysisSessionOptionsV1) => {
      const snapshot = makeSnapshot(options.scenario, "before_consent", 1, 0);
      expect(await options.onSnapshot(snapshot, png, options.signal)).toMatchObject({ kind: "close" });
      return { status: "closed" as const };
    });
    const runner = createPublicAuditCaptureBridgeLunaAnalysisRunnerV1({ interpret });

    const result = await runner.run(makeOptions(runSession));

    expect(result.status).toBe("incomplete");
    expect(result.scenarios.reject).toMatchObject({ status: "incomplete" });
    expect(result.scenarios.accept_withdraw).toMatchObject({ status: "incomplete" });
    expect(interpret).toHaveBeenCalledTimes(2);
  });

  it("closes safely on interpreter failure and still evaluates the independent second branch", async () => {
    const interpret = vi.fn(async () => { throw new Error("private provider diagnostic"); });
    const runSession = vi.fn(async (options: PublicAuditCaptureBridgeAnalysisSessionOptionsV1) => {
      expect(await options.onSnapshot(makeSnapshot(options.scenario, "before_consent", 1, 0), png, options.signal))
        .toMatchObject({ kind: "close" });
      return { status: "closed" as const };
    });
    const runner = createPublicAuditCaptureBridgeLunaAnalysisRunnerV1({ interpret });

    const result = await runner.run(makeOptions(runSession));

    expect(result.status).toBe("incomplete");
    expect(interpret).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(result)).not.toContain("private provider diagnostic");
  });
});
