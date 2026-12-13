import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2RuntimeComposition } from "./lab-executor-v2-runtime-composition.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const IDS = Object.freeze({ fixture: "1".repeat(64), proxy: "2".repeat(64), executor: "3".repeat(64),
  fixtureNetwork: "a".repeat(64), browserNetwork: "b".repeat(64), sentinel: "f".repeat(64) });
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });

test("runs support, fixture/proxy, executor create and runtime attach in order without protocol writes", async () => {
  const state = harness();
  const result = await createLabExecutorV2RuntimeComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

  assert.equal(result.status, "runtime-attached");
  assert.equal(result.receipt.valid, true);
  assert.deepEqual(state.events, ["support", "fixture-proxy", "proxy-ready", "executor-create", "runtime-attach"]);
  assert.equal(state.inspections.length, 39);
  assert.ok(state.inspections.every(({ timeoutMs }) => timeoutMs === 2_000));
  assert.equal(state.imagesAndClientMatch, true);
  assert.equal(JSON.stringify(result).includes("dockerClient"), false);
  assert.equal(JSON.stringify(result).includes("certificateDirectory"), false);

  const child = result.handle.takeAttachedProcess();
  assert.equal(child.kind, "attached-child");
  assert.throws(() => result.handle.takeAttachedProcess(), { message: "executor_runtime_attach_process_unavailable" });
  assert.deepEqual(await result.handle.close(), { closed: true });
  assert.deepEqual(await result.handle.close(), { closed: true });
  assert.equal(state.runtimeCloseCalls, 1);
});

for (const [stage, event, code] of [
  ["startFixtureProxy", "fixture-proxy", "fixture_proxy_attach_contract_failed"],
  ["startProxy", "proxy-ready", "proxy_readiness_contract_failed"],
  ["createExecutor", "executor-create", "executor_create_contract_failed"],
  ["attachExecutor", "runtime-attach", "executor_runtime_attach_contract_failed"],
]) {
  test(`stops after ${event} failure and cleans through the support handle`, async () => {
  const state = harness({ failStage: stage });
    const result = await createLabExecutorV2RuntimeComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

    assert.equal(result.status, "failed");
    assert.equal(result.code, code);
    assert.equal(result.cleanupComplete, true);
    assert.equal(result.inventoryEmpty, true);
    assert.deepEqual(state.events, expectedEventsThrough(stage));
    assert.equal(state.supportCloseCalls, 1);
    assert.equal(state.events.includes("executor-create"), stage === "createExecutor" || stage === "attachExecutor");
    assert.equal(state.events.includes("runtime-attach"), stage === "attachExecutor");
  });
}

test("does not run continuation when support creation fails", async () => {
  const state = harness({ failSupport: true });
  const result = await createLabExecutorV2RuntimeComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "support_run_contract_failed");
  assert.equal(result.inventoryEmpty, true);
  assert.deepEqual(state.events, ["support"]);
});

test("closes a support run when its composition omits the scoped continuation", async () => {
  const state = harness({ omitContinuation: true });
  const result = await createLabExecutorV2RuntimeComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "runtime_composition_context_missing");
  assert.equal(result.cleanupComplete, true);
  assert.deepEqual(state.events, ["support"]);
  assert.equal(state.supportCloseCalls, 1);
});

test("closes malformed support-created resources when the handle is still available", async () => {
  const state = harness({ malformedSupport: true });
  const result = await createLabExecutorV2RuntimeComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "runtime_composition_support_invalid");
  assert.equal(result.cleanupComplete, true);
  assert.equal(state.supportCloseCalls, 0);
  assert.equal(state.runtimeCloseCalls, 1);
});

test("rejects malformed run input before invoking support composition", async () => {
  const state = harness();
  const result = await createLabExecutorV2RuntimeComposition({ runId: RUN_ID, imageId: "latest" }, state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "runtime_composition_input_invalid");
  assert.deepEqual(state.events, []);
});

function harness({ failStage, failSupport = false, omitContinuation = false, malformedSupport = false } = {}) {
  const events = [];
  const inspections = [];
  const dockerClient = Object.freeze({ kind: "validated-local-docker-client" });
  const supportResources = Object.freeze({
    containers: Object.freeze([
      Object.freeze({ id: IDS.fixture, name: PLAN.names.fixture, runId: RUN_ID, role: "fixture" }),
      Object.freeze({ id: IDS.proxy, name: PLAN.names.proxy, runId: RUN_ID, role: "proxy" }),
    ]),
    networks: Object.freeze([
      Object.freeze({ id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, runId: RUN_ID, role: "fixture-network", containerIds: [] }),
      Object.freeze({ id: IDS.browserNetwork, name: PLAN.names.browserNetwork, runId: RUN_ID, role: "browser-network", containerIds: [] }),
    ]),
    sentinel: Object.freeze({ id: IDS.sentinel, name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, runId: RUN_ID, role: "sentinel", containerIds: [] }),
  });
  const receipt = Object.freeze({ valid: true, runId: RUN_ID, phase: "support-created" });
  const context = Object.freeze({
    runId: RUN_ID,
    plan: PLAN,
    imageId: IMAGE_ID,
    imageIds: Object.freeze({ fixture: IMAGE_ID, proxy: IMAGE_ID, executor: IMAGE_ID }),
    networkAddresses: ADDRESSES,
    fixtureIdentity: Object.freeze({ uid: 1001, gid: 1001 }),
    certificateDirectory: `/private/tmp/public-audit-v2-${RUN_ID}/certificates`,
    certificatePath: `/private/tmp/public-audit-v2-${RUN_ID}/certificates/ca.pem`,
    resources: supportResources,
    supportRun: Object.freeze({ status: "support-created", receipt, resources: supportResources,
      handle: Object.freeze({ runId: RUN_ID, receipt, resources: supportResources, close: async () => ({ closed: true }) }) }),
    dockerClient,
    inspectResource: async ({ kind, id, timeoutMs }) => {
      inspections.push({ kind, id, timeoutMs });
      return Object.freeze({ Id: id, kind });
    },
    cleanupOwnedResources: async () => ({ cleanupComplete: true, sentinelPreserved: false }),
  });
  const state = { events, inspections, supportCloseCalls: 0, runtimeCloseCalls: 0, imagesAndClientMatch: false };
  const addEvent = (name, action) => async (input) => {
    events.push(name);
    if (name === "fixture-proxy") {
      assert.deepEqual(Object.keys(input.supportRun).sort(), ["receipt", "resources", "status"]);
      await input.dependencies.read.inspectSupportCreated({ timeoutMs: 2_000 });
      await input.dependencies.read.inspectFixtureReady({ timeoutMs: 2_000 });
      await input.dependencies.read.inspectFixtureRuntime({ timeoutMs: 2_000 });
    }
    if (name === "proxy-ready") {
      await input.dependencies.read.inspectFixtureRuntime({ timeoutMs: 2_000 });
      await input.dependencies.read.inspectFixtureProxyReady({ timeoutMs: 2_000 });
    }
    if (name === "executor-create") {
      state.imagesAndClientMatch = input.dockerClient === dockerClient && input.imageIds.executor === IMAGE_ID &&
        input.image === `desarrolloseguro-public-audit-executor-v2:${RUN_ID}` && input.hostname === PLAN.allowedTunnel.hostname &&
        input.certificatePath === context.certificatePath;
      await input.dependencies.read.inspectFixtureProxyReady({ timeoutMs: 2_000 });
      await input.dependencies.read.inspectPreStart({ timeoutMs: 2_000, executorId: IDS.executor });
    }
    if (name === "runtime-attach") {
      state.imagesAndClientMatch &&= input.dockerClient === dockerClient;
      await input.dependencies.read.inspectPreStart({ timeoutMs: 2_000, executorId: IDS.executor });
      await input.dependencies.read.inspectRuntime({ timeoutMs: 2_000, executorId: IDS.executor });
      assert.equal(input.resources.containers.find(({ role }) => role === "public-audit-executor-v2")?.runId, RUN_ID);
    }
    if (failStage === stageForEvent(name)) return { status: "failed", code: `${stagePrefix(name)}_contract_failed`, cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false };
    return action(input);
  };
  state.dependencies = {
    createSupportRun: async (_input, dependencies) => {
      events.push("support");
      if (failSupport) return { status: "failed", failureCode: "support_run_contract_failed", cleanupComplete: true, inventoryEmpty: true };
      if (!omitContinuation) {
        const callbackResult = await dependencies.withSupportCreatedContext(context);
        assert.equal(callbackResult, undefined);
      }
      return { status: "support-created", receipt: malformedSupport ? { valid: false, runId: RUN_ID } : receipt, resources: supportResources, handle: {
        close: async () => { state.supportCloseCalls += 1; return { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }; },
      } };
    },
    startFixtureProxy: addEvent("fixture-proxy", () => ({
      status: "fixture-running-proxy-connected",
      receipt: { valid: true },
      handle: { close: async () => ({ closed: true }) },
    })),
    startProxy: addEvent("proxy-ready", () => ({
      status: "fixture-proxy-ready",
      receipt: { valid: true },
      handle: { close: async () => ({ closed: true }) },
    })),
    createExecutor: addEvent("executor-create", () => ({
      status: "executor-created",
      receipt: { valid: true, container: {
        role: "public-audit-executor-v2", id: IDS.executor, name: PLAN.names.executor, state: "created", imageId: IMAGE_ID,
        endpointAttached: false, publishedPorts: false,
      } },
      handle: { close: async () => ({ closed: true }) },
    })),
    attachExecutor: addEvent("runtime-attach", () => ({
      status: "runtime-attached",
      receipt: { valid: true, runId: RUN_ID },
      handle: {
        takeAttachedProcess: () => Object.freeze({ kind: "attached-child" }),
        close: async () => { state.runtimeCloseCalls += 1; return { closed: true }; },
      },
    })),
  };
  return state;
}

function stageForEvent(event) {
  return ({ "fixture-proxy": "startFixtureProxy", "proxy-ready": "startProxy", "executor-create": "createExecutor", "runtime-attach": "attachExecutor" })[event];
}

function stagePrefix(event) {
  return ({ "fixture-proxy": "fixture_proxy_attach", "proxy-ready": "proxy_readiness", "executor-create": "executor_create", "runtime-attach": "executor_runtime_attach" })[event];
}

function expectedEventsThrough(stage) {
  const events = ["support"];
  events.push("fixture-proxy");
  if (stage === "startProxy" || stage === "createExecutor" || stage === "attachExecutor") events.push("proxy-ready");
  if (stage === "createExecutor" || stage === "attachExecutor") events.push("executor-create");
  if (stage === "attachExecutor") events.push("runtime-attach");
  return events;
}
