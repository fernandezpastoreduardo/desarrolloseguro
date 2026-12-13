import { describe, expect, it, vi } from "vitest";
import { runScanWorkerTasksV2 } from "./worker-composition.js";

describe("runScanWorkerTasksV2", () => {
  it("starts private, catalog and public loops concurrently with one forwarded shutdown signal", async () => {
    const controller = new AbortController();
    const started: string[] = [];
    const receivedSignals: AbortSignal[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const task = (name: string) => vi.fn(async (signal: AbortSignal) => {
      started.push(name);
      receivedSignals.push(signal);
      await gate;
    });
    const privateLoop = task("private");
    const catalogLoop = task("catalog");
    const publicLoop = task("public-v2");

    const running = runScanWorkerTasksV2(controller.signal, [privateLoop, catalogLoop, publicLoop]);
    await vi.waitFor(() => expect(started).toHaveLength(3));
    expect(started).toEqual(["private", "catalog", "public-v2"]);
    expect(receivedSignals[0]).toBe(receivedSignals[1]);
    expect(receivedSignals[1]).toBe(receivedSignals[2]);
    expect(receivedSignals[0]).not.toBe(controller.signal);
    controller.abort();
    expect(receivedSignals[0]?.aborted).toBe(true);
    release();
    await expect(running).resolves.toBeUndefined();
  });

  it("aborts other loops, waits for them to stop, then propagates a public loop failure", async () => {
    const controller = new AbortController();
    const failure = new Error("public-loop-failed");
    let siblingStopped = false;
    const running = runScanWorkerTasksV2(controller.signal, [
      async (signal) => {
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => {
          siblingStopped = true;
          resolve();
        }, { once: true }));
      },
      async () => { throw failure; },
    ]);
    await expect(running).rejects.toBe(failure);
    expect(siblingStopped).toBe(true);
  });

  it("rejects malformed signal or task lists before starting a loop", async () => {
    const task = vi.fn(async () => undefined);
    await expect(runScanWorkerTasksV2({} as AbortSignal, [task])).rejects.toThrow(
      "scan_worker_tasks_configuration_invalid",
    );
    await expect(runScanWorkerTasksV2(new AbortController().signal, [])).rejects.toThrow(
      "scan_worker_tasks_configuration_invalid",
    );
    expect(task).not.toHaveBeenCalled();
  });
});
