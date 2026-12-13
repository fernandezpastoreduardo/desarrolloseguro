import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import {
  createLabExecutorV2LocalDockerClient,
  isValidatedLabExecutorV2LocalDockerClient,
} from "./lab-executor-v2-local-docker-client.mjs";

const ENDPOINT = "unix:///var/run/docker.sock";
const SECRET = "do-not-forward-this";

function mockExec({ endpoint = ENDPOINT, apiVersion = "1.56", context = "desktop-linux", failRun = null } = {}) {
  const calls = [];
  const execFile = (binary, args, options, callback) => {
    calls.push({ binary, args: [...args], options: { ...options, env: { ...options.env } } });
    if (failRun && args.join(" ") === failRun.args) {
      const error = Object.assign(new Error(SECRET), { code: failRun.code, stdout: failRun.stdout, stderr: failRun.stderr });
      callback(error, failRun.stdout, failRun.stderr);
    } else if (args[0] === "context" && args[1] === "show") callback(null, `${context}\n`, "");
    else if (args[0] === "context" && args[1] === "inspect") callback(null, JSON.stringify(endpoint), "");
    else if (args[0] === "version") callback(null, JSON.stringify({ ApiVersion: apiVersion }), "");
    else callback(null, "stdout", "stderr");
  };
  return { calls, execFile };
}

test("explicit Docker context wins over DOCKER_HOST and pins later calls to its local endpoint", async () => {
  const mock = mockExec();
  const client = await createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin", HOME: "/home/test", DOCKER_CONFIG: "/home/test/.docker", DOCKER_CONTEXT: "desktop-linux", DOCKER_HOST: "tcp://ignored.example:2376", DOCKER_API_VERSION: "1.53", OPENAI_API_KEY: SECRET },
    execFile: mock.execFile,
    maxBufferBytes: 64 * 1024,
  });
  assert.equal(isValidatedLabExecutorV2LocalDockerClient(client), true);
  assert.deepEqual(await client.run(["images"]), { stdout: "stdout", stderr: "stderr" });
  const contextInspect = mock.calls.find(({ args }) => args[0] === "context" && args[1] === "inspect");
  assert.deepEqual(contextInspect.args, ["context", "inspect", "desktop-linux", "--format", "{{json .Endpoints.docker.Host}}"]);
  assert.equal(contextInspect.options.env.DOCKER_HOST, undefined);
  const version = mock.calls.find(({ args }) => args[0] === "version");
  assert.equal(version.options.env.DOCKER_HOST, ENDPOINT);
  assert.equal(version.options.env.DOCKER_CONTEXT, undefined);
  const command = mock.calls.at(-1);
  assert.equal(command.options.shell, false);
  assert.equal(command.options.windowsHide, true);
  assert.equal(command.options.encoding, "utf8");
  assert.equal(command.options.maxBuffer, 64 * 1024);
  assert.equal(command.options.env.LC_ALL, "C");
  assert.equal(command.options.env.OPENAI_API_KEY, undefined);
});

test("only a client created after local endpoint and API preflight carries private provenance", async () => {
  const mock = mockExec();
  const validatedClient = await createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin", DOCKER_HOST: ENDPOINT },
    execFile: mock.execFile,
  });
  assert.equal(isValidatedLabExecutorV2LocalDockerClient(validatedClient), true);
  assert.equal(isValidatedLabExecutorV2LocalDockerClient({ run: async () => ({ stdout: "", stderr: "" }) }), false);
  assert.equal(isValidatedLabExecutorV2LocalDockerClient(Object.create(validatedClient)), false);
  assert.equal(isValidatedLabExecutorV2LocalDockerClient(null), false);
  assert.equal(mock.calls.some(({ args }) => args[0] === "version"), true);
});

test("uses DOCKER_HOST when no explicit context and resolves the current context otherwise", async () => {
  const direct = mockExec();
  const directClient = await createLabExecutorV2LocalDockerClient({ dockerEnvironment: { PATH: "/bin", DOCKER_HOST: ENDPOINT }, execFile: direct.execFile, maxBufferBytes: 256 * 1024 });
  await directClient.run(["inspect", "x"]);
  assert.ok(!direct.calls.some(({ args }) => args[0] === "context"));

  const current = mockExec();
  await createLabExecutorV2LocalDockerClient({ dockerEnvironment: { PATH: "/bin" }, execFile: current.execFile, maxBufferBytes: 64 * 1024 });
  assert.ok(current.calls.some(({ args }) => args[0] === "context" && args[1] === "show"));
  assert.ok(current.calls.some(({ args }) => args[0] === "context" && args[1] === "inspect" && args[2] === "desktop-linux"));
});

test("rejects remote contexts and unsupported or invalid Engine API before exposing a client", async (t) => {
  for (const [name, options, code] of [
    ["remote endpoint", { endpoint: "tcp://remote.example:2376" }, "executor_v2_docker_endpoint_not_local"],
    ["unsupported API", { apiVersion: "1.40" }, "executor_v2_engine_api_unsupported"],
    ["malformed API", { apiVersion: "not-an-api" }, "executor_v2_engine_api_invalid"],
  ]) {
    await t.test(name, async () => {
      const mock = mockExec(options);
      await assert.rejects(createLabExecutorV2LocalDockerClient({ dockerEnvironment: { PATH: "/bin" }, execFile: mock.execFile }), { message: code });
      assert.ok(!mock.calls.some(({ args }) => args[0] !== "context" && args[0] !== "version"));
    });
  }
});

test("run enforces operation-specific timeouts and the configured output bound", async () => {
  const mock = mockExec();
  const client = await createLabExecutorV2LocalDockerClient({ dockerEnvironment: { PATH: "/bin" }, execFile: mock.execFile, maxBufferBytes: 64 * 1024 });
  await client.run(["version"]);
  await assert.rejects(client.run(["inspect"], { timeoutMs: 15_001 }), { message: "local_docker_client_timeout_invalid" });
  await assert.rejects(client.run(["images"], { timeoutMs: 300_000 }), { message: "local_docker_client_timeout_invalid" });
  await client.run(["build", "--quiet"], { timeoutMs: 300_000 });
  await assert.rejects(client.run(["build"], { timeoutMs: 300_001 }), { message: "local_docker_client_timeout_invalid" });
  assert.equal(mock.calls.find(({ args }) => args[0] === "version")?.options.maxBuffer, 64 * 1024);
  assert.ok(mock.calls.some(({ args, options }) => args[0] === "build" && options.timeout === 300_000 && options.maxBuffer === 64 * 1024));
});

test("the output bound applies to stdout plus stderr together", async () => {
  let emitLargeOutput = false;
  const execFile = (binary, args, options, callback) => {
    if (args[0] === "context" && args[1] === "show") return callback(null, "desktop-linux\n", "");
    if (args[0] === "context" && args[1] === "inspect") return callback(null, JSON.stringify(ENDPOINT), "");
    if (args[0] === "version") return callback(null, JSON.stringify({ ApiVersion: "1.56" }), "");
    callback(null, emitLargeOutput ? "x".repeat(40 * 1024) : "stdout", emitLargeOutput ? "y".repeat(30 * 1024) : "stderr");
  };
  const client = await createLabExecutorV2LocalDockerClient({ dockerEnvironment: { PATH: "/bin" }, execFile, maxBufferBytes: 64 * 1024 });
  emitLargeOutput = true;
  await assert.rejects(client.run(["images"]), { message: "local_docker_client_output_limit_exceeded" });
});

test("preflight calls preserve the initialization AbortSignal and stop before the next stage", async () => {
  const controller = new globalThis.AbortController();
  const calls = [];
  const execFile = (binary, args, options, callback) => {
    calls.push({ args, options });
    if (args[0] === "context" && args[1] === "show") {
      controller.abort();
      callback(null, "desktop-linux\n", "");
    } else callback(null, "unexpected", "");
  };
  await assert.rejects(createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin" }, execFile, signal: controller.signal,
  }), { message: "local_docker_client_aborted" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.signal, controller.signal);
});

test("validates argv and signal before invoking execFile", async () => {
  const mock = mockExec();
  const client = await createLabExecutorV2LocalDockerClient({ dockerEnvironment: { PATH: "/bin" }, execFile: mock.execFile, maxBufferBytes: 64 * 1024 });
  for (const args of [[], ["inspect\0x"], ["inspect", 1], "inspect"]) {
    await assert.rejects(client.run(args), { message: "local_docker_client_argv_invalid" });
  }
  await assert.rejects(client.run(["inspect"], { signal: {} }), { message: "local_docker_client_signal_invalid" });
  assert.equal(mock.calls.filter(({ args }) => args[0] !== "context" && args[0] !== "version").length, 0);
});

test("command failure exposes only a fixed enumerable error and non-enumerable exact classification fields", async () => {
  const mock = mockExec({ failRun: { args: "network inspect abc", code: 1, stdout: "[]\n", stderr: "Error response from daemon: network abc not found\n" } });
  const client = await createLabExecutorV2LocalDockerClient({ dockerEnvironment: { PATH: "/bin" }, execFile: mock.execFile, maxBufferBytes: 256 * 1024 });
  await assert.rejects(client.run(["network", "inspect", "abc"]), (error) => {
    assert.equal(error.message, "local_docker_client_command_failed");
    assert.equal(error.dockerExitCode, 1);
    assert.equal(error.dockerStdout, "[]\n");
    assert.equal(error.dockerStderr, "Error response from daemon: network abc not found\n");
    assert.equal(JSON.stringify(error).includes(SECRET), false);
    assert.equal(Object.keys(error).includes("dockerStderr"), false);
    return true;
  });
});

test("spawnAttached pins the local environment, uses exact ID argv and closes stdin immediately", async () => {
  const mock = mockExec();
  const calls = [];
  const child = createChild();
  const client = await createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin", DOCKER_HOST: ENDPOINT, CLOUD_TOKEN: SECRET },
    execFile: mock.execFile,
    spawn: (binary, args, options) => { calls.push({ binary, args, options }); return child; },
  });
  const id = "a".repeat(64);
  assert.equal(client.spawnAttached(id), child);
  assert.deepEqual(calls[0].args, ["start", "--attach", "--interactive", id]);
  assert.equal(calls[0].binary, "docker");
  assert.equal(calls[0].options.shell, false);
  assert.equal(calls[0].options.windowsHide, true);
  assert.deepEqual(calls[0].options.stdio, ["pipe", "pipe", "pipe"]);
  assert.deepEqual(calls[0].options.env, { PATH: "/bin", DOCKER_HOST: ENDPOINT, LC_ALL: "C" });
  assert.equal(child.stdinEnded, true);
});

test("spawnAttachedOpenStdin uses the same fixed argv and preserves the writable protocol channel", async () => {
  const mock = mockExec();
  const calls = [];
  const child = createChild();
  const client = await createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin", DOCKER_HOST: ENDPOINT },
    execFile: mock.execFile,
    spawn: (binary, args, options) => { calls.push({ binary, args, options }); return child; },
  });
  const id = "b".repeat(64);
  assert.equal(client.spawnAttachedOpenStdin(id), child);
  assert.deepEqual(calls[0].args, ["start", "--attach", "--interactive", id]);
  assert.equal(child.stdinEnded, undefined);
  assert.equal(child.stdin.writableEnded, false);
  assert.equal(typeof child.stdin.end, "function");
  child.stdin.end();
  assert.equal(child.stdinEnded, true);
});

test("spawnAttached rejects arbitrary command selectors before spawning", async () => {
  const mock = mockExec();
  let spawnCalls = 0;
  const client = await createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin", DOCKER_HOST: ENDPOINT },
    execFile: mock.execFile,
    spawn: () => { spawnCalls += 1; return createChild(); },
  });
  for (const id of ["short", "A".repeat(64), "a".repeat(63), "a".repeat(64) + "\n"]) {
    assert.throws(() => client.spawnAttached(id), { message: "local_docker_client_argv_invalid" });
  }
  assert.equal(spawnCalls, 0);
});

test("spawnAttached preserves an unusable spawned child for ownership reconciliation", async () => {
  const mock = mockExec();
  const brokenChild = createChild();
  brokenChild.stdout = {};
  const client = await createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin", DOCKER_HOST: ENDPOINT },
    execFile: mock.execFile,
    spawn: () => brokenChild,
  });
  assert.throws(() => client.spawnAttached("a".repeat(64)), (error) => {
    assert.equal(error.message, "local_docker_client_stream_invalid");
    assert.equal(error.unusableChild, brokenChild);
    assert.equal(JSON.stringify(error).includes(SECRET), false);
    return true;
  });
});

function createChild() {
  const child = new EventEmitter();
  child.stdin = new EventEmitter();
  child.stdin.writableEnded = false;
  child.stdin.end = () => { child.stdinEnded = true; child.stdin.writableEnded = true; };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => true;
  return child;
}
