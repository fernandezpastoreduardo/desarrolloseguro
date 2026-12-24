import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createPublicAuditV2NetworkStage } from "./public-audit-v2-network-stage.js";
import { createPublicAuditV2TransportRunner } from "./public-audit-v2-transport-runner.js";
import { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";
import { listenRuntimeCoordinator, type RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";
import { createPublicAuditV2ProgressSequence, type PublicAuditV2ProgressSink } from "./public-audit-v2-progress-sequence.js";
import type { PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";

const directories: string[] = [];
const closers: Array<() => Promise<void>> = [];

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("network progress chain (E-2b integration)", () => {
  it("delivers Localizar and Visitar live through the real coordinator socket, before the failure reaches the processor", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ds-network-progress-"));
    directories.push(directory);
    const directoryStat = await stat(directory);
    const socketPath = join(directory, "coordinator.sock");
    const requestsSeen: Array<Record<string, unknown>> = [];
    const runner: RuntimeCoordinatorRunner = {
      execute: async (request, _signal, _onProgress, onNetworkPhase) => {
        requestsSeen.push({ networkProgress: request.networkProgress });
        onNetworkPhase?.({ stage: "target_resolution", code: "completed" });
        onNetworkPhase?.({ stage: "navigation", code: "started" });
        throw new Error("executor_failed");
      },
    };
    const coordinator = await listenRuntimeCoordinator({
      socketPath,
      socketUid: directoryStat.uid,
      socketGid: directoryStat.gid,
      writeTrace: () => undefined,
    }, runner);
    closers.push(() => coordinator.close());

    const executor = new RuntimeCoordinatorExecutor({
      socketPath,
      expectedSocketUid: directoryStat.uid,
      expectedSocketGid: directoryStat.gid,
    });
    const events: Array<{ stage: string; code: string }> = [];
    const sink: PublicAuditV2ProgressSink = (progress) => { events.push(progress); };
    const stage = createPublicAuditV2NetworkStage({
      runner: createPublicAuditV2TransportRunner(executor),
      now: () => new Date("2026-12-22T10:00:00.000Z"),
      createId: () => "5f0f3c0e-7f7b-4a57-9d2e-0c5f1b6a9e11",
    });
    const claim = { analysisId: "123e4567-e89b-42d3-a456-426614174000", hostname: "example.org", targetUrl: null } as unknown as PublicAuditProcessorClaimV2;

    const outcome = await stage.measure(claim, new AbortController().signal, createPublicAuditV2ProgressSequence(sink));

    expect(requestsSeen).toEqual([{ networkProgress: true }]);
    expect(events).toEqual([
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "failed" },
    ]);
    expect(outcome).toEqual({
      outcome: "failed", analysisId: claim.analysisId, failureCode: "capture_failed", stage: "capture", failureCause: "network_run_failed",
    });
  });
});
