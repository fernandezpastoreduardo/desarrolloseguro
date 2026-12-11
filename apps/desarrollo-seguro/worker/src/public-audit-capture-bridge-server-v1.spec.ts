import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConnection, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPublicAuditCaptureBridgeByteBudgetV1,
  createPublicAuditCaptureBridgeFrameDecoderV1,
  encodePublicAuditCaptureBridgeFrameV1,
  type PublicAuditCaptureBridgeFrameV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import {
  listenPublicAuditCaptureBridgeServerV1,
  type PublicAuditCaptureBridgeSessionV1,
  type PublicAuditCaptureBridgeServerV1Options,
  type PublicAuditCaptureBridgeActionOutcomeV1,
  type PublicAuditCaptureBridgeSnapshotInputV1,
  type PublicAuditCaptureSessionOpenInputV1,
} from "./public-audit-capture-bridge-server-v1.js";
import { runPublicAuditCaptureBridgeClientV1 } from "./public-audit-capture-bridge-client-v1.js";
import { PublicAuditCaptureRendezvousRegistryV1 } from "./public-audit-capture-rendezvous-registry-v1.js";
import { createPublicAuditCaptureSessionBranchResultV1 } from "./public-audit-capture-session-facts-v1.js";

const analysisId = "123e4567-e89b-42d3-a456-426614174000";
const secondAnalysisId = "123e4567-e89b-42d3-a456-426614174009";
const runId = "123e4567-e89b-42d3-a456-426614174001";
const requestId = "123e4567-e89b-42d3-a456-426614174002";
const genericRequestId = requestId;
const secondGenericRequestId = "123e4567-e89b-42d3-a456-426614174007";
const targetUrl = "https://example.com/privacy";
const selection = { intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 0 };
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

describe("public audit capture bridge server v1", () => {
  let directory: string | undefined;
  let server: Awaited<ReturnType<typeof listenPublicAuditCaptureBridgeServerV1>> | undefined;
  let sockets: Socket[] = [];

  afterEach(async () => {
    for (const socket of sockets) socket.destroy();
    sockets = [];
    await server?.close();
    server = undefined;
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it("requires valid start and public destination authorization before making a session", async () => {
    directory = await makeDirectory();
    const createSession = vi.fn(async () => session());
    const authorizeHostname = vi.fn(async () => { throw new Error("destination_denied"); });
    server = await start(directory, { createSession, authorizeHostname });
    const client = await connect(directory);
    await send(client, { protocolVersion: 1, kind: "start", scenario: "reject", analysisId, runId, requestId, hostname: "example.com", targetUrl });
    await expect(readFrame(client)).rejects.toThrow();
    expect(authorizeHostname).toHaveBeenCalledWith("example.com", expect.any(AbortSignal));
    expect(createSession).not.toHaveBeenCalled();
  });

  it("validates start before resources, correlates an action, sends next snapshot, and closes cleanly", async () => {
    directory = await makeDirectory();
    const calls: string[] = [];
    const capture = vi.fn(async (): Promise<PublicAuditCaptureBridgeSnapshotInputV1> => {
      calls.push("capture");
      return calls.length === 1
        ? { phase: "before_consent", turnId: 1, viewport: { width: 1280, height: 800 }, nodes: [{ role: "button", text: selection.label, states: { disabled: false } }], png }
        : { phase: "rejected", turnId: 2, viewport: { width: 1280, height: 800 }, nodes: [], png };
    });
    const apply = vi.fn(async () => { calls.push("apply"); return { status: "applied" as const, causeCode: null }; });
    const close = vi.fn(async () => { calls.push("close"); });
    const createSession = vi.fn(async () => ({ captureSnapshot: capture, apply, close }));
    server = await start(directory, { createSession });
    const client = await connect(directory);

    await send(client, { protocolVersion: 1, kind: "start", scenario: "reject", analysisId, runId, requestId, hostname: "example.com", targetUrl });
    const first = await readSnapshot(client);
    expect(first.control).toMatchObject({ kind: "snapshot", analysisId, runId, requestId, phase: "before_consent", turnId: 1 });
    expect(first.png).toEqual(png);

    await send(client, {
      protocolVersion: 1, kind: "decision", analysisId, runId, requestId, turnId: 1,
      snapshotId: first.control.snapshotId, phase: "before_consent",
      command: { protocolVersion: 1, kind: "reject", requestId, turnId: 1, snapshotId: first.control.snapshotId, phase: "before_consent", selection },
    });
    expect(await readControl(client)).toMatchObject({ kind: "action_result", status: "applied", commandKind: "reject", snapshotId: first.control.snapshotId });
    const second = await readSnapshot(client);
    expect(second.control).toMatchObject({ kind: "snapshot", phase: "rejected", turnId: 2 });
    await send(client, {
      protocolVersion: 1, kind: "close", analysisId, runId, requestId, turnId: 2,
      snapshotId: second.control.snapshotId, phase: "rejected",
    });
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(calls).toEqual(["capture", "apply", "capture", "close"]);
  });

  it.each(["coordinator", "worker", "chromium_stdout", "chromium_apply"] as const)(
    "completes quota terminal after cleanup when %s detects exhaustion and skips remaining branch",
    async (exhaustedSide) => {
      directory = await makeDirectory();
      const cleanupOrder: string[] = [];
      const emitted: unknown[] = [];
      let coordinatorBudget: PublicAuditCaptureSessionOpenInputV1["byteBudget"] | undefined;
      const createSession = vi.fn(async (input: PublicAuditCaptureSessionOpenInputV1) => {
        coordinatorBudget = input.byteBudget;
        if (exhaustedSide === "coordinator") {
          input.byteBudget.charge(input.byteBudget.remainingBytes - 30);
        }
        return {
          ...session(),
          captureSnapshot: async () => {
            if (exhaustedSide === "chromium_stdout") {
              input.byteBudget.charge(input.byteBudget.remainingBytes + 1);
            }
            return {
              phase: "before_consent" as const,
              turnId: 1 as const,
              viewport: { width: 1280, height: 800 },
              nodes: [{ role: "button", text: selection.label, states: { disabled: false } }],
              png,
            };
          },
          apply: async (): Promise<PublicAuditCaptureBridgeActionOutcomeV1> => {
            if (exhaustedSide === "chromium_apply") {
              input.byteBudget.charge(input.byteBudget.remainingBytes + 1);
            }
            return { status: "applied", causeCode: null };
          },
          close: async () => { cleanupOrder.push("closed"); },
          finish: async (causeCode?: "capture_budget_exceeded") => {
            cleanupOrder.push("finished");
            return createPublicAuditCaptureSessionBranchResultV1({
              analysisId: input.analysisId,
              runId: input.runId,
              requestId: input.requestId,
              hostname: input.hostname,
            }, input.scenario, [], causeCode);
          },
        };
      });
      const registry = createRegistry([[analysisId, genericRequestId]]);
      server = await start(directory, {
        createSession,
        rendezvousRegistry: registry,
        onCaptureResult: async (result) => {
          cleanupOrder.push("result");
          emitted.push(result);
        },
      });
      const endpointStat = await stat(join(directory, "capture-bridge.sock"));
      const clientBudget = createPublicAuditCaptureBridgeByteBudgetV1();
      clientBudget.enableTerminalReserve();
      const result = await runPublicAuditCaptureBridgeClientV1({
        socketPath: join(directory, "capture-bridge.sock"),
        expectedSocketUid: process.getuid?.() ?? 0,
        expectedSocketGid: endpointStat.gid,
        analysisId,
        runId,
        requestId: genericRequestId,
        hostname: "example.com",
        targetUrl,
        scenario: "reject",
        signal: new AbortController().signal,
        byteBudget: clientBudget,
        timeoutMs: 5_000,
        onSnapshot: async (snapshot) => {
          const decision = {
            protocolVersion: 1 as const,
            kind: "reject" as const,
            requestId: genericRequestId,
            turnId: snapshot.turnId,
            snapshotId: snapshot.snapshotId,
            phase: snapshot.phase,
            selection,
          };
          if (exhaustedSide === "worker") {
            coordinatorBudget?.charge(coordinatorBudget.remainingBytes - 1);
            clientBudget.charge(clientBudget.remainingBytes - 1);
          }
          return decision;
        },
      });

      expect(result).toEqual({ status: "incomplete", causeCode: "capture_budget_exceeded" });
      expect(cleanupOrder).toEqual(["finished", "result"]);
      expect(createSession).toHaveBeenCalledOnce();
      expect(emitted).toHaveLength(1);
      expect(emitted[0]).toMatchObject({ captureComplete: false, captureCauseCode: "capture_budget_exceeded" });
      const aggregate = emitted[0] as { deterministicFacts: { phases: Array<{ checkpoints: Array<{ status: string; causeCode: string }> ; events: unknown[] }> } };
      expect(aggregate.deterministicFacts.phases.every((phase) => phase.checkpoints.every((checkpoint) =>
        checkpoint.status === "incomplete" && checkpoint.causeCode === "capture_budget_exceeded"))).toBe(true);
      expect(aggregate.deterministicFacts.phases.every((phase) => phase.events.length === 0)).toBe(true);

      await expect(runPublicAuditCaptureBridgeClientV1({
        socketPath: join(directory, "capture-bridge.sock"),
        expectedSocketUid: process.getuid?.() ?? 0,
        expectedSocketGid: endpointStat.gid,
        analysisId,
        runId,
        requestId: genericRequestId,
        hostname: "example.com",
        targetUrl,
        scenario: "accept_withdraw",
        signal: new AbortController().signal,
        onSnapshot: async () => ({ kind: "close" }),
      })).rejects.toThrow();
      expect(createSession).toHaveBeenCalledOnce();
    },
  );

  it("rejects a premature coordinator quota result from finish", async () => {
    directory = await makeDirectory();
    const cleanupOrder: string[] = [];
    const emitted: unknown[] = [];
    const diagnostics: unknown[] = [];
    const createSession = vi.fn(async (input: PublicAuditCaptureSessionOpenInputV1) => ({
      ...session(),
      finish: async () => {
        cleanupOrder.push("finished");
        return createPublicAuditCaptureSessionBranchResultV1({
          analysisId: input.analysisId,
          runId: input.runId,
          requestId: input.requestId,
          hostname: input.hostname,
        }, input.scenario, [], "capture_budget_exceeded");
      },
    }));
    server = await start(directory, {
      createSession,
      rendezvousRegistry: createRegistry([[analysisId, genericRequestId]]),
      onCaptureResult: async (result) => { cleanupOrder.push("result"); emitted.push(result); },
      onDiagnostic: (event) => diagnostics.push(event),
    });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));
    await expect(runPublicAuditCaptureBridgeClientV1({
      socketPath: join(directory, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId,
      runId,
      requestId: genericRequestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject",
      signal: new AbortController().signal,
      onSnapshot: async () => ({ kind: "close" }),
    })).resolves.toEqual({ status: "closed" });

    expect(cleanupOrder).toEqual(["finished"]);
    expect(createSession).toHaveBeenCalledOnce();
    expect(emitted).toHaveLength(0);
    expect(diagnostics).toContainEqual({ stage: "cleanup", causeCode: "capture_cleanup_failed" });
  });

  it("diagnoses result delivery failure and closes the bridge socket", async () => {
    directory = await makeDirectory();
    const diagnostics: unknown[] = [];
    const finish = vi.fn(async () => createPublicAuditCaptureSessionBranchResultV1({
      analysisId,
      runId,
      requestId: genericRequestId,
      hostname: "example.com",
    }, "reject", []));
    const createSession = vi.fn(async (input: PublicAuditCaptureSessionOpenInputV1) => ({
      ...session(),
      captureSnapshot: async () => {
        input.byteBudget.charge(input.byteBudget.remainingBytes + 1);
        return {
          phase: "before_consent" as const,
          turnId: 1 as const,
          viewport: { width: 800, height: 600 },
          nodes: [],
          png: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        };
      },
      finish,
    }));
    server = await start(directory, {
      createSession,
      rendezvousRegistry: createRegistry([[analysisId, genericRequestId]]),
      onCaptureResult: async () => { throw new Error("persistence_private_detail"); },
      onDiagnostic: (event) => diagnostics.push(event),
    });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));

    await expect(runPublicAuditCaptureBridgeClientV1({
      socketPath: join(directory, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId,
      runId,
      requestId: genericRequestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject",
      signal: new AbortController().signal,
      timeoutMs: 1_000,
      onSnapshot: async () => ({ kind: "close" }),
    })).rejects.toThrow("capture_socket_unavailable");

    expect(diagnostics).toContainEqual({ stage: "result_persistence", causeCode: "capture_result_persistence_failed" });
    expect(createSession).toHaveBeenCalledOnce();
    expect(finish).toHaveBeenCalledOnce();
  });

  it("rejects malformed or out-of-order start without creating capture resources", async () => {
    directory = await makeDirectory();
    const createSession = vi.fn(async () => session());
    const diagnostics: unknown[] = [];
    server = await start(directory, { createSession, onDiagnostic: (event) => diagnostics.push(event) });
    const client = await connect(directory);
    await send(client, { protocolVersion: 1, kind: "decision", analysisId, runId, requestId, turnId: 1, snapshotId: requestId, phase: "before_consent", command: {} });
    await expect(readFrame(client)).rejects.toThrow();
    expect(createSession).not.toHaveBeenCalled();
    expect(diagnostics).toEqual([{ stage: "start_validation", causeCode: "capture_protocol_failed" }]);
  });

  it("rejects consent actions that do not match the scenario step before applying them", async () => {
    directory = await makeDirectory();
    const apply = vi.fn(async () => ({ status: "applied" as const, causeCode: null }));
    const close = vi.fn(async () => undefined);
    server = await start(directory, { createSession: async () => ({ ...session(), apply, close }) });
    const client = await connect(directory);
    await send(client, { protocolVersion: 1, kind: "start", scenario: "reject", analysisId, runId, requestId, hostname: "example.com", targetUrl });
    const snapshot = await readSnapshot(client);
    await send(client, {
      protocolVersion: 1, kind: "decision", analysisId, runId, requestId, turnId: 1,
      snapshotId: snapshot.control.snapshotId, phase: "before_consent",
      command: {
        protocolVersion: 1, kind: "accept", requestId, turnId: 1, snapshotId: snapshot.control.snapshotId,
        phase: "before_consent", selection: { intent: "accept_all", role: "button", label: "Accept all", nodeIndex: 0 },
      },
    });
    await expect(readFrame(client)).rejects.toThrow();
    expect(apply).not.toHaveBeenCalled();
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
  });

  it("rejects a pipelined duplicate start before destination authorization or resource creation", async () => {
    directory = await makeDirectory();
    const authorizeHostname = vi.fn(async () => undefined);
    const createSession = vi.fn(async () => session());
    server = await start(directory, { authorizeHostname, createSession });
    const client = await connect(directory);
    const startFrame = { protocolVersion: 1, kind: "start", scenario: "reject", analysisId, runId, requestId, hostname: "example.com", targetUrl };
    await sendMany(client, [startFrame, startFrame]);
    await expect(readFrame(client)).rejects.toThrow();
    expect(authorizeHostname).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("rejects unclaimed jobs before authorization or session creation", async () => {
    directory = await makeDirectory();
    const authorizeHostname = vi.fn(async () => undefined);
    const createSession = vi.fn(async () => session());
    server = await start(directory, {
      authorizeHostname,
      createSession,
      rendezvousRegistry: new PublicAuditCaptureRendezvousRegistryV1(),
    });
    const client = await connect(directory);
    await send(client, { protocolVersion: 1, kind: "start", scenario: "reject", analysisId, runId, requestId, hostname: "example.com", targetUrl });
    await expect(readFrame(client)).rejects.toThrow();
    expect(authorizeHostname).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("rejects a registered analysis with a different hostname before authorization", async () => {
    directory = await makeDirectory();
    const authorizeHostname = vi.fn(async () => undefined);
    const createSession = vi.fn(async () => session());
    server = await start(directory, { authorizeHostname, createSession });
    const client = await connect(directory);

    await send(client, {
      protocolVersion: 1,
      kind: "start",
      scenario: "reject",
      analysisId,
      runId,
      requestId,
      hostname: "other.example.com",
      targetUrl: "https://other.example.com/privacy",
    });

    await expect(readFrame(client)).rejects.toThrow();
    expect(authorizeHostname).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("requires reject first, allows the second branch after an early close, and refuses a third session", async () => {
    directory = await makeDirectory();
    const close = vi.fn(async () => undefined);
    const sessionInputs: unknown[] = [];
    const createSession = vi.fn(async (input: PublicAuditCaptureSessionOpenInputV1) => {
      sessionInputs.push(input);
      if (sessionInputs.length === 1) input.byteBudget.charge(1);
      return {
        ...session(),
        close,
        finish: async () => {
          await close();
          return createPublicAuditCaptureSessionBranchResultV1({
            analysisId: input.analysisId,
            runId: input.runId,
            requestId: input.requestId,
            hostname: input.hostname,
          }, input.scenario === "reject" ? "reject" : "accept_withdraw", []);
        },
      };
    });
    const rendezvousRegistry = createRegistry([[analysisId, genericRequestId]]);
    server = await start(directory, { createSession, rendezvousRegistry });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));
    const runCloseOnly = (candidateAnalysisId: string, scenario: "reject" | "accept_withdraw") => runPublicAuditCaptureBridgeClientV1({
      socketPath: join(directory!, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId: candidateAnalysisId,
      runId,
      requestId: candidateAnalysisId === analysisId ? genericRequestId : secondGenericRequestId,
      hostname: "example.com",
      targetUrl,
      scenario,
      signal: new AbortController().signal,
      onSnapshot: async () => ({ kind: "close" }),
    });

    await expect(runCloseOnly(analysisId, "accept_withdraw")).rejects.toThrow();
    expect(createSession).not.toHaveBeenCalled();
    // The failed first scenario tombstones this analysis, so it cannot be corrected and retried.
    await expect(runCloseOnly(analysisId, "reject")).rejects.toThrow();
    expect(createSession).not.toHaveBeenCalled();

    registerAnalysis(rendezvousRegistry, secondAnalysisId, secondGenericRequestId);
    await expect(runCloseOnly(secondAnalysisId, "reject")).resolves.toEqual({ status: "closed" });
    await expect(runCloseOnly(secondAnalysisId, "accept_withdraw")).resolves.toEqual({ status: "closed" });
    await expect(runCloseOnly(secondAnalysisId, "reject")).rejects.toThrow();
    expect(createSession).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledTimes(2);
    const [firstInput, secondInput] = sessionInputs as Array<{
      analysisId: string;
      hostname: string;
      targetUrl: string;
      runId: string;
      requestId: string;
      deadlineAt: number;
      signal: AbortSignal;
      byteBudget: { bytesUsed: number };
    }>;
    expect(firstInput).toMatchObject({ analysisId: secondAnalysisId, hostname: "example.com", targetUrl });
    expect(secondInput).toMatchObject({ analysisId: secondAnalysisId, hostname: "example.com", targetUrl });
    expect(firstInput.runId).toBe(runId);
    expect(firstInput.requestId).toBe(secondGenericRequestId);
    expect(secondInput.runId).toBe(firstInput.runId);
    expect(secondInput.requestId).toBe(firstInput.requestId);
    expect(firstInput.deadlineAt).toBe(secondInput.deadlineAt);
    expect(firstInput.signal).toBeInstanceOf(AbortSignal);
    expect(secondInput.signal).toBeInstanceOf(AbortSignal);
    expect(secondInput.byteBudget).toBe(firstInput.byteBudget);
    expect(secondInput.byteBudget.bytesUsed).toBeGreaterThan(0);
  });

  it.each([
    [300, 100],
    [120, 280],
  ])("passes only the remaining shared DNS attempts after %i reject attempts", async (rejectAttempts, expectedAcceptLimit) => {
    directory = await makeDirectory();
    const openedLimits: Array<number | undefined> = [];
    let completed: unknown;
    const createSession = vi.fn(async (input: PublicAuditCaptureSessionOpenInputV1) => {
      const maxAttempts = (input as PublicAuditCaptureSessionOpenInputV1 & { dnsMaxAttempts?: number }).dnsMaxAttempts;
      openedLimits.push(maxAttempts);
      const branch = input.scenario === "reject" ? "reject" : "accept_withdraw";
      return {
        ...session(),
        finish: async () => createPublicAuditCaptureSessionBranchResultV1({
          analysisId: input.analysisId,
          runId: input.runId,
          requestId: input.requestId,
          hostname: input.hostname,
        }, branch, [], {
          protocolVersion: 1,
          kind: "dns_facts",
          analysisId: input.analysisId,
          runId: input.runId,
          requestId: input.requestId,
          branch,
          status: "incomplete",
          causeCode: "dns_metadata_unavailable",
          attemptsConsumed: branch === "reject" ? rejectAttempts : maxAttempts ?? 300,
          observations: [],
        }),
      };
    });
    server = await start(directory, {
      createSession,
      onCaptureResult: async (result) => { completed = result; },
    });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));
    const runCloseOnly = (scenario: "reject" | "accept_withdraw") => runPublicAuditCaptureBridgeClientV1({
      socketPath: join(directory!, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId,
      runId,
      requestId: genericRequestId,
      hostname: "example.com",
      targetUrl,
      scenario,
      signal: new AbortController().signal,
      onSnapshot: async () => ({ kind: "close" }),
    });

    await expect(runCloseOnly("reject")).resolves.toEqual({ status: "closed" });
    expect(openedLimits).toEqual([300]);
    await expect(runCloseOnly("accept_withdraw")).resolves.toEqual({ status: "closed" });
    await waitFor(() => expect(completed).toBeDefined());

    expect(openedLimits).toEqual([300, expectedAcceptLimit]);
    expect(rejectAttempts + expectedAcceptLimit).toBe(400);
  });

  it("shares the first-session deadline, cleans up on expiry, and accepts a different analysis afterward", async () => {
    directory = await makeDirectory();
    const firstClose = vi.fn(async () => undefined);
    const otherClose = vi.fn(async () => undefined);
    let sessionIndex = 0;
    const createSession = vi.fn(async () => ({ ...session(), close: sessionIndex++ === 0 ? firstClose : otherClose }));
    const rendezvousRegistry = createRegistry([[analysisId, genericRequestId]], 100);
    server = await start(directory, {
      createSession,
      rendezvousRegistry,
      sessionTimeoutMs: 100,
    });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));
    const runCloseOnly = (candidateAnalysisId: string, scenario: "reject" | "accept_withdraw") => runPublicAuditCaptureBridgeClientV1({
      socketPath: join(directory!, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId: candidateAnalysisId,
      runId,
      requestId: candidateAnalysisId === analysisId ? genericRequestId : secondGenericRequestId,
      hostname: "example.com",
      targetUrl,
      scenario,
      signal: new AbortController().signal,
      timeoutMs: 1_000,
      onSnapshot: async () => ({ kind: "close" }),
    });

    await expect(runCloseOnly(analysisId, "reject")).resolves.toEqual({ status: "closed" });
    await new Promise((resolve) => setTimeout(resolve, 130));
    await expect(runCloseOnly(analysisId, "accept_withdraw")).rejects.toThrow();
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(firstClose).toHaveBeenCalledOnce();
    registerAnalysis(rendezvousRegistry, secondAnalysisId, secondGenericRequestId);
    await expect(runCloseOnly(secondAnalysisId, "reject")).resolves.toEqual({ status: "closed" });
    expect(createSession).toHaveBeenCalledTimes(2);
    expect(otherClose).toHaveBeenCalledOnce();
  });

  it("aborts an active capture at the shared deadline, closes the session, and blocks retry", async () => {
    directory = await makeDirectory();
    const close = vi.fn(async () => undefined);
    const createSession = vi.fn(async () => ({
      captureSnapshot: async (signal: AbortSignal): Promise<PublicAuditCaptureBridgeSnapshotInputV1> => new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new Error("request_aborted")), { once: true });
      }),
      apply: async () => ({ status: "applied" as const, causeCode: null }),
      close,
    }));
    const diagnostics: unknown[] = [];
    const rendezvousRegistry = createRegistry([[analysisId, genericRequestId]], 1_000);
    server = await start(directory, {
      createSession,
      rendezvousRegistry,
      onDiagnostic: (event) => diagnostics.push(event),
      sessionTimeoutMs: 50,
    });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));
    const options = {
      socketPath: join(directory, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId,
      runId,
      requestId: genericRequestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject" as const,
      signal: new AbortController().signal,
      timeoutMs: 1_000,
      onSnapshot: async () => ({ kind: "close" }),
    };
    await expect(runPublicAuditCaptureBridgeClientV1(options)).rejects.toThrow();
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(diagnostics).toContainEqual({ stage: "snapshot_capture", causeCode: "capture_timeout" });
    await expect(runPublicAuditCaptureBridgeClientV1(options)).rejects.toThrow();
    expect(createSession).toHaveBeenCalledOnce();
  });

  it("shares the 16 MiB channel budget across both directions and scenario sessions", async () => {
    directory = await makeDirectory();
    const largePng = Buffer.concat([png, Buffer.alloc(512 * 1024 - png.length)]);
    const diagnostics: unknown[] = [];
    const closedSessions = [vi.fn(async () => undefined), vi.fn(async () => undefined)];
    let sessionIndex = 0;
    const createSession = vi.fn(async (input: PublicAuditCaptureSessionOpenInputV1) => {
      const currentSession = sessionIndex++;
      const snapshots: PublicAuditCaptureBridgeSnapshotInputV1[] = currentSession === 0
        ? [
          { phase: "before_consent", turnId: 1, viewport: { width: 1280, height: 800 }, nodes: [], png: largePng },
          { phase: "rejected", turnId: 2, viewport: { width: 1280, height: 800 }, nodes: [], png: largePng },
        ]
        : [
          { phase: "before_consent", turnId: 1, viewport: { width: 1280, height: 800 }, nodes: [], png: largePng },
          { phase: "accepted", turnId: 2, viewport: { width: 1280, height: 800 }, nodes: [], png: largePng },
        ];
      let snapshotIndex = 0;
      return {
        captureSnapshot: async () => snapshots[snapshotIndex++]!,
        apply: async () => ({ status: "applied" as const, causeCode: null }),
        close: closedSessions[currentSession]!,
        finish: async () => {
          await closedSessions[currentSession]!();
          return createPublicAuditCaptureSessionBranchResultV1({
            analysisId: input.analysisId,
            runId: input.runId,
            requestId: input.requestId,
            hostname: input.hostname,
          }, input.scenario === "reject" ? "reject" : "accept_withdraw", []);
        },
      };
    });
    server = await start(directory, { createSession, onDiagnostic: (event) => diagnostics.push(event) });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));
    const clientBudget = createPublicAuditCaptureBridgeByteBudgetV1();
    const clientOptions = {
      socketPath: join(directory, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId,
      runId,
      requestId: genericRequestId,
      hostname: "example.com",
      targetUrl,
      signal: new AbortController().signal,
      timeoutMs: 5_000,
      byteBudget: clientBudget,
    };

    await expect(runPublicAuditCaptureBridgeClientV1({
      ...clientOptions,
      scenario: "reject",
      onSnapshot: async (snapshot) => snapshot.turnId === 1
        ? { protocolVersion: 1, kind: "reject", requestId: snapshot.requestId, turnId: 1,
          snapshotId: snapshot.snapshotId, phase: "before_consent", selection }
        : { kind: "close" },
    })).resolves.toEqual({ status: "closed" });
    const usedAfterReject = clientBudget.bytesUsed;
    expect(usedAfterReject).toBeGreaterThan(512 * 1024);

    await expect(runPublicAuditCaptureBridgeClientV1({
      ...clientOptions,
      scenario: "accept_withdraw",
      onSnapshot: async () => ({ kind: "close" }),
    })).resolves.toEqual({ status: "closed" });
    expect(clientBudget.bytesUsed).toBeGreaterThan(usedAfterReject);
    expect(clientBudget.remainingBytes).toBeGreaterThan(0);
    expect(createSession).toHaveBeenCalledTimes(2);
    expect(closedSessions[0]).toHaveBeenCalledOnce();
    expect(closedSessions[1]).toHaveBeenCalledOnce();
    expect(diagnostics).not.toContainEqual({ stage: "snapshot_capture", causeCode: "capture_budget_exceeded" });
  });

  it("limits concurrent sessions to the configured capacity", async () => {
    directory = await makeDirectory();
    let releaseFirst: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const diagnostics: unknown[] = [];
    const createSession = vi.fn(async () => {
      await gate;
      return session();
    });
    server = await start(directory, { createSession, maxConnections: 1, onDiagnostic: (event) => diagnostics.push(event) });
    const first = await connect(directory);
    const second = await connect(directory);
    sockets = [first, second];
    await send(first, { protocolVersion: 1, kind: "start", scenario: "reject", analysisId, runId, requestId, hostname: "example.com", targetUrl });
    await send(second, { protocolVersion: 1, kind: "start", analysisId, runId, requestId, hostname: "example.com", targetUrl, scenario: "reject" }).catch(() => undefined);
    await expect(readFrame(second)).rejects.toThrow();
    expect(diagnostics).toContainEqual({
      stage: "transport", causeCode: "capture_protocol_failed", stateReason: "concurrent_connection_limit",
    });
    releaseFirst?.();
    first.destroy();
    await waitFor(() => expect(createSession).toHaveBeenCalledTimes(1));
  });

  it("round-trips through the real client and gives an orderly EOF after a not-applied action", async () => {
    directory = await makeDirectory();
    const close = vi.fn(async () => undefined);
    server = await start(directory, {
      createSession: async () => ({
        captureSnapshot: async () => ({
          phase: "before_consent", turnId: 1, viewport: { width: 800, height: 600 },
          nodes: [{ role: "button", text: selection.label, states: { disabled: false } }], png,
        }),
        apply: async () => ({ status: "not_applied", causeCode: "consent_control_not_actionable" }),
        close,
      }),
    });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));
    const result = await runPublicAuditCaptureBridgeClientV1({
      socketPath: join(directory, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId,
      runId,
      requestId: genericRequestId,
      hostname: "example.com",
      targetUrl,
      scenario: "reject",
      signal: new AbortController().signal,
      onSnapshot: async (snapshot) => ({
        protocolVersion: 1, kind: "reject", requestId: snapshot.requestId, turnId: 1,
        snapshotId: snapshot.snapshotId, phase: "before_consent", selection,
      }),
    });
    expect(result).toEqual({ status: "not_applied", causeCode: "consent_control_not_actionable" });
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  });

  it("keeps the logical capture slot occupied if session cleanup fails", async () => {
    directory = await makeDirectory();
    const cleanupFailure = vi.fn(async () => { throw new Error("private_cleanup_detail"); });
    const createSession = vi.fn(async () => ({ ...session(), close: cleanupFailure }));
    const diagnostics: unknown[] = [];
    server = await start(directory, { createSession, onDiagnostic: (event) => diagnostics.push(event) });
    const endpointStat = await stat(join(directory, "capture-bridge.sock"));
    const runCloseOnly = (candidateAnalysisId: string, scenario: "reject" | "accept_withdraw") => runPublicAuditCaptureBridgeClientV1({
      socketPath: join(directory!, "capture-bridge.sock"),
      expectedSocketUid: process.getuid?.() ?? 0,
      expectedSocketGid: endpointStat.gid,
      analysisId: candidateAnalysisId,
      runId,
      requestId: candidateAnalysisId === analysisId ? genericRequestId : secondGenericRequestId,
      hostname: "example.com",
      targetUrl,
      scenario,
      signal: new AbortController().signal,
      onSnapshot: async () => ({ kind: "close" }),
    });

    await expect(runCloseOnly(analysisId, "reject")).resolves.toEqual({ status: "closed" });
    await waitFor(() => expect(cleanupFailure).toHaveBeenCalledOnce());
    expect(diagnostics).toContainEqual({ stage: "cleanup", causeCode: "capture_cleanup_failed" });
    await expect(runCloseOnly(secondAnalysisId, "reject")).rejects.toThrow();
    expect(createSession).toHaveBeenCalledOnce();
  });
});

async function start(
  directory: string,
  overrides: Partial<PublicAuditCaptureBridgeServerV1Options> = {},
): Promise<Awaited<ReturnType<typeof listenPublicAuditCaptureBridgeServerV1>>> {
  const directoryStats = await stat(directory);
  const sessionTimeoutMs = overrides.sessionTimeoutMs ?? 2_000;
  const rendezvousRegistry = overrides.rendezvousRegistry ??
    createRegistry([[analysisId, genericRequestId]], sessionTimeoutMs);
  return listenPublicAuditCaptureBridgeServerV1({
    socketPath: join(directory, "capture-bridge.sock"),
    socketUid: process.getuid?.() ?? 0,
    socketGid: directoryStats.gid,
    rendezvousRegistry,
    authorizeHostname: async () => undefined,
    createSession: async () => session(),
    sessionTimeoutMs,
    ...overrides,
  });
}

function createRegistry(
  analyses: Array<[analysisId: string, genericRequestId: string]>,
  deadlineMs = 2_000,
): PublicAuditCaptureRendezvousRegistryV1 {
  const registry = new PublicAuditCaptureRendezvousRegistryV1();
  for (const [registeredAnalysisId, registeredRequestId] of analyses) {
    registerAnalysis(registry, registeredAnalysisId, registeredRequestId, deadlineMs);
  }
  return registry;
}

function registerAnalysis(
  registry: PublicAuditCaptureRendezvousRegistryV1,
  registeredAnalysisId: string,
  registeredRequestId: string,
  deadlineMs = 2_000,
): void {
  const registration = registry.register({
    analysisId: registeredAnalysisId,
    hostname: "example.com",
    genericRequestId: registeredRequestId,
    signal: new AbortController().signal,
    deadlineAt: Date.now() + deadlineMs,
  });
  if (!registration) throw new Error("test_rendezvous_registration_failed");
  registration.markGenericTerminal();
}

function session(): PublicAuditCaptureBridgeSessionV1 {
  let captured = false;
  return {
    captureSnapshot: async () => {
      if (captured) return { phase: "rejected", turnId: 2, viewport: { width: 1280, height: 800 }, nodes: [], png };
      captured = true;
      return { phase: "before_consent", turnId: 1, viewport: { width: 1280, height: 800 }, nodes: [], png };
    },
    apply: async () => ({ status: "applied", causeCode: null }),
    close: async () => undefined,
  };
}

async function makeDirectory(): Promise<string> { return mkdtemp(join(tmpdir(), "ds-capture-bridge-")); }

async function connect(directory: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(join(directory, "capture-bridge.sock"));
    socket.once("connect", () => resolve(socket));
    socket.once("error", reject);
  });
}

async function send(socket: Socket, value: unknown): Promise<void> {
  const budget = createPublicAuditCaptureBridgeByteBudgetV1();
  const frame = encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from(JSON.stringify(value)), budget);
  await new Promise<void>((resolve, reject) => socket.write(frame, (error) => error ? reject(error) : resolve()));
}

async function sendMany(socket: Socket, values: unknown[]): Promise<void> {
  const budget = createPublicAuditCaptureBridgeByteBudgetV1();
  const frames = values.map((value) => encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from(JSON.stringify(value)), budget));
  await new Promise<void>((resolve, reject) => socket.write(Buffer.concat(frames), (error) => error ? reject(error) : resolve()));
}

const readers = new WeakMap<Socket, ReturnType<typeof createPublicAuditCaptureBridgeFrameDecoderV1>>();
const queues = new WeakMap<Socket, PublicAuditCaptureBridgeFrameV1[]>();
async function readFrame(socket: Socket): Promise<PublicAuditCaptureBridgeFrameV1> {
  let decoder = readers.get(socket);
  if (!decoder) {
    decoder = createPublicAuditCaptureBridgeFrameDecoderV1(createPublicAuditCaptureBridgeByteBudgetV1());
    readers.set(socket, decoder);
    queues.set(socket, []);
  }
  const queue = queues.get(socket)!;
  if (queue.length) return queue.shift()!;
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      try {
        queue.push(...decoder!.feed(chunk));
        if (queue.length) {
          socket.removeListener("data", onData);
          resolve(queue.shift()!);
        }
      } catch (error) { socket.removeListener("data", onData); reject(error); }
    };
    socket.once("error", reject);
    socket.once("close", () => reject(new Error("socket_closed")));
    socket.on("data", onData);
  });
}

async function readControl(socket: Socket): Promise<Record<string, unknown>> {
  const frame = await readFrame(socket);
  if (frame.type !== "control") throw new Error("expected_control");
  return JSON.parse(frame.payload.toString("utf8")) as Record<string, unknown>;
}

async function readSnapshot(socket: Socket): Promise<{ control: Record<string, unknown>; png: Buffer }> {
  const control = await readControl(socket);
  const image = await readFrame(socket);
  if (image.type !== "png") throw new Error("expected_png");
  return { control, png: image.payload };
}

async function waitFor(assertion: () => void): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try { assertion(); return; } catch (error) { lastError = error; await new Promise((resolve) => setTimeout(resolve, 10)); }
  }
  throw lastError;
}
