import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import { verifyLabExecutorV2FixtureRuntimeInspection } from "./lab-executor-v2-container-inspection.mjs";
import { createLabExecutorV2LocalDockerClient } from "./lab-executor-v2-local-docker-client.mjs";
import { rawFixtureProxyRuntimeInspection } from "./lab-executor-v2-support-run-fixtures.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { startLabExecutorV2ProxyReadinessLifecycle } from "./lab-executor-v2-proxy-readiness-lifecycle.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const NETWORK_ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const IDS = { fixture: "1".repeat(64), proxy: "2".repeat(64), fixtureNetwork: "a".repeat(64), browserNetwork: "b".repeat(64) };
const CERTIFICATE_DIRECTORY = `/private/tmp/public-audit-v2-${RUN_ID}/certificates`;
const FIXTURE_IDENTITY = { uid: 501, gid: 20 };
const PRIVATE_OUTPUT = "synthetic private docker output";

test("starts only proxy after fresh preflight and returns verifier-produced running receipt", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  const fixtureStage = fixtureStageFor(state);
  const result = await startLabExecutorV2ProxyReadinessLifecycle(inputFor(state, dockerClient, fixtureStage, events));

  assert.equal(result.status, "fixture-proxy-ready", JSON.stringify({ result, events }));
  assert.equal(result.receipt.valid, true);
  assert.equal(result.receipt.phase, "fixture-proxy-ready");
  assert.deepEqual(events.filter((event) => !event.startsWith("docker:version")), ["inspect:before", `attach:${IDS.proxy}`, "inspect:after"]);
  assert.deepEqual(result.receipt.containers.map(({ role, state: status }) => ({ role, state: status })), [
    { role: "fixture", state: "running" }, { role: "proxy", state: "running" },
  ]);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
  assert.equal("dockerClient" in result, false);
  assert.deepEqual(await result.handle.close(), { closed: true });
});

test("rejects stale predecessor receipt before proxy attach and closes the fixture lifecycle", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  const fixtureStage = fixtureStageFor(state);
  fixtureStage.receipt = globalThis.structuredClone(fixtureStage.receipt);
  fixtureStage.receipt.containers[1].id = "9".repeat(64);
  const result = await startLabExecutorV2ProxyReadinessLifecycle(inputFor(state, dockerClient, fixtureStage, events));

  assert.equal(result.status, "failed");
  assert.equal(result.code, "proxy_readiness_preflight_invalid");
  assert.equal(events.includes(`attach:${IDS.proxy}`), false);
  assert.equal(state.fixtureCloseCalls, 1);
});

test("never returns readiness after final topology drift and exposes a retry handle on uncertain cleanup", async () => {
  const state = makeState();
  state.final.rawInspections.proxy[0].HostConfig.Privileged = true;
  state.cleanupResult = { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: true };
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  const result = await startLabExecutorV2ProxyReadinessLifecycle(inputFor(state, dockerClient, fixtureStageFor(state), events));

  assert.equal(result.status, "failed");
  assert.equal(result.code, "proxy_readiness_final_inspection_invalid");
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.equal(typeof result.handle?.close, "function");
  assert.equal("receipt" in result, false);
  state.cleanupResult = { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false };
  assert.deepEqual(await result.handle.close(), { closed: true });
});

test("sanitizes attach failures and prevents raw output from escaping", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  const result = await startLabExecutorV2ProxyReadinessLifecycle(inputFor(state, dockerClient, fixtureStageFor(state), events, {
    startProxyAttach: async () => ({ status: "failed", code: `proxy_attach_process_failed_${PRIVATE_OUTPUT}`, cleanupComplete: true }),
  }));

  assert.equal(result.status, "failed");
  assert.equal(result.code, "proxy_readiness_attach_failed");
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
  assert.equal("receipt" in result, false);
});

function inputFor(state, dockerClient, fixtureStage, events, overrides = {}) {
  return {
    runId: RUN_ID,
    plan: PLAN,
    networkAddresses: NETWORK_ADDRESSES,
    imageIds: { fixture: IMAGE_ID, proxy: IMAGE_ID },
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    fixtureStage,
    resources: state.resources,
    dockerClient,
    signal: undefined,
    dependencies: {
      read: {
        inspectFixtureRuntime: async () => { events.push("inspect:before"); return state.before; },
        inspectFixtureProxyReady: async () => { events.push("inspect:after"); return state.final; },
      },
      cleanupOwnedResources: async () => state.cleanupResult,
    },
    monotonicNow: () => 10,
    timeoutMs: 2_000,
    startProxyAttach: overrides.startProxyAttach ?? (async ({ containerId, inspectBeforeStart, validateBeforeStart }) => {
      const receipt = await inspectBeforeStart({ runId: RUN_ID, containerId, timeoutMs: 100 });
      assert.equal(validateBeforeStart(receipt), true);
      events.push(`attach:${containerId}`);
      return { status: "ready", handle: {
        runId: RUN_ID, containerRole: "proxy", containerId,
        health: Promise.resolve({ status: "ready" }), closed: Promise.resolve(false),
        closeAfterCleanup: async () => {
          const cleaned = await inputForCleanup(state);
          return cleaned.cleanupComplete ? { closed: true } : { closed: false, code: "proxy_attach_cleanup_failed" };
        },
      } };
    }),
  };
}

async function inputForCleanup(state) {
  state.cleanupCalls += 1;
  return state.cleanupResult;
}

function fixtureStageFor(state) {
  const receipt = verifyLabExecutorV2FixtureRuntimeInspection({
    plan: PLAN,
    imageIds: { fixture: IMAGE_ID, proxy: IMAGE_ID },
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    networkAddresses: NETWORK_ADDRESSES,
    ...state.before,
  });
  return { status: "fixture-running-proxy-connected", receipt, handle: {
    runId: RUN_ID,
    close: async () => { state.fixtureCloseCalls += 1; return { closed: true }; },
  } };
}

function makeState() {
  return {
    before: rawFixtureProxyRuntimeInspection({ proxyState: "created" }),
    final: rawFixtureProxyRuntimeInspection({ proxyState: "running" }),
    resources: {
      containers: [
        { id: IDS.fixture, name: PLAN.names.fixture, runId: RUN_ID, role: "fixture" },
        { id: IDS.proxy, name: PLAN.names.proxy, runId: RUN_ID, role: "proxy" },
      ],
      networks: [
        { id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, runId: RUN_ID, role: "fixture-network" },
        { id: IDS.browserNetwork, name: PLAN.names.browserNetwork, runId: RUN_ID, role: "browser-network" },
      ],
      sentinel: { id: "f".repeat(64), name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, runId: RUN_ID, role: "sentinel" },
    },
    cleanupResult: { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false },
    cleanupCalls: 0,
    fixtureCloseCalls: 0,
  };
}

async function createValidatedDockerClient(events) {
  return createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin", DOCKER_HOST: "unix:///var/run/docker.sock" },
    execFile(_command, args, _options, callback) {
      if (args[0] === "version") { events.push("docker:version"); callback(null, JSON.stringify({ ApiVersion: "1.56" }), ""); }
      else callback(new Error(PRIVATE_OUTPUT), "", PRIVATE_OUTPUT);
    },
    spawn() { throw new Error(PRIVATE_OUTPUT); },
  });
}
