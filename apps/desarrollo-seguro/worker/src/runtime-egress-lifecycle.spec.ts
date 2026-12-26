import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import {
  initializeBrokerVolume,
  isSafeBrokerStartupFailure,
  MAX_BROKER_STARTUP_OUTPUT_BYTES,
  startBroker,
  stopPrivacyProxyAndReadStats,
  waitForBrokerReady,
  waitForPrivacyProxy,
  type RuntimeEgressDockerCommand,
  type RuntimeEgressSpawn,
} from "./runtime-egress-lifecycle.js";
import type { ChildProcessWithoutNullStreams } from "node:child_process";

const socketDirectory = "/run/development-security-egress";

describe("runtime egress lifecycle", () => {
  it("initializes the private socket volume with the broker image and isolated network", async () => {
    const runDocker = vi.fn(async () => "");
    const signal = new AbortController().signal;

    await initializeBrokerVolume({
      dockerBinary: "/usr/bin/docker",
      dockerSocketPath: "/run/docker.sock",
      brokerImage: "broker:test",
      volumeName: "development-security-job-123",
      signal,
    }, runDocker as unknown as RuntimeEgressDockerCommand);

    expect(runDocker).toHaveBeenCalledWith("/usr/bin/docker", [
      "run", "--rm", "--network", "none", "--user", "0:0",
      "--mount", `type=volume,source=development-security-job-123,target=${socketDirectory}`,
      "--entrypoint", "/bin/sh", "broker:test", "-c",
      `chown 1000:1000 ${socketDirectory} && chmod 0700 ${socketDirectory}`,
    ], undefined, signal, undefined, undefined, undefined, "/run/docker.sock");
  });

  it("starts the broker with the original restricted container arguments and protocol input", () => {
    const child = new FakeChild();
    const spawnProcess = vi.fn(() => child) as unknown as RuntimeEgressSpawn;
    const writeDiagnostic = vi.fn();

    const returned = startBroker({
      dockerBinary: "/usr/bin/docker",
      brokerImage: "broker:test",
      dockerSocketPath: "/run/docker.sock",
      brokerNetwork: "development-security-egress-net",
      brokerName: "development-security-broker-job123",
      volumeName: "development-security-job-job123",
      request: { hostname: "example.test", profileVersion: "domain-v5", targetPath: "/careers?x=1" },
    }, spawnProcess, writeDiagnostic);

    expect(returned).toBe(child);
    expect(spawnProcess).toHaveBeenCalledWith("/usr/bin/docker", [
      "--host", "unix:///run/docker.sock", "run", "--interactive",
      "--name", "development-security-broker-job123",
      "--network", "development-security-egress-net", "--read-only", "--user", "1000:1000",
      "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "64",
      "--memory", "256m", "--cpus", "0.5",
      "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
      "--mount", `type=volume,source=development-security-job-job123,target=${socketDirectory}`,
      "broker:test",
    ], { stdio: ["pipe", "pipe", "pipe"] });
    expect(child.stdinText).toBe(`${JSON.stringify({
      protocolVersion: 1,
      hostname: "example.test",
      profileVersion: "domain-v5",
      targetPath: "/careers?x=1",
    })}\n`);
    child.stderr.write('{"type":"network_probe_exception"}\n');
    expect(writeDiagnostic).toHaveBeenCalledExactlyOnceWith('{"type":"network_probe_exception"}\n');
  });

  it("omits the target path from legacy broker requests", () => {
    const child = new FakeChild();
    startBroker({
      dockerBinary: "docker", brokerImage: "broker:test", dockerSocketPath: "/run/docker.sock",
      brokerNetwork: "none", brokerName: "broker-1", volumeName: "volume-1",
      request: { hostname: "example.test", profileVersion: "domain-v4", targetPath: "/ignored" },
    }, vi.fn(() => child) as unknown as RuntimeEgressSpawn);
    expect(child.stdinText).toBe(`${JSON.stringify({ protocolVersion: 1, hostname: "example.test", profileVersion: "domain-v4" })}\n`);
  });

  it("waits for the proxy readiness event and keeps checking transient log errors", async () => {
    const signal = new AbortController().signal;
    const runDocker = vi.fn()
      .mockRejectedValueOnce(new Error("not started"))
      .mockResolvedValueOnce('booting\n{"event":"privacy_proxy_ready","port":3128}\n');

    await expect(waitForPrivacyProxy({
      dockerBinary: "docker", dockerSocketPath: "/run/docker.sock", containerName: "proxy-1", signal,
    }, runDocker as unknown as RuntimeEgressDockerCommand, { timeoutMs: 250, pollIntervalMs: 1 })).resolves.toBeUndefined();
    expect(runDocker).toHaveBeenCalledTimes(2);
    expect(runDocker).toHaveBeenLastCalledWith("docker", ["logs", "--tail", "20", "proxy-1"], undefined,
      signal, MAX_BROKER_STARTUP_OUTPUT_BYTES, true, 1_000, "/run/docker.sock");
  });

  it("reports proxy readiness timeout and honors an abort", async () => {
    const runDocker = vi.fn(async () => "starting");
    const options = { dockerBinary: "docker", dockerSocketPath: "/run/docker.sock", containerName: "proxy-1" };
    await expect(waitForPrivacyProxy({ ...options, signal: new AbortController().signal },
      runDocker as unknown as RuntimeEgressDockerCommand, { timeoutMs: 8, pollIntervalMs: 1 }))
      .rejects.toThrow("privacy_proxy_ready_timeout");

    const controller = new AbortController();
    controller.abort();
    await expect(waitForPrivacyProxy({ ...options, signal: controller.signal },
      runDocker as unknown as RuntimeEgressDockerCommand, { timeoutMs: 50, pollIntervalMs: 1 }))
      .rejects.toThrow("request_aborted");
  });

  it("stops the proxy and reads the last valid bounded stats JSONL record", async () => {
    const signal = new AbortController().signal;
    const runDocker = vi.fn()
      .mockResolvedValueOnce("stopped\n")
      .mockResolvedValueOnce([
        "not-json",
        '{"event":"privacy_proxy_stats","openedConnections":4,"receivedBytes":321,"budgetExceeded":false,"rejectedConnections":2}',
        "",
      ].join("\n"));

    await expect(stopPrivacyProxyAndReadStats({
      dockerBinary: "docker", dockerSocketPath: "/run/docker.sock", containerName: "proxy-1", signal,
    }, runDocker as unknown as RuntimeEgressDockerCommand)).resolves.toEqual({
      openedConnections: 4, receivedBytes: 321, budgetExceeded: false, rejectedConnections: 2,
    });
    expect(runDocker).toHaveBeenNthCalledWith(1, "docker", ["stop", "--time", "3", "proxy-1"], undefined,
      signal, MAX_BROKER_STARTUP_OUTPUT_BYTES, false, 10_000, "/run/docker.sock");
    expect(runDocker).toHaveBeenNthCalledWith(2, "docker", ["logs", "--tail", "20", "proxy-1"], undefined,
      signal, MAX_BROKER_STARTUP_OUTPUT_BYTES, true, 10_000, "/run/docker.sock");
  });

  it("returns null for invalid or missing stats and for stop/log command errors", async () => {
    const signal = new AbortController().signal;
    const invalidStats = vi.fn()
      .mockResolvedValueOnce("")
      .mockResolvedValueOnce('{"event":"privacy_proxy_stats","openedConnections":1.5,"receivedBytes":2,"budgetExceeded":false}\n');
    await expect(stopPrivacyProxyAndReadStats({
      dockerBinary: "docker", dockerSocketPath: "/run/docker.sock", containerName: "proxy-1", signal,
    }, invalidStats as unknown as RuntimeEgressDockerCommand)).resolves.toBeNull();

    const stopFailure = vi.fn().mockRejectedValue(new Error("private docker output"));
    await expect(stopPrivacyProxyAndReadStats({
      dockerBinary: "docker", dockerSocketPath: "/run/docker.sock", containerName: "proxy-1", signal,
    }, stopFailure as unknown as RuntimeEgressDockerCommand)).resolves.toBeNull();
  });

  // Caso real (25/12): el proxy paró en 544 ms y había volcado, pero `docker logs` tardó más del segundo concedido.
  it("reads the stats of a stopped proxy when the Docker daemon is slow", async () => {
    const stats = '{"event":"privacy_proxy_stats","openedConnections":4,"receivedBytes":321,"budgetExceeded":false,"rejectedConnections":2}';
    const slowDaemon = vi.fn(async (...input: Parameters<RuntimeEgressDockerCommand>) => {
      const [, args, , , , , timeoutMs] = input;
      const tookMs = args[0] === "stop" ? 6_000 : 4_000;
      if (tookMs > (timeoutMs ?? 0)) throw new Error("docker_command_timeout");
      return args[0] === "logs" ? stats : "";
    });
    await expect(stopPrivacyProxyAndReadStats({
      dockerBinary: "docker", dockerSocketPath: "/run/docker.sock", containerName: "proxy-1", signal: new AbortController().signal,
    }, slowDaemon)).resolves.toEqual({ openedConnections: 4, receivedBytes: 321, budgetExceeded: false, rejectedConnections: 2 });
  });

  // Sin esta línea, "proxy_stats_unavailable" no dice si falló la parada, la lectura o si el proxy murió sin volcar.
  it.each([
    ["stop", [new Error("docker_command_timeout")], { step: "stop", code: "docker_command_timeout" }],
    ["logs", ["", new Error("docker_command_timeout")], { step: "logs", code: "docker_command_timeout" }],
    ["stats_line", ["", "{\"event\":\"privacy_proxy_ready\",\"port\":3128}\n", "137 false\n"],
      { step: "stats_line", code: "stats_line_missing", containerExitCode: 137, oomKilled: false, logLines: 1 }],
  ])("says which step lost the proxy stats (%s)", async (_name, outputs, expected) => {
    const runDocker = vi.fn();
    for (const output of outputs as Array<string | Error>) {
      if (output instanceof Error) runDocker.mockRejectedValueOnce(output);
      else runDocker.mockResolvedValueOnce(output);
    }
    const lines: string[] = [];
    await expect(stopPrivacyProxyAndReadStats({
      dockerBinary: "docker", dockerSocketPath: "/run/docker.sock", containerName: "proxy-1", signal: new AbortController().signal,
    }, runDocker as unknown as RuntimeEgressDockerCommand, (line) => lines.push(line))).resolves.toBeNull();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ type: "privacy_proxy_stats_unavailable", ...(expected as object) });
    expect(lines[0]).not.toContain("proxy-1");
  });

  it("accepts the exact broker ready JSONL line across chunks", async () => {
    const child = new FakeChild();
    const promise = waitForBrokerReady(child as unknown as ChildProcessWithoutNullStreams,
      new AbortController().signal, 100);
    child.stdout.write('{"protocolVersion":1,"state":');
    child.stdout.write('"ready"}\n');
    await expect(promise).resolves.toBeUndefined();
  });

  it("classifies abort, timeout, output overflow, Docker stderr, and exit states", async () => {
    const ready = new FakeChild();
    await expect(waitForBrokerReady(ready as unknown as ChildProcessWithoutNullStreams,
      new AbortController().signal, 5)).rejects.toThrow("runtime_broker_ready_timeout");

    const aborted = new FakeChild();
    const controller = new AbortController();
    controller.abort();
    await expect(waitForBrokerReady(aborted as unknown as ChildProcessWithoutNullStreams, controller.signal, 50))
      .rejects.toThrow("request_aborted");

    const overflow = new FakeChild();
    const overflowResult = waitForBrokerReady(overflow as unknown as ChildProcessWithoutNullStreams,
      new AbortController().signal, 100);
    overflow.stdout.write(Buffer.alloc(MAX_BROKER_STARTUP_OUTPUT_BYTES + 1));
    await expect(overflowResult).rejects.toThrow("runtime_coordinator_unavailable");

    const dockerFailure = new FakeChild();
    const dockerFailureResult = waitForBrokerReady(dockerFailure as unknown as ChildProcessWithoutNullStreams,
      new AbortController().signal, 100);
    dockerFailure.stderr.write("Error response from daemon: network not found\n");
    dockerFailure.emit("close", 1, null);
    await expect(dockerFailureResult).rejects.toThrow("runtime_broker_network_missing");
    expect(isSafeBrokerStartupFailure("runtime_broker_network_missing")).toBe(true);
    expect(isSafeBrokerStartupFailure("secret daemon output")).toBe(false);

    for (const [exitCode, signalName, expected] of [
      [125, null, "runtime_broker_container_start_failed"],
      [126, null, "runtime_broker_entrypoint_failed"],
      [1, null, "runtime_broker_application_failed"],
      [null, "SIGKILL", "runtime_broker_process_killed"],
      [0, null, "runtime_broker_process_exited"],
    ] as const) {
      const child = new FakeChild();
      const result = waitForBrokerReady(child as unknown as ChildProcessWithoutNullStreams,
        new AbortController().signal, 100);
      child.emit("close", exitCode, signalName);
      await expect(result).rejects.toThrow(expected);
    }
  });
});

class FakeChild extends EventEmitter {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  private input = "";

  constructor() {
    super();
    this.stdin.on("data", (chunk: Buffer) => { this.input += chunk.toString("utf8"); });
  }

  get stdinText(): string { return this.input; }
}
