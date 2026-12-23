import { EventEmitter } from "node:events";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { MAX_DOCKER_COMMAND_OUTPUT_BYTES, runDockerProcess } from "./docker-process-adapter.js";

describe("Docker process adapter", () => {
  it("adds the socket, passes stdin, and returns stdout including a final fragment", async () => {
    const child = new FakeChild();
    const spawnProcess = vi.fn(() => child.asChildProcess());
    child.onInputEnd = () => child.finish(0, "volume-id");
    await expect(runDockerProcess({
      dockerBinary: "/usr/bin/docker", dockerSocketPath: "/run/docker.sock",
      args: ["volume", "create", "name"], input: "request-body", timeoutMs: 1_000,
      spawnProcess, classifyFailure: () => "classified",
    })).resolves.toBe("volume-id");
    expect(spawnProcess).toHaveBeenCalledWith("/usr/bin/docker", ["--host", "unix:///run/docker.sock", "volume", "create", "name"], { stdio: ["pipe", "pipe", "pipe"] });
    expect(child.stdinText()).toBe("request-body");
  });

  it("forwards progress events and preserves unknown JSON and unterminated stdout", async () => {
    const child = new FakeChild();
    const progress = vi.fn();
    child.onInputEnd = () => child.finish(0,
      '{"protocolVersion":1,"requestId":"r1","progressEvent":{"aspect":"privacy","state":"running"}}\n' +
      '{"protocolVersion":2,"event":"unknown"}\nfinal-fragment');
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], timeoutMs: 1_000,
      spawnProcess: vi.fn(() => child.asChildProcess()), classifyFailure: () => "classified", onProgress: progress,
    })).resolves.toBe('{"protocolVersion":2,"event":"unknown"}\nfinal-fragment');
    expect(progress).toHaveBeenCalledWith({ aspect: "privacy", state: "running" });
  });

  it("routes V2 progress lines in flight and keeps them out of the final output", async () => {
    const child = new FakeChild();
    const lines: string[] = [];
    const first = '{"protocolVersion":1,"requestId":"r1","progress":{"stage":"target_resolution","code":"completed"}}';
    const second = '{"protocolVersion":1,"requestId":"r1","progress":{"stage":"navigation","code":"started"}}';
    child.onInputEnd = () => child.finish(0, `${first}\n${second}\n{"protocolVersion":1,"requestId":"r1","result":{}}`);

    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], timeoutMs: 1_000,
      spawnProcess: vi.fn(() => child.asChildProcess()), classifyFailure: () => "classified",
      onPublicAuditV2Progress: (line) => { lines.push(line); },
    })).resolves.toBe('{"protocolVersion":1,"requestId":"r1","result":{}}');
    expect(lines).toEqual([first, second]);
  });

  it("decodes stdout split inside a multi-byte character without corrupting the V2 output", async () => {
    const child = new FakeChild();
    const final = Buffer.from('{"protocolVersion":1,"requestId":"r1","label":"Configuración y aceptación"}', "utf8");
    const cut = final.indexOf(Buffer.from("ó", "utf8")) + 1;
    child.onInputEnd = () => {
      child.stdout.write(final.subarray(0, cut));
      child.stdout.write(final.subarray(cut));
      child.finish(0);
    };

    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], timeoutMs: 1_000,
      spawnProcess: vi.fn(() => child.asChildProcess()), classifyFailure: () => "classified",
      onPublicAuditV2Progress: () => undefined,
    })).resolves.toBe(final.toString("utf8"));
  });

  it("reports the exit code and the raw byte counts of stdout and stderr once the process closes", async () => {
    const child = new FakeChild();
    const onExit = vi.fn();
    child.onInputEnd = () => child.finish(0, "output-text", undefined, "warn");

    await runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], timeoutMs: 1_000,
      spawnProcess: vi.fn(() => child.asChildProcess()), classifyFailure: () => "classified",
      onPublicAuditV2Progress: () => undefined, onExit,
    });

    expect(onExit).toHaveBeenCalledExactlyOnceWith({ exitCode: 0, stdoutBytes: 11, stderrBytes: 4 });
  });

  it("fails the run when the V2 progress consumer rejects a line", async () => {
    const child = new FakeChild();
    child.onInputEnd = () => child.finish(0, '{"protocolVersion":1,"requestId":"r1","progress":{"stage":"navigation","code":"failed"}}\n');

    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], timeoutMs: 1_000,
      spawnProcess: vi.fn(() => child.asChildProcess()), classifyFailure: () => "classified",
      onPublicAuditV2Progress: () => { throw new Error("public_audit_v2_browser_output_invalid"); },
    })).rejects.toThrow("public_audit_v2_browser_output_invalid");
  });

  it("truncates retained stderr and emits allowlisted diagnostics before failure classification", async () => {
    const child = new FakeChild();
    const events: string[] = [];
    const allowed = '{"type":"performance_desktop_runtime_error","stage":"navigate","errorClass":"timeout"}';
    child.onInputEnd = () => {
      child.stderr.write(`${allowed}\n`);
      child.finish(1, "partial", undefined, "x".repeat(5_000));
    };
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], timeoutMs: 1_000,
      spawnProcess: vi.fn(() => child.asChildProcess()),
      classifyFailure: (stderr) => { events.push("classify"); expect(stderr.length).toBeLessThanOrEqual(4_096); return "docker_runtime_command_failed"; },
      onCommandFailure: (_command, stderr) => { events.push("diagnostic"); expect(stderr.length).toBeLessThanOrEqual(4_096); },
    })).rejects.toThrow("docker_runtime_command_failed");
    expect(events).toEqual(["diagnostic", "classify"]);
  });

  it("emits allowlisted runtime diagnostics before settling the command", async () => {
    const child = new FakeChild();
    const events: string[] = [];
    const allowed = '{"type":"performance_desktop_runtime_error","stage":"navigate","errorClass":"timeout"}';
    child.onInputEnd = () => child.finish(0, "ok", undefined, `${allowed}\n`);
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], timeoutMs: 1_000,
      spawnProcess: vi.fn(() => child.asChildProcess()), classifyFailure: () => "failed",
      onRuntimeDiagnostic: (event) => { events.push("runtime"); expect(event.type).toBe("performance_desktop_runtime_error"); },
      onCommandFailure: () => events.push("failure"),
    })).resolves.toBe("ok");
    expect(events).toEqual(["runtime"]);
  });

  it("accepts matching stderr only for nonzero exits", async () => {
    const nonzero = new FakeChild();
    nonzero.onInputEnd = () => nonzero.finish(1, "ok", undefined, "resource already absent");
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["rm"], timeoutMs: 1_000,
      spawnProcess: vi.fn(() => nonzero.asChildProcess()), classifyFailure: () => "failed",
      acceptNonZeroStderr: /resource already absent/u,
    })).resolves.toBe("ok");
    const zero = new FakeChild();
    zero.onInputEnd = () => zero.finish(0, "ok", undefined, "resource already absent");
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["rm"], timeoutMs: 1_000,
      spawnProcess: vi.fn(() => zero.asChildProcess()), classifyFailure: () => "failed",
      acceptNonZeroStderr: /never matches/u,
    })).resolves.toBe("ok");
  });

  it("kills the process when stdout exceeds the byte cap", async () => {
    const child = new FakeChild();
    child.onInputEnd = () => child.finish(0, "12345");
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["logs"], timeoutMs: 1_000,
      maxOutputBytes: 4, spawnProcess: vi.fn(() => child.asChildProcess()), classifyFailure: () => "failed",
    })).rejects.toThrow("docker_command_output_too_large");
    expect(child.killSignals).toEqual(["SIGTERM"]);
  });

  it("keeps the production output cap", () => expect(MAX_DOCKER_COMMAND_OUTPUT_BYTES).toBe(256 * 1024));

  it("sanitizes spawn errors", async () => {
    const child = new FakeChild();
    const spawnProcess = vi.fn(() => {
      queueMicrotask(() => child.emit("error", new Error("private path detail")));
      return child.asChildProcess();
    });
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["version"], timeoutMs: 1_000,
      spawnProcess, classifyFailure: () => "failed",
    })).rejects.toThrow("docker_runtime_unavailable");
  });

  it("terminates on abort and timeout", async () => {
    const abortChild = new FakeChild();
    const abort = new AbortController();
    const aborted = runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["logs"], timeoutMs: 1_000,
      signal: abort.signal, spawnProcess: vi.fn(() => abortChild.asChildProcess()), classifyFailure: () => "failed",
    });
    abort.abort();
    await expect(aborted).rejects.toThrow("request_aborted");
    expect(abortChild.killSignals).toEqual(["SIGTERM"]);
    const timeoutChild = new FakeChild();
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["logs"], timeoutMs: 5,
      spawnProcess: vi.fn(() => timeoutChild.asChildProcess()), classifyFailure: () => "failed",
    })).rejects.toThrow("docker_command_timeout");
    expect(timeoutChild.killSignals).toEqual(["SIGTERM"]);
  });

  it("treats a stdin error (EPIPE) as a Docker adapter failure without unhandled exceptions", async () => {
    const child = new FakeChild();
    const spawnProcess = vi.fn(() => {
      queueMicrotask(() => child.stdin.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" })));
      return child.asChildProcess();
    });
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], timeoutMs: 1_000,
      spawnProcess, classifyFailure: () => "failed",
    })).rejects.toThrow("docker_runtime_unavailable");
  });

  it("survives a real process that exits without reading a large stdin payload", async () => {
    const spawnProcess = vi.fn((_command: string, _args: string[], options: { stdio: ["pipe", "pipe", "pipe"] }) =>
      spawn(process.execPath, ["-e", "process.exit(0)"], options) as unknown as ChildProcessWithoutNullStreams);
    await expect(runDockerProcess({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], timeoutMs: 5_000,
      input: "x".repeat(8 * 1024 * 1024), spawnProcess, classifyFailure: () => "failed",
    })).rejects.toThrow("docker_runtime_unavailable");
  });
});

class FakeChild extends EventEmitter {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly killSignals: NodeJS.Signals[] = [];
  onInputEnd: (() => void) | undefined;
  private readonly receivedInput: Buffer[] = [];
  private closed = false;

  constructor() {
    super();
    this.stdin.on("data", (chunk: Buffer) => this.receivedInput.push(Buffer.from(chunk)));
    this.stdin.once("end", () => this.onInputEnd?.());
  }

  asChildProcess(): ChildProcessWithoutNullStreams {
    return this as unknown as ChildProcessWithoutNullStreams;
  }

  stdinText(): string { return Buffer.concat(this.receivedInput).toString("utf8"); }

  kill(signal: NodeJS.Signals = "SIGTERM"): boolean {
    this.killSignals.push(signal);
    this.finish(null, "", signal);
    return true;
  }

  finish(code: number | null, output = "", signal?: NodeJS.Signals, errorOutput = ""): void {
    if (this.closed) return;
    this.closed = true;
    if (output) this.stdout.write(output);
    this.stdout.end();
    if (errorOutput) this.stderr.write(errorOutput);
    this.stderr.end();
    queueMicrotask(() => this.emit("close", code, signal ?? null));
  }
}
