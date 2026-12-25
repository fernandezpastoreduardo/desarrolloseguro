import { EventEmitter } from "node:events";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DOCKER_CLEANUP_ATTEMPTS,
  DOCKER_CLEANUP_COMMAND_TIMEOUT_MS,
  DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS,
  DOCKER_CLEANUP_RETRY_DELAY_MS,
  isBrokerCleanupComplete,
  removeContainer,
  removeNetwork,
  removeVolume,
  runDockerCleanup,
  waitForChildClose,
} from "./runtime-resource-cleanup.js";
import type { RuntimeDiagnosticEvent } from "./runtime-diagnostics.js";

afterEach(() => vi.useRealTimers());

describe("runtime resource cleanup", () => {
  it("uses the exact Docker arguments and accepts only the absent-container response", async () => {
    const runDocker = vi.fn().mockResolvedValue("");
    const diagnostic = vi.fn();

    await expect(removeContainer("docker", "worker-1", "/run/docker.sock", "executor_container_cleanup", diagnostic, runDocker))
      .resolves.toBe(true);

    expect(runDocker).toHaveBeenCalledTimes(1);
    const call = runDocker.mock.calls[0]!;
    expect(call.slice(0, 8)).toEqual([
      "docker", ["rm", "--force", "worker-1"], undefined, undefined,
      undefined, false, DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS, "/run/docker.sock",
    ]);
    expect((call[8] as RegExp).test("Error response from daemon: No such container: worker-1")).toBe(true);
    expect(diagnostic).not.toHaveBeenCalled();
  });

  it("uses the volume and network absence patterns as successful removals", async () => {
    const runDocker = vi.fn().mockResolvedValue("");
    const diagnostic = vi.fn();

    await expect(removeVolume("docker", "volume-1", "/run/docker.sock", diagnostic, runDocker)).resolves.toBe(true);
    await expect(removeNetwork("docker", "network-1", "/run/docker.sock", diagnostic, runDocker)).resolves.toBe(true);

    expect(runDocker.mock.calls[0]?.[1]).toEqual(["volume", "rm", "volume-1"]);
    expect((runDocker.mock.calls[0]?.[8] as RegExp).test("no such volume")).toBe(true);
    expect(runDocker.mock.calls[1]?.[1]).toEqual(["network", "rm", "network-1"]);
    expect((runDocker.mock.calls[1]?.[8] as RegExp).test("not found")).toBe(true);
  });

  it("retries three times with bounded diagnostics and returns false after exhaustion", async () => {
    vi.useFakeTimers();
    const runDocker = vi.fn().mockRejectedValue(new Error("docker_resource_in_use"));
    const diagnostics: RuntimeDiagnosticEvent[] = [];

    const cleanup = runDockerCleanup(
      "docker", ["network", "rm", "network-1"], "/run/docker.sock", /not found/iu,
      "executor_container_cleanup", (event) => diagnostics.push(event), runDocker,
    );
    await vi.runAllTimersAsync();

    await expect(cleanup).resolves.toBe(false);
    expect(runDocker).toHaveBeenCalledTimes(DOCKER_CLEANUP_ATTEMPTS);
    expect(DOCKER_CLEANUP_RETRY_DELAY_MS).toBe(100);
    expect(diagnostics).toEqual([
      { type: "runtime_diagnostic", stage: "executor_container_cleanup", code: "runtime_cleanup_retry", attempt: 1, causeCode: "docker_resource_in_use", operation: "network_rm", timeoutMs: 3000 },
      { type: "runtime_diagnostic", stage: "executor_container_cleanup", code: "runtime_cleanup_retry", attempt: 2, causeCode: "docker_resource_in_use", operation: "network_rm", timeoutMs: 3000 },
      { type: "runtime_diagnostic", stage: "executor_container_cleanup", code: "runtime_cleanup_failed", attempt: 3, causeCode: "docker_resource_in_use", operation: "network_rm", timeoutMs: 3000 },
    ]);
  });

  it("names the closed operation and the configured timeout when a cleanup command times out", async () => {
    vi.useFakeTimers();
    const runDocker = vi.fn().mockRejectedValue(new Error("docker_command_timeout"));
    const diagnostics: RuntimeDiagnosticEvent[] = [];

    const cleanup = runDockerCleanup(
      "docker", ["rm", "--force", "container-1"], "/run/docker.sock", /no such container:/iu,
      "executor_container_cleanup", (event) => diagnostics.push(event), runDocker,
    );
    await vi.runAllTimersAsync();

    await expect(cleanup).resolves.toBe(false);
    expect(diagnostics[0]).toEqual({
      type: "runtime_diagnostic", stage: "executor_container_cleanup", code: "runtime_cleanup_retry", attempt: 1,
      causeCode: "docker_command_timeout", operation: "container_rm", timeoutMs: DOCKER_CLEANUP_COMMAND_TIMEOUT_MS,
    });
    expect(JSON.stringify(diagnostics)).not.toContain("container-1");
  });

  it("logs each forced removal with its operation, result and duration, never the resource name", async () => {
    const runDocker = vi.fn()
      .mockRejectedValueOnce(new Error("docker_command_timeout"))
      .mockResolvedValueOnce("");
    const logs: unknown[] = [];

    await expect(removeContainer(
      "docker", "worker-1", "/run/docker.sock", "executor_container_cleanup", vi.fn(), runDocker, (event) => logs.push(event),
    )).resolves.toBe(true);

    expect(logs).toEqual([
      {
        type: "runtime_cleanup_command", operation: "container_rm", stage: "executor_container_cleanup", attempt: 1,
        result: "failed", causeCode: "docker_command_timeout", durationMs: expect.any(Number), timeoutMs: DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS,
      },
      {
        type: "runtime_cleanup_command", operation: "container_rm", stage: "executor_container_cleanup", attempt: 2,
        result: "removed", durationMs: expect.any(Number), timeoutMs: DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS,
      },
    ]);
    expect(JSON.stringify(logs)).not.toContain("worker-1");
  });

  it("confirms a slow forced rm only when the daemon reports the container absent", async () => {
    vi.useFakeTimers();
    // Daemon falso: la eliminación forzada de worker-1 tarda 15 s. El CLI del primer intento se corta al vencer
    // su timeout; mientras el daemon borra, responde «already in progress» (no confirma nada).
    const DAEMON_REMOVAL_MS = 15_000;
    let daemonRemoving = false;
    let daemonAbsent = false;
    let confirmation: string | null = null;
    const diagnostics: RuntimeDiagnosticEvent[] = [];
    const runDocker = vi.fn((
      _bin: string, _args: string[], _input?: string, _signal?: AbortSignal, _max?: number,
      _allowNonZero?: boolean, timeoutMs?: number, _sock?: string, accept?: RegExp,
    ): Promise<string> => {
      if (runDocker.mock.calls.length === 1) {
        daemonRemoving = true;
        setTimeout(() => { daemonRemoving = false; daemonAbsent = true; }, DAEMON_REMOVAL_MS);
        return new Promise<string>((_resolve, reject) => {
          setTimeout(() => reject(new Error("docker_command_timeout")), timeoutMs);
        });
      }
      const stderr = daemonAbsent
        ? "Error response from daemon: No such container: worker-1"
        : daemonRemoving
          ? "Error response from daemon: removal of container worker-1 is already in progress"
          : "";
      if (stderr === "") return Promise.resolve("");
      if (accept?.test(stderr)) {
        confirmation = stderr;
        return Promise.resolve("");
      }
      return Promise.reject(new Error("docker_removal_in_progress"));
    });

    const removed = removeContainer("docker", "worker-1", "/run/docker.sock", "executor_container_cleanup", (event) => diagnostics.push(event), runDocker);
    await vi.runAllTimersAsync();

    await expect(removed).resolves.toBe(true);
    expect(runDocker.mock.calls[0]?.[6]).toBe(DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS);
    // La confirmación solo vale cuando el daemon dice que ya no existe, no mientras «in progress».
    expect(confirmation).toContain("No such container: worker-1");
    expect(diagnostics.every((event) => event.code === "runtime_cleanup_retry")).toBe(true);
  });

  it("does not count a removal still in progress as removed when the budget runs out", async () => {
    vi.useFakeTimers();
    // Daemon que nunca termina dentro del presupuesto: ningún intento confirma la ausencia del contenedor.
    const runDocker = vi.fn((
      _bin: string, _args: string[], _input?: string, _signal?: AbortSignal, _max?: number,
      _allowNonZero?: boolean, _timeoutMs?: number, _sock?: string, accept?: RegExp,
    ): Promise<string> => {
      const stderr = "Error response from daemon: removal of container worker-1 is already in progress";
      if (accept?.test(stderr)) return Promise.resolve("");
      return Promise.reject(new Error("docker_removal_in_progress"));
    });
    const diagnostics: RuntimeDiagnosticEvent[] = [];

    const removed = removeContainer("docker", "worker-1", "/run/docker.sock", "executor_container_cleanup", (event) => diagnostics.push(event), runDocker);
    await vi.runAllTimersAsync();

    await expect(removed).resolves.toBe(false);
    expect(diagnostics.at(-1)).toEqual({
      type: "runtime_diagnostic", stage: "executor_container_cleanup", code: "runtime_cleanup_failed",
      attempt: expect.any(Number), causeCode: "docker_removal_in_progress", operation: "container_rm",
      timeoutMs: DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS,
    });
    expect(JSON.stringify(diagnostics)).not.toContain("worker-1");
  });

  it("accepts a process already closed or waits for its close event", async () => {
    const alreadyClosed = Object.assign(new EventEmitter(), { exitCode: 0, signalCode: null }) as ChildProcessWithoutNullStreams;
    const closing = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null }) as ChildProcessWithoutNullStreams;

    await expect(waitForChildClose(alreadyClosed, 10)).resolves.toBe(true);
    const result = waitForChildClose(closing, 1_000);
    closing.emit("close");
    await expect(result).resolves.toBe(true);
  });

  it("returns false when the child does not close before the timeout", async () => {
    vi.useFakeTimers();
    const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null }) as ChildProcessWithoutNullStreams;
    const result = waitForChildClose(child, 25);

    await vi.advanceTimersByTimeAsync(25);
    await expect(result).resolves.toBe(false);
  });

  it.each([
    [true, true, true],
    [true, false, true],
    [false, true, true],
    [false, false, false],
  ])("considers broker cleanup complete when either resource or process is gone", (containerRemoved, processClosed, expected) => {
    expect(isBrokerCleanupComplete(containerRemoved, processClosed)).toBe(expected);
  });
});
