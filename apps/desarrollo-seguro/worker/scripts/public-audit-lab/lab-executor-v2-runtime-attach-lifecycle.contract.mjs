import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import test from "node:test";
import { createLabExecutorV2LocalDockerClient } from "./lab-executor-v2-local-docker-client.mjs";
import {
  rawExecutorPreStartInspection,
  rawExecutorRuntimeInspection,
  RUN_ID,
  RUN_PLAN,
  IMAGE_IDS,
  NETWORK_ADDRESSES,
  FIXTURE_IDENTITY,
  CERTIFICATE_DIRECTORY,
  CONTAINER_IDS,
} from "./lab-executor-v2-support-run-fixtures.mjs";
import { createLabExecutorV2ExecutorRuntimeAttachLifecycle } from "./lab-executor-v2-runtime-attach-lifecycle.mjs";

const PRIVATE_OUTPUT = "private Docker or process output";
const IMAGE_ID = IMAGE_IDS.executor;
const RUNTIME_IMAGE_IDS = { ...IMAGE_IDS, proxy: IMAGE_IDS.fixture };
const NETWORKS = { fixtureNetwork: "a".repeat(64), browserNetwork: "b".repeat(64) };

test("attaches only after fresh pre-start inspection and returns a fresh blocked runtime receipt", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events, state);
  const result = await createLabExecutorV2ExecutorRuntimeAttachLifecycle(inputFor(state, dockerClient, events));

  assert.equal(result.status, "runtime-attached", JSON.stringify({ result, events }));
  assert.equal(result.receipt.valid, true);
  assert.equal(result.receipt.phase, "runtime-attached");
  assert.equal(result.receipt.executorPidVerified, true);
  assert.equal(result.receipt.processesVerified, true);
  assert.deepEqual(events.filter((event) => !event.startsWith("docker:version")), [
    "inspect:pre-start", `spawn:${CONTAINER_IDS.executor}`, "inspect:runtime", `docker:top:${CONTAINER_IDS.executor}`,
  ]);
  assert.equal(events.some((event) => event.startsWith("docker:start") || event === "protocol:start"), false);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
  assert.equal(typeof result.handle.takeAttachedProcess, "function");
  assert.equal(state.child.stdin.writableEnded, false);
  assert.equal(result.handle.takeAttachedProcess(), state.child);
  assert.throws(() => result.handle.takeAttachedProcess(), { message: "executor_runtime_attach_process_unavailable" });
  assert.deepEqual(await result.handle.close(), { closed: true });
  assert.equal(state.child.stdin.writableEnded, true);
});

test("rejects stale executor-created receipt before attaching", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events, state);
  state.executorStage.receipt.container.id = "9".repeat(64);
  const result = await createLabExecutorV2ExecutorRuntimeAttachLifecycle(inputFor(state, dockerClient, events));

  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_runtime_attach_preflight_invalid");
  assert.equal(events.some((event) => event.startsWith("spawn:")), false);
});

test("rejects extra or Chromium process rows and never exposes raw process output", async () => {
  for (const processRows of [
    "PID COMMAND COMMAND\n4242 node node scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs\n4243 node node apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js\n4244 chromium chromium --headless",
    `raw ${PRIVATE_OUTPUT}`,
  ]) {
    const state = makeState({ processRows });
    const events = [];
    const dockerClient = await createValidatedDockerClient(events, state);
    const result = await createLabExecutorV2ExecutorRuntimeAttachLifecycle(inputFor(state, dockerClient, events));
    assert.equal(result.status, "failed");
    assert.equal(result.code, "executor_runtime_attach_inspection_invalid");
    assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
    if (!result.cleanupComplete) assert.equal(typeof result.handle?.close, "function");
  }
});

test("rejects a host PID that does not match the blocked wrapper process", async () => {
  const state = makeState({ processRows: "PID COMMAND COMMAND\n5555 node node scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs\n5556 node node apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js" });
  const events = [];
  const dockerClient = await createValidatedDockerClient(events, state);
  const result = await createLabExecutorV2ExecutorRuntimeAttachLifecycle(inputFor(state, dockerClient, events));
  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_runtime_attach_inspection_invalid");
});

test("fails closed and retries ownership cleanup after runtime drift", async () => {
  const state = makeState();
  state.runtime.rawInspections.executor[0].HostConfig.Privileged = true;
  state.cleanupQueue = [
    { closed: false, code: "executor_create_cleanup_failed" },
    { closed: true },
  ];
  const events = [];
  const dockerClient = await createValidatedDockerClient(events, state);
  const result = await createLabExecutorV2ExecutorRuntimeAttachLifecycle(inputFor(state, dockerClient, events));
  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_runtime_attach_inspection_invalid");
  assert.equal(result.sentinelPreserved, true);
  assert.deepEqual(await result.handle.close(), { closed: true });
  assert.equal(state.cleanupCalls, 2);
});

test("rejects any executor stdout before the start frame and cleans the run", async () => {
  const state = makeState({ emitStdout: true });
  const events = [];
  const dockerClient = await createValidatedDockerClient(events, state);
  const result = await createLabExecutorV2ExecutorRuntimeAttachLifecycle(inputFor(state, dockerClient, events));
  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_runtime_attach_process_failed");
  assert.equal(events.some((event) => event === "protocol:start"), false);
});

test("sanitizes an ambiguous attach spawn failure and stops before runtime inspection", async () => {
  const state = makeState({ spawnFailure: true });
  const events = [];
  const dockerClient = await createValidatedDockerClient(events, state);
  const result = await createLabExecutorV2ExecutorRuntimeAttachLifecycle(inputFor(state, dockerClient, events));
  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_runtime_attach_process_failed");
  assert.equal(result.cleanupComplete, true);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
  assert.equal(events.some((event) => event === "inspect:runtime"), false);
});

test("aborts after attach, confirms cleanup, and only then closes the open protocol channel", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events, state);
  const controller = new globalThis.AbortController();
  const input = inputFor(state, dockerClient, events);
  input.signal = controller.signal;
  input.dependencies.read.inspectRuntime = async () => {
    events.push("inspect:runtime");
    controller.abort();
    return state.runtime;
  };
  const result = await createLabExecutorV2ExecutorRuntimeAttachLifecycle(input);
  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_runtime_attach_aborted");
  assert.equal(state.child.stdin.writableEnded, true);
  assert.equal(state.cleanupCalls, 1);
  assert.equal(events.some((event) => event === "protocol:start"), false);
});

function inputFor(state, dockerClient, events) {
  return {
    runId: RUN_ID,
    plan: RUN_PLAN,
    networkAddresses: NETWORK_ADDRESSES,
      imageIds: RUNTIME_IMAGE_IDS,
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    executorStage: state.executorStage,
    resources: state.resources,
    dockerClient,
    signal: undefined,
    monotonicNow: () => 10,
    timeoutMs: 2_000,
    dependencies: {
      read: {
        inspectPreStart: async () => { events.push("inspect:pre-start"); return state.preStart; },
        inspectRuntime: async () => { events.push("inspect:runtime"); return state.runtime; },
      },
    },
  };
}

function makeState(overrides = {}) {
  const state = {
    preStart: rawExecutorPreStartInspection(),
    runtime: rawExecutorRuntimeInspection(),
    cleanupQueue: undefined,
    cleanupCalls: 0,
  };
  state.runtime.rawInspections.executor[0].State.Pid = 4242;
  const executorStage = {
    status: "executor-created",
    receipt: { valid: true, phase: "executor-created", runId: RUN_ID, container: {
      role: "public-audit-executor-v2", id: CONTAINER_IDS.executor, name: RUN_PLAN.names.executor,
      state: "created", imageId: IMAGE_ID, endpointAttached: false, publishedPorts: false,
      hardeningVerified: true, mountsVerified: true, environmentVerified: true, commandVerified: true,
    } },
    handle: { runId: RUN_ID, close: async () => { state.cleanupCalls += 1; return state.cleanupQueue?.shift() ?? ({ closed: true }); } },
  };
  Object.assign(state, {
    executorStage,
    resources: {
      containers: [
        { id: CONTAINER_IDS.fixture, name: RUN_PLAN.names.fixture, runId: RUN_ID, role: "fixture" },
        { id: CONTAINER_IDS.proxy, name: RUN_PLAN.names.proxy, runId: RUN_ID, role: "proxy" },
        { id: CONTAINER_IDS.executor, name: RUN_PLAN.names.executor, runId: RUN_ID, role: "public-audit-executor-v2" },
      ],
      networks: [
        { id: NETWORKS.fixtureNetwork, name: RUN_PLAN.names.fixtureNetwork, runId: RUN_ID, role: "fixture-network" },
        { id: NETWORKS.browserNetwork, name: RUN_PLAN.names.browserNetwork, runId: RUN_ID, role: "browser-network" },
      ],
      sentinel: { id: "f".repeat(64), name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, runId: RUN_ID, role: "sentinel" },
    },
    ...overrides,
  });
  return state;
}

async function createValidatedDockerClient(events, state) {
  return createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { DOCKER_HOST: "unix:///var/run/docker.sock" },
    execFile: (_file, args, _options, callback) => {
      if (args[0] === "version") {
        events.push("docker:version");
        callback(null, JSON.stringify({ ApiVersion: "1.56" }), "");
        return;
      }
      if (args[0] === "top") {
        events.push(`docker:top:${args[1]}`);
        callback(null, state.processRows ?? stateRows, "");
        return;
      }
      if (args[0] === "inspect") { callback(null, "{}", ""); return; }
      callback(new Error(PRIVATE_OUTPUT), "", PRIVATE_OUTPUT);
    },
    spawn: (_file, args) => {
      assert.deepEqual(args, ["start", "--attach", "--interactive", CONTAINER_IDS.executor]);
      events.push(`spawn:${args.at(-1)}`);
      if (state.spawnFailure) throw new Error(PRIVATE_OUTPUT);
      const child = createChild(events);
      state.child = child;
      if (state.emitStdout) globalThis.queueMicrotask(() => child.stdout.write(Buffer.from("early bytes")));
      return child;
    },
  });
}

const stateRows = "PID COMMAND COMMAND\n4242 node node scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs\n4243 node node apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js";

function createChild(events) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  const end = child.stdin.end.bind(child.stdin);
  child.stdin.end = (...args) => { if (!child.stdin.writableEnded) events.push("stdin:end"); return end(...args); };
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => { globalThis.queueMicrotask(() => child.emit("close", 0, null)); return true; };
  return child;
}
