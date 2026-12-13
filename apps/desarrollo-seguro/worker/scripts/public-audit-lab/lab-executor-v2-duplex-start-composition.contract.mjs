import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2DuplexStartComposition } from "./lab-executor-v2-duplex-start-composition.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const IDENTITY = Object.freeze({
  analysisId: "11111111-1111-4111-8111-111111111111",
  runId: RUN_ID,
  requestId: "33333333-3333-4333-8333-333333333333",
});

test("adopts the same child, revalidates runtime, and starts immediately after a valid gate", async () => {
  const state = harness();
  const result = await createLabExecutorV2DuplexStartComposition(input(), state.dependencies);

  assert.equal(result.status, "protocol-ready", JSON.stringify(result));
  assert.deepEqual(state.events, ["runtime", "take-child", "bridge-create", "bridge-attach", "adopt", "runtime-verify", "bridge-start"]);
  assert.equal(state.adoptedChild, state.child);
  assert.deepEqual(state.bridgeOptions.identity, IDENTITY);
  assert.equal(Object.isFrozen(state.bridgeOptions.identity), true);
  assert.equal(state.bridgeOptions.requestedHostname, PLAN.allowedTunnel.hostname);
  assert.equal(state.bridgeOptions.targetUrl, `https://${PLAN.allowedTunnel.hostname}/`);
  assert.equal(state.bridgeOptions.proxyUrl, "http://public-capture-proxy:3128");
  assert.equal(state.bridgeOptions.branch, "reject");
  assert.equal(state.bridgeOptions.profileVersion, "public-audit-v1");
  assert.equal(state.bridgeOptions.process.args.length, 0);
  assert.equal(JSON.stringify(result).includes("dockerClient"), false);
  assert.equal(JSON.stringify(result).includes("attached-child"), false);

  await result.handle.captureCheckpoint(0);
  assert.equal(await result.handle.receiveNext(), "checkpoint-event");
  await result.handle.decideConsent({ answer: "synthetic" });
  assert.deepEqual(result.handle.checkpointOutcomes(), [{ status: "synthetic" }]);
  assert.deepEqual(await result.handle.close(), { closed: true });
  assert.equal(state.cleanupCalls, 1);
});

test("does not start when the immediate fresh topology verification fails", async () => {
  const state = harness({ topologyValid: false });
  const result = await createLabExecutorV2DuplexStartComposition(input(), state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "capture_protocol_failed", JSON.stringify({ result, events: state.events }));
  assert.deepEqual(state.events, ["runtime", "take-child", "bridge-create", "bridge-attach", "adopt", "runtime-verify", "bridge-abort"]);
  assert.equal(state.cleanupCalls, 1);
});

test("does not start if bridge attach fails and cleans the runtime child", async () => {
  const state = harness({ failAt: "bridge-attach" });
  const result = await createLabExecutorV2DuplexStartComposition(input(), state.dependencies);

  assert.equal(result.status, "failed");
  assert.deepEqual(state.events, ["runtime", "take-child", "bridge-create", "bridge-attach", "bridge-abort"]);
  assert.equal(state.cleanupCalls, 1);
  assert.equal(JSON.stringify(result).includes("private bridge error"), false);
});

test("closes runtime resources when composition omits its attached-context callback", async () => {
  const state = harness({ omitCallback: true });
  const result = await createLabExecutorV2DuplexStartComposition(input(), state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "duplex_start_context_missing");
  assert.deepEqual(state.events, ["runtime"]);
  assert.equal(state.cleanupCalls, 1);
});

test("preserves a retry handle when runtime context is missing and cleanup is incomplete", async () => {
  const state = harness({ omitCallback: true, cleanupOutcomes: [{ closed: false }, { closed: true }] });
  const result = await createLabExecutorV2DuplexStartComposition(input(), state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "duplex_start_context_missing");
  assert.equal(result.cleanupComplete, false);
  assert.equal(typeof result.handle?.close, "function");
  assert.deepEqual(await result.handle.close(), { closed: true });
});

test("preserves a cleanup retry handle when run cleanup is incomplete", async () => {
  const state = harness({ cleanupOutcomes: [{ closed: false }, { closed: false }, { closed: true }] });
  const result = await createLabExecutorV2DuplexStartComposition(input(), state.dependencies);

  assert.equal(result.status, "protocol-ready");
  assert.deepEqual(await result.handle.close(), { closed: false, code: "capture_cleanup_failed", sentinelPreserved: true });
  assert.deepEqual(await result.handle.close(), { closed: true });
});

test("rejects a mismatched identity before runtime creation", async () => {
  const state = harness();
  const result = await createLabExecutorV2DuplexStartComposition({ ...input(), identity: { ...IDENTITY, runId: "22222222-2222-4222-8222-222222222222" } }, state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "duplex_start_input_invalid");
  assert.deepEqual(state.events, []);
});

test("snapshots identity before asynchronous runtime setup", async () => {
  const state = harness({ mutateIdentity: true });
  const mutableIdentity = { ...IDENTITY };
  state.identityToMutate = mutableIdentity;
  const result = await createLabExecutorV2DuplexStartComposition({ ...input(), identity: mutableIdentity }, state.dependencies);

  assert.equal(result.status, "protocol-ready");
  assert.equal(state.bridgeOptions.identity.runId, RUN_ID);
  assert.equal(state.bridgeOptions.identity.requestId, IDENTITY.requestId);
  assert.equal(Object.isFrozen(state.bridgeOptions.identity), true);
});

test("runs the reject flow once on the ready bridge and returns only a sanitized checkpoint summary", async () => {
  const counts = Object.fromEntries([
    "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket",
    "beacon", "iframe", "deferred_script", "form", "consent",
  ].map((source) => [source, 0]));
  let invocation;
  const state = harness({ runRejectBranch: async (value) => {
    invocation = value;
    return {
      consent: "not_authorized",
      initial: { checkpointIndex: 0, status: "incomplete", acceptedCounts: counts, incompleteSources: ["consent"] },
      afterAction: null,
      consentActionResult: null,
      initialFacts: [{ secret: "raw-private-fact" }],
      prompt: { secret: "private-prompt" },
    };
  } });
  const result = await createLabExecutorV2DuplexStartComposition(input(), state.dependencies);
  const client = { async interpret() { throw new Error("must be supplied to flow, not called in this contract"); } };

  const summary = await result.handle.runRejectBranch(client);
  const repeated = await result.handle.runRejectBranch(client);

  assert.equal(summary.status, "completed");
  assert.equal(summary.consent, "not_authorized");
  assert.deepEqual(summary.initial.incompleteSources, ["consent"]);
  assert.equal(JSON.stringify(summary).includes("raw-private-fact"), false);
  assert.equal(JSON.stringify(summary).includes("private-prompt"), false);
  assert.equal(typeof invocation.bridge.captureCheckpoint, "function");
  assert.equal("start" in invocation.bridge, false);
  assert.equal(repeated.code, "reject_flow_state_invalid");
});

test("integrates the default compiled host-flow with a synthetic terminal checkpoint", async () => {
  const acceptedCounts = Object.fromEntries([
    "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket",
    "beacon", "iframe", "deferred_script", "form", "consent",
  ].map((source) => [source, 0]));
  const state = harness({ bridgeEvents: [{
    kind: "checkpoint_complete",
    checkpoint: { checkpointIndex: 0, status: "incomplete", acceptedCounts, incompleteSources: ["consent"] },
  }] });
  const result = await createLabExecutorV2DuplexStartComposition(input(), state.dependencies);

  const summary = await result.handle.runRejectBranch({ async interpret() { throw new Error("unexpected_luna_call"); } });

  assert.equal(summary.status, "completed");
  assert.equal(summary.consent, "not_authorized");
  assert.equal(summary.initial.status, "incomplete");
  assert.deepEqual(state.bridgeCalls, ["checkpoint:0", "receive"]);
});

function input() {
  return {
    runId: RUN_ID,
    imageId: IMAGE_ID,
    identity: IDENTITY,
    deadlineAt: 50_000,
    reserveBytes: () => undefined,
    signal: new globalThis.AbortController().signal,
    now: () => 10,
  };
}

function harness({ topologyValid = true, failAt, omitCallback = false, cleanupOutcomes = [{ closed: true }], mutateIdentity = false, runRejectBranch, bridgeEvents = [] } = {}) {
  const events = [];
  const bridgeCalls = [];
  const child = Object.freeze({ kind: "attached-child" });
  const state = { events, bridgeCalls, child, adoptedChild: undefined, bridgeOptions: undefined, cleanupCalls: 0 };
  const runtimeHandle = Object.freeze({
    takeAttachedProcess: () => { events.push("take-child"); return child; },
    close: async () => { state.cleanupCalls += 1; return cleanupOutcomes.shift() ?? { closed: false }; },
  });
  const runtimeContext = Object.freeze({
    runId: RUN_ID,
    plan: PLAN,
    imageId: IMAGE_ID,
    imageIds: Object.freeze({ fixture: IMAGE_ID, proxy: IMAGE_ID, executor: IMAGE_ID }),
    networkAddresses: Object.freeze({ runId: RUN_ID }),
    fixtureIdentity: Object.freeze({ uid: 501, gid: 20 }),
    certificateDirectory: `/private/tmp/public-audit-v2-${RUN_ID}/certificates`,
    resources: Object.freeze({ containers: [], networks: [], sentinel: {} }),
    dockerClient: Object.freeze({ kind: "private-docker-client" }),
    inspectResource: async () => ({}),
    cleanupOwnedResources: async () => ({ cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }),
    runtimeHandle,
    verifyRuntimeTopology: async () => { events.push("runtime-verify"); return topologyValid; },
  });
  const fakeBridge = {
    async attach() {
      events.push("bridge-attach");
      if (failAt === "bridge-attach") throw new Error("private bridge error");
      state.process = await state.bridgeOptions.openProcess(() => true);
    },
    async verifyRuntimeTopology(verify) {
      assert.equal(await verify(), topologyValid);
      if (!topologyValid) throw new Error("capture_protocol_failed");
    },
    async start() { events.push("bridge-start"); },
    async captureCheckpoint(index) { bridgeCalls.push(`checkpoint:${index}`); state.checkpoint = index; },
    async receiveNext() { bridgeCalls.push("receive"); return bridgeEvents.shift() ?? "checkpoint-event"; },
    async decideConsent(value) { state.decision = value; },
    checkpointOutcomes() { return [{ status: "synthetic" }]; },
    async close(confirmCleanup) {
      assert.equal(await confirmCleanup(), true);
    },
    async abort() { events.push("bridge-abort"); },
  };
  state.dependencies = {
    ...(runRejectBranch ? { runRejectBranch } : {}),
    createRuntimeComposition: async (_input, dependencies) => {
      events.push("runtime");
      if (mutateIdentity) state.identityToMutate.requestId = "44444444-4444-4444-8444-444444444444";
      if (!omitCallback) await dependencies.withRuntimeAttachedContext(runtimeContext);
      return { status: "runtime-attached", runId: RUN_ID, receipt: { valid: true }, handle: runtimeHandle };
    },
    createBridge: (options) => { events.push("bridge-create"); state.bridgeOptions = options; return fakeBridge; },
    adoptProcess: async (actualChild) => { events.push("adopt"); state.adoptedChild = actualChild; return { kind: "adopted-duplex" }; },
  };
  return state;
}
