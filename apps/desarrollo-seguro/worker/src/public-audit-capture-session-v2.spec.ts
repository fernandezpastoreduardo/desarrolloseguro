import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicAuditCaptureBudgetLedgerV2 } from "./public-audit-capture-budget-ledger-v2.js";
import type { PublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";
import {
  createPublicAuditCaptureSessionV2,
  type PublicAuditCaptureSessionPortV2,
} from "./public-audit-capture-session-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  requestedHostname: "example.org",
};
const attributions = [
  ["reject", "before_consent", "initial"], ["reject", "rejected", "after_action"],
  ["accept_withdraw", "before_consent", "initial"], ["accept_withdraw", "accepted", "after_action"],
  ["accept_withdraw", "accepted", "after_reload"], ["accept_withdraw", "after_withdrawal", "after_action"],
  ["accept_withdraw", "after_withdrawal", "after_reload"],
] as const;

describe("public audit capture session V2", () => {
  afterEach(() => vi.useRealTimers());

  it("runs seven checkpoints in order and closes between consent branches before aggregating", async () => {
    const calls: string[] = [];
    const openedTargets: string[] = [];
    const monotonicNow = vi.fn(() => 10_000);
    const { dependencies, ledger, openedInputs } = setup((branch) => ({
      async captureCheckpoint(attribution) {
        // A checkpoint producer bills retained evidence to the same analysis ledger.
        dependencies.reserve(5);
        calls.push(`capture:${attribution.branch}:${attribution.phase}:${attribution.checkpoint}`);
        return completeCheckpoint(attribution);
      },
      async close() { calls.push(`close:${branch}`); },
    }), calls, { openedTargets, now: monotonicNow });

    const result = await createPublicAuditCaptureSessionV2({
      ...identity, targetUrl: "https://example.org/", deadlineAt: 50_000, signal: new AbortController().signal,
      leaseSignal: new AbortController().signal,
    }, dependencies);

    expect(result.deterministicFacts.captureComplete).toBe(true);
    expect(calls).toEqual([
      "open:reject",
      ...attributions.slice(0, 2).map(([branch, phase, checkpoint]) => `capture:${branch}:${phase}:${checkpoint}`),
      "close:reject", "open:accept_withdraw",
      ...attributions.slice(2).map(([branch, phase, checkpoint]) => `capture:${branch}:${phase}:${checkpoint}`),
      "close:accept_withdraw", "allocate",
    ]);
    expect(ledger.snapshot().consumedBytes).toBeGreaterThan(0);
    expect(openedTargets).toEqual(["https://example.org/", "https://example.org/"]);
    expect(openedInputs).toHaveLength(2);
    expect(openedInputs[0]?.rowBudget.analysisId).toBe(identity.analysisId);
    expect(openedInputs[1]?.rowBudget).toBe(openedInputs[0]?.rowBudget);
    expect(openedInputs.every((input) => input.reserve === dependencies.reserve)).toBe(true);
    expect(openedInputs.every((input) => input.allocate === dependencies.allocate)).toBe(true);
    expect(openedInputs.every((input) => input.now === monotonicNow)).toBe(true);
  });

  it("preserves valid incomplete checkpoint coverage in the aggregated bundle", async () => {
    const { dependencies } = setup((branch) => ({
      async captureCheckpoint(attribution) { return incompleteCheckpoint(attribution); },
      async close() { void branch; },
    }));

    const result = await createPublicAuditCaptureSessionV2({
      ...identity, targetUrl: "https://example.org/", deadlineAt: 50_000, signal: new AbortController().signal,
      leaseSignal: new AbortController().signal,
    }, dependencies);

    expect(result.deterministicFacts.captureComplete).toBe(false);
    expect(result.navigationFacts.coverage.every(({ status }) => status === "incomplete")).toBe(true);
  });

  it.each([
    ["cancellation", (controller: AbortController) => controller.abort(), "capture_cancelled"],
    ["lease loss", (_controller: AbortController, lease: AbortController) => lease.abort(), "capture_lease_lost"],
  ])("aborts on %s and still closes the active branch", async (_label, abort, code) => {
    const controller = new AbortController();
    const lease = new AbortController();
    const closed: string[] = [];
    const { dependencies } = setup((branch) => ({
      async captureCheckpoint() {
        abort(controller, lease);
        return new Promise<never>(() => undefined);
      },
      async close() { closed.push(branch); },
    }));

    await expect(createPublicAuditCaptureSessionV2({
      ...identity, targetUrl: "https://example.org/", deadlineAt: 50_000, signal: controller.signal, leaseSignal: lease.signal,
    }, dependencies)).rejects.toMatchObject({ code, stage: "checkpoint" });
    expect(closed).toEqual(["reject"]);
  });

  it("rejects an expired monotonic deadline before opening a runtime", async () => {
    const calls: string[] = [];
    const { dependencies } = setup(() => ({ async captureCheckpoint() { return {}; }, async close() {} }), calls,
      { now: () => 10_000 });

    await expect(createPublicAuditCaptureSessionV2({
      ...identity, targetUrl: "https://example.org/", deadlineAt: 9_999, signal: new AbortController().signal,
      leaseSignal: new AbortController().signal,
    }, dependencies)).rejects.toMatchObject({ code: "capture_timeout", stage: "admission" });
    expect(calls).toEqual([]);
  });

  it.each([
    ["mismatched hostname", { ...identity, requestedHostname: "other.example", targetUrl: "https://example.org/" }],
    ["non-canonical URL form", { ...identity, targetUrl: "https://Example.org/#fragment" }],
    ["invalid scheme", { ...identity, targetUrl: "http://example.org/" }],
  ])("rejects %s before opening and does not reveal the URL", async (_label, target) => {
    const calls: string[] = [];
    const { dependencies } = setup(() => ({ async captureCheckpoint() { return {}; }, async close() {} }), calls);
    const error = await createPublicAuditCaptureSessionV2({
      ...target, deadlineAt: 50_000, signal: new AbortController().signal,
      leaseSignal: new AbortController().signal,
    }, dependencies).catch((failure: unknown) => failure);

    expect(error).toMatchObject({ code: "capture_protocol_failed", stage: "admission" });
    expect(String(error)).not.toContain(target.targetUrl);
    expect(calls).toEqual([]);
  });

  it("aborts an in-flight checkpoint at the shared absolute deadline and closes its context", async () => {
    vi.useFakeTimers();
    const closed: string[] = [];
    const { dependencies } = setup((branch) => ({
      async captureCheckpoint() { return new Promise<never>(() => undefined); },
      async close() { closed.push(branch); },
    }), [], { now: () => 0 });
    const pending = createPublicAuditCaptureSessionV2({
      ...identity, targetUrl: "https://example.org/", deadlineAt: 20, signal: new AbortController().signal,
      leaseSignal: new AbortController().signal,
    }, dependencies);
    const observed = pending.then(() => null, (error: unknown) => error);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(20);

    expect(await observed).toMatchObject({ code: "capture_timeout", stage: "checkpoint" });
    expect(closed).toEqual(["reject"]);
  });

  it("fails closed on cleanup failure instead of returning an aggregatable bundle", async () => {
    const { dependencies } = setup(() => ({
      async captureCheckpoint(attribution) { return completeCheckpoint(attribution); },
      async close() { throw new Error("sensitive runtime detail"); },
    }));

    await expect(createPublicAuditCaptureSessionV2({
      ...identity, targetUrl: "https://example.org/", deadlineAt: 50_000, signal: new AbortController().signal,
      leaseSignal: new AbortController().signal,
    }, dependencies)).rejects.toMatchObject({ code: "capture_cleanup_failed", stage: "close" });
  });

  it("bounds cleanup and signals the runtime when the close grace expires", async () => {
    vi.useFakeTimers();
    const closedSignals: AbortSignal[] = [];
    const { dependencies } = setup(() => ({
      async captureCheckpoint(attribution) { return completeCheckpoint(attribution); },
      async close(signal) {
        closedSignals.push(signal);
        return new Promise<void>(() => undefined);
      },
    }));
    const pending = createPublicAuditCaptureSessionV2({
      ...identity, targetUrl: "https://example.org/", deadlineAt: 50_000, signal: new AbortController().signal,
      leaseSignal: new AbortController().signal,
    }, dependencies);
    const observed = pending.then(() => null, (error: unknown) => error);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(100);

    expect(await observed).toMatchObject({ code: "capture_cleanup_failed", stage: "close" });
    expect(closedSignals).toHaveLength(1);
    expect(closedSignals[0]?.aborted).toBe(true);
  });

  it("maps invalid checkpoint identity to a closed protocol error and closes the branch", async () => {
    const closed: string[] = [];
    const { dependencies } = setup((branch) => ({
      async captureCheckpoint(attribution) {
        return { ...completeCheckpoint(attribution), requestId: "123e4567-e89b-42d3-a456-426614174099" };
      },
      async close() { closed.push(branch); },
    }));

    await expect(createPublicAuditCaptureSessionV2({
      ...identity, targetUrl: "https://example.org/", deadlineAt: 50_000, signal: new AbortController().signal,
      leaseSignal: new AbortController().signal,
    }, dependencies)).rejects.toMatchObject({ code: "capture_protocol_failed", stage: "checkpoint" });
    expect(closed).toEqual(["reject"]);
  });

  it("fails closed if a runtime tries to mutate the canonical attribution", async () => {
    const closed: string[] = [];
    const { dependencies } = setup((branch) => ({
      async captureCheckpoint(attribution) {
        (attribution as { branch: string }).branch = "accept_withdraw";
        return completeCheckpoint(attribution);
      },
      async close() { closed.push(branch); },
    }));

    await expect(createPublicAuditCaptureSessionV2({
      ...identity, targetUrl: "https://example.org/", deadlineAt: 50_000, signal: new AbortController().signal,
      leaseSignal: new AbortController().signal,
    }, dependencies)).rejects.toMatchObject({ code: "capture_protocol_failed", stage: "checkpoint" });
    expect(closed).toEqual(["reject"]);
  });
});

function setup(
  makeSession: (branch: "reject" | "accept_withdraw") => PublicAuditCaptureSessionPortV2,
  calls: string[] = [],
  options: { now?: () => number; openedTargets?: string[] } = {},
) {
  const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
  const openedInputs: Array<{
    rowBudget: PublicAuditCaptureFactsRowBudgetV2;
    reserve: (byteLength: number) => void;
    allocate: <T>(factory: () => T) => T;
    now: () => number;
  }> = [];
  return {
    ledger,
    openedInputs,
    dependencies: {
      open: vi.fn(async (input: {
        branch: "reject" | "accept_withdraw";
        targetUrl: string;
        rowBudget: typeof openedInputs[number]["rowBudget"];
        reserve: typeof openedInputs[number]["reserve"];
        allocate: typeof openedInputs[number]["allocate"];
        now: typeof openedInputs[number]["now"];
      }) => {
        const { branch, targetUrl } = input;
        calls.push(`open:${branch}`);
        options.openedTargets?.push(targetUrl);
        openedInputs.push(input);
        return makeSession(branch);
      }),
      reserve(byteLength: number) { ledger.reserve(byteLength); },
      allocate<T>(factory: () => T): T { calls.push("allocate"); return factory(); },
      now: options.now,
      cleanupGraceMs: 100,
    },
  };
}

function completeCheckpoint(attribution: {
  branch: string; phase: string; checkpoint: string;
}): PublicAuditCaptureCheckpointResultV2 {
  const observedAt = "2026-12-10T12:00:01.000Z";
  return {
    contractVersion: 2,
    ...identity,
    ...attribution,
    deterministic: {
      checkpoint: { checkpoint: attribution.checkpoint, status: "complete", observedAt, causeCode: null,
        sourceCauses: { network: null, dns: null, tls: null, headers: null } },
      events: [], dnsResolutions: [], tlsConnections: [],
    },
    navigation: {
      coverage: { ...attribution, status: "complete", causeCode: null },
      events: [{ branch: attribution.branch, phase: attribution.phase, checkpoint: attribution.checkpoint,
        sequence: 1, kind: "requested_document", observedAt, responseObservedAt: observedAt,
        destinationStatusCode: null, destinationObservedAt: null, fromHostname: identity.requestedHostname,
        fromScheme: "https", toHostname: null, toScheme: null, statusCode: 200, initiatorType: null,
        sourceSequence: null, destinationSequence: null }],
    },
  } as unknown as PublicAuditCaptureCheckpointResultV2;
}

function incompleteCheckpoint(attribution: { branch: string; phase: string; checkpoint: string }): PublicAuditCaptureCheckpointResultV2 {
  return {
    ...completeCheckpoint(attribution),
    deterministic: { ...completeCheckpoint(attribution).deterministic,
      checkpoint: { checkpoint: attribution.checkpoint, status: "incomplete", observedAt: null,
        causeCode: "capture_timeout", sourceCauses: { network: "capture_observation_incomplete",
          dns: "dns_metadata_unavailable", tls: "tls_metadata_unavailable", headers: "headers_metadata_unavailable" } } },
    navigation: { coverage: { ...attribution, status: "incomplete", causeCode: "capture_observation_incomplete" }, events: [] },
  } as unknown as PublicAuditCaptureCheckpointResultV2;
}
