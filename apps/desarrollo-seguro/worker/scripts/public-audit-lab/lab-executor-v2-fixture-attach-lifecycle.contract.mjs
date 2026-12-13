import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { EventEmitter } from "node:events";
import { setImmediate } from "node:timers";
import { setTimeout } from "node:timers/promises";
import test from "node:test";
import {
  startLabExecutorV2ContainerAttachUntilReady,
  startLabExecutorV2FixtureAttachUntilReady,
} from "./lab-executor-v2-fixture-attach-lifecycle.mjs";

const RUN_ID = "0d55f8e3-aee3-4d72-9e5b-65c5a772d6a6";
const FIXTURE_ID = "a".repeat(64);
const PROXY_ID = "b".repeat(64);
const SECRET = "synthetic private output";
const CLEANUP_COMPLETE = Object.freeze({ cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false });
const CLEANUP_INCOMPLETE = Object.freeze({ cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: true });

test("shared attach lifecycle starts proxy by full id and consumes the exact proxy marker", async () => {
  const child = createChild();
  const events = [];
  const resultPromise = startLabExecutorV2ContainerAttachUntilReady({
    dockerClient: { spawnAttached(id) {
      events.push(`attach:${id}`);
      globalThis.queueMicrotask(() => {
        child.stdout.emit("data", Buffer.from(`DS_LAB_V2_PROXY_READY ${RUN_ID}`));
        child.stdout.emit("data", Buffer.from("\n"));
      });
      return child;
    } },
    runId: RUN_ID,
    containerRole: "proxy",
    containerId: PROXY_ID,
    inspectBeforeStart: async ({ proxyId, timeoutMs }) => {
      events.push(`inspect:${proxyId}:${timeoutMs > 0}`);
      return { valid: true, phase: "fixture-running-proxy-connected", runId: RUN_ID };
    },
    validateBeforeStart: (receipt, runId, containerId) => receipt.valid && receipt.runId === runId &&
      receipt.phase === "fixture-running-proxy-connected" && containerId === PROXY_ID,
    cleanupOwnedResources: async ({ containerRole, proxyId }) => {
      assert.equal(containerRole, "proxy");
      assert.equal(proxyId, PROXY_ID);
      return CLEANUP_COMPLETE;
    },
  });
  const result = await resultPromise;
  assert.equal(result.status, "ready");
  assert.equal(result.handle.containerRole, "proxy");
  assert.equal(result.handle.containerId, PROXY_ID);
  assert.equal(result.handle.proxyId, PROXY_ID);
  assert.equal("fixtureId" in result.handle, false);
  assert.deepEqual(events, [`inspect:${PROXY_ID}:true`, `attach:${PROXY_ID}`]);
  assert.deepEqual(await result.handle.closeAfterCleanup(), { closed: true });
  assert.deepEqual(child.killedSignals, ["SIGTERM"]);
});

test("shared attach lifecycle fails a proxy readiness mismatch closed", async () => {
  let spawnCount = 0;
  const result = await startLabExecutorV2ContainerAttachUntilReady({
    dockerClient: { spawnAttached() { spawnCount += 1; return createChild(); } },
    runId: RUN_ID,
    containerRole: "proxy",
    containerId: PROXY_ID,
    inspectBeforeStart: async () => ({ valid: false }),
    validateBeforeStart: (receipt) => receipt.valid === true,
    cleanupOwnedResources: async () => CLEANUP_COMPLETE,
  });
  assert.equal(result.status, "failed");
  assert.equal(result.code, "proxy_attach_inspection_invalid");
  assert.equal(result.cleanupRequired, false);
  assert.equal(spawnCount, 0);
});

test("shared attach lifecycle reduces a throwing preflight verifier without exposing its error", async () => {
  let spawnCount = 0;
  const result = await startLabExecutorV2ContainerAttachUntilReady({
    dockerClient: { spawnAttached() { spawnCount += 1; return createChild(); } },
    runId: RUN_ID,
    containerRole: "proxy",
    containerId: PROXY_ID,
    inspectBeforeStart: async () => ({ valid: true }),
    validateBeforeStart: () => { throw new Error(SECRET); },
    cleanupOwnedResources: async () => CLEANUP_COMPLETE,
  });
  assert.deepEqual(result, { status: "failed", code: "proxy_attach_inspection_invalid", cleanupRequired: false });
  assert.equal(spawnCount, 0);
  assert.equal(JSON.stringify(result).includes(SECRET), false);
});

test("preflights the support-created receipt, streams a fragmented marker and returns a live handle", async () => {
  const child = createChild();
  const events = [];
  const resultPromise = startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached(id) { events.push(`attach:${id}`); globalThis.queueMicrotask(() => {
      child.stderr.emit("end");
      child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}`));
      child.stdout.emit("data", Buffer.from("\n"));
    }); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async ({ timeoutMs }) => { events.push(`inspect:${timeoutMs > 0}`); return supportReceipt(); },
    cleanupOwnedResources: async () => { events.push("cleanup"); return CLEANUP_COMPLETE; },
  });
  const result = await resultPromise;
  assert.equal(result.status, "ready");
  assert.equal(result.handle.fixtureId, FIXTURE_ID);
  assert.deepEqual(events, [`inspect:true`, `attach:${FIXTURE_ID}`]);
  assert.equal(child.killedSignals.length, 0);
  assert.equal(JSON.stringify(result).includes(SECRET), false);

  assert.deepEqual(await Promise.all([
    result.handle.closeAfterCleanup(),
    result.handle.closeAfterCleanup(),
  ]), [{ closed: true }, { closed: true }]);
  assert.equal(child.killedSignals[0], "SIGTERM");
  assert.equal(child.killedSignals.length, 1);
  assert.equal(events.at(-1), "cleanup");
  assert.deepEqual(await result.handle.health, { status: "closed" });
});

test("malformed spawned child is reconciled before any local kill attempt", async () => {
  const child = createChild();
  child.stdout = {};
  const events = [];
  child.kill = (signal) => { events.push(`kill:${signal}`); child.emit("close", null, signal); return true; };
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { events.push("cleanup"); return CLEANUP_COMPLETE; },
  });
  assert.equal(result.status, "failed");
  assert.equal(result.cleanupComplete, true);
  assert.deepEqual(events, ["cleanup", "kill:SIGTERM"]);
});

test("invalid pre-start identity fails without start or cleanup mutation", async () => {
  let spawnCount = 0;
  let cleanupCount = 0;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { spawnCount += 1; return createChild(); } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => ({ ...supportReceipt(), containers: [{ role: "fixture", id: PROXY_ID, state: "created" }, { role: "proxy", id: PROXY_ID, state: "created" }] }),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_COMPLETE; },
  });
  assert.deepEqual(result, { status: "failed", code: "fixture_attach_inspection_invalid", cleanupRequired: false });
  assert.equal(spawnCount, 0);
  assert.equal(cleanupCount, 0);
});

test("failed spawn attempts trigger ownership cleanup to reconcile a start race", async () => {
  let cleanupInput;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { throw new Error(SECRET); } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async (input) => { cleanupInput = input; return CLEANUP_COMPLETE; },
  });
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_attach_process_failed");
  assert.equal(result.cleanupRequired, true);
  assert.equal(result.cleanupComplete, true);
  assert.equal(cleanupInput.fixtureId, FIXTURE_ID);
  assert.equal(JSON.stringify(result).includes(SECRET), false);
});

test("malformed readiness runs cleanup, preserves sentinel on uncertainty and returns the live handle", async () => {
  const child = createChild({ closeOnKill: false });
  let cleanupCount = 0;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => child.stdout.emit("data", Buffer.from(SECRET))); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_INCOMPLETE; },
  });
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_attach_cleanup_failed");
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.equal(result.handle.fixtureId, FIXTURE_ID);
  assert.equal(cleanupCount, 1);
  assert.deepEqual(child.killedSignals, []);
  assert.equal(JSON.stringify(result).includes(SECRET), false);
});

test("stderr is drained but any content fails closed without retaining it", async () => {
  const child = createChild();
  let cleanupCount = 0;
  const resultPromise = startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => child.stderr.emit("data", Buffer.from(SECRET))); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_COMPLETE; },
  });
  const result = await resultPromise;
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_attach_process_failed");
  assert.equal(result.cleanupComplete, true);
  assert.equal(cleanupCount, 1);
  assert.equal(child.killedSignals[0], "SIGTERM");
  assert.equal(JSON.stringify(result).includes(SECRET), false);
});

test("attach EOF before the marker is classified as incomplete readiness and cleaned", async () => {
  const child = createChild();
  let cleanupCount = 0;
  const resultPromise = startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => child.emit("close", 1, null)); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_COMPLETE; },
  });
  const result = await resultPromise;
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_attach_marker_invalid");
  assert.equal(result.cleanupComplete, true);
  assert.equal(cleanupCount, 1);
});

test("process exit immediately after the marker does not escape as ready", async () => {
  const child = createChild();
  let cleanupCount = 0;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => {
      child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`));
      child.emit("close", 1, null);
    }); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_COMPLETE; },
  });
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_attach_process_failed");
  assert.equal(result.cleanupComplete, true);
  assert.equal(result.handle.fixtureId, FIXTURE_ID);
  assert.equal(cleanupCount, 1);
});

test("stdout end after readiness fails while the attach child is still alive", async () => {
  const child = createChild();
  let cleanupCount = 0;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => {
      child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`));
      setImmediate(() => child.stdout.emit("end"));
    }); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_COMPLETE; },
  });
  assert.equal(result.status, "ready");
  assert.equal((await result.handle.health).code, "fixture_attach_process_failed");
  assert.equal(cleanupCount, 1);
});

test("stdout stream error is handled and never leaks its error message", async () => {
  const child = createChild();
  let cleanupCount = 0;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => {
      child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`));
      setImmediate(() => child.stdout.emit("error", new Error(SECRET)));
    }); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_COMPLETE; },
  });
  assert.equal(result.status, "ready");
  const health = await result.handle.health;
  assert.equal(health.code, "fixture_attach_process_failed");
  assert.equal(cleanupCount, 1);
  assert.equal(JSON.stringify(health).includes(SECRET), false);
});

test("closed stdin stream errors are observed without leaking child diagnostics", async () => {
  const child = createChild();
  let cleanupCount = 0;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => {
      child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`));
      setImmediate(() => child.stdin.emit("error", new Error(SECRET)));
    }); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_COMPLETE; },
  });
  assert.equal(result.status, "ready");
  const health = await result.handle.health;
  assert.equal(health.code, "fixture_attach_process_failed");
  assert.equal(cleanupCount, 1);
  assert.equal(JSON.stringify(health).includes(SECRET), false);
});

test("session cleanup cannot be forged by a caller and leaves attach live on uncertainty", async () => {
  const child = createChild({ closeOnKill: false });
  let cleanupCount = 0;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`))); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_INCOMPLETE; },
  });
  assert.equal(result.status, "ready");
  assert.deepEqual(await result.handle.closeAfterCleanup({ cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }), {
    closed: false,
    code: "fixture_attach_cleanup_failed",
    sentinelPreserved: true,
  });
  assert.equal(cleanupCount, 1);
  assert.deepEqual(child.killedSignals, []);
});

test("a stream failure during terminal cleanup reuses one cleanup and one child termination", async () => {
  const child = createChild();
  let cleanupCount = 0;
  let resolveCleanup;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`))); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => {
      cleanupCount += 1;
      return new Promise((resolve) => { resolveCleanup = resolve; });
    },
  });
  assert.equal(result.status, "ready");
  const closePromise = result.handle.closeAfterCleanup();
  await setTimeout(0);
  child.stdout.emit("data", Buffer.from("unexpected"));
  resolveCleanup(CLEANUP_COMPLETE);
  assert.deepEqual(await closePromise, { closed: true });
  assert.equal((await result.handle.health).code, "fixture_attach_marker_invalid");
  assert.equal(cleanupCount, 1);
  assert.deepEqual(child.killedSignals, ["SIGTERM"]);
});

test("bytes arriving after readiness invalidate the still-open attach and run cleanup", async () => {
  const child = createChild();
  let cleanupCount = 0;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => {
      child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`));
      setImmediate(() => child.stdout.emit("data", Buffer.from("unexpected")));
    }); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_COMPLETE; },
  });
  assert.equal(result.status, "ready");
  assert.deepEqual(await result.handle.health, {
    status: "failed",
    code: "fixture_attach_marker_invalid",
    cleanupComplete: true,
    sentinelPreserved: false,
    childClosed: true,
  });
  assert.equal(cleanupCount, 1);
  assert.equal(child.killedSignals[0], "SIGTERM");
});

test("deadline is one total budget and prevents start when preflight stalls", async () => {
  let clock = 0;
  let timer;
  let spawnCount = 0;
  const resultPromise = startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { spawnCount += 1; return createChild(); } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: () => new Promise(() => {}),
    cleanupOwnedResources: async () => CLEANUP_COMPLETE,
    timeoutMs: 1200,
    monotonicNow: () => clock,
    setTimer: (callback, delay) => { timer = { callback, delay }; return timer; },
    clearTimer: () => {},
  });
  assert.equal(timer.delay, 1200);
  clock = 1200;
  timer.callback();
  const result = await resultPromise;
  assert.equal(result.code, "fixture_attach_timeout");
  assert.equal(result.cleanupRequired, false);
  assert.equal(spawnCount, 0);
});

test("an expired monotonic deadline rejects a marker even if the timer callback is delayed", async () => {
  let clock = 0;
  const child = createChild();
  let cleanupCount = 0;
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() {
      clock = 15_000;
      globalThis.queueMicrotask(() => child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`)));
      return child;
    } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupCount += 1; return CLEANUP_COMPLETE; },
    monotonicNow: () => clock,
    setTimer: (callback, delay) => ({ callback, delay }),
    clearTimer: () => {},
  });
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_attach_timeout");
  assert.equal(result.cleanupComplete, true);
  assert.equal(cleanupCount, 1);
});

test("local child termination retries after its close grace expires", async () => {
  const child = createChild({ closeOnKill: false });
  const timers = [];
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`))); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => CLEANUP_COMPLETE,
    setTimer: (callback, delay) => { const timer = { callback, delay, cleared: false }; timers.push(timer); return timer; },
    clearTimer: (timer) => { if (timer) timer.cleared = true; },
  });
  assert.equal(result.status, "ready");
  const firstClose = result.handle.closeAfterCleanup();
  await new Promise((resolve) => setImmediate(resolve));
  timers.find((timer) => !timer.cleared && timer.delay === 500).callback();
  timers.find((timer) => !timer.cleared && timer.delay === 1_000).callback();
  assert.deepEqual(await firstClose, { closed: false, code: "fixture_attach_process_failed" });

  child.closeOnKill = true;
  assert.deepEqual(await result.handle.closeAfterCleanup(), { closed: true });
  assert.deepEqual(child.killedSignals, ["SIGTERM", "SIGKILL", "SIGTERM"]);
});

test("late child close resolves closed separately from the immutable failed health snapshot", async () => {
  const child = createChild({ closeOnKill: false });
  const timers = [];
  const result = await startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { globalThis.queueMicrotask(() => child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`))); return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => CLEANUP_COMPLETE,
    setTimer: (callback, delay) => { const timer = { callback, delay, cleared: false }; timers.push(timer); return timer; },
    clearTimer: (timer) => { if (timer) timer.cleared = true; },
  });
  const closing = result.handle.closeAfterCleanup();
  await new Promise((resolve) => setImmediate(resolve));
  timers.find((timer) => !timer.cleared && timer.delay === 500).callback();
  timers.find((timer) => !timer.cleared && timer.delay === 1_000).callback();
  assert.deepEqual(await closing, { closed: false, code: "fixture_attach_process_failed" });
  const healthSnapshot = await result.handle.health;
  assert.equal(healthSnapshot.childClosed, false);

  child.emit("close", null, "SIGKILL");
  assert.equal(await result.handle.closed, true);
  assert.deepEqual(await result.handle.health, healthSnapshot);
});

test("abort during readiness invokes cleanup, and local child kill follows successful cleanup only", async () => {
  const controller = new globalThis.AbortController();
  const child = createChild();
  let cleanupStarted = false;
  let resolveCleanup;
  const resultPromise = startLabExecutorV2FixtureAttachUntilReady({
    dockerClient: { spawnAttached() { return child; } },
    runId: RUN_ID,
    fixtureId: FIXTURE_ID,
    inspectSupportCreated: async () => supportReceipt(),
    cleanupOwnedResources: async () => { cleanupStarted = true; return new Promise((resolve) => { resolveCleanup = resolve; }); },
    signal: controller.signal,
  });
  const resultWait = resultPromise;
  await setTimeout(0);
  controller.abort();
  await setTimeout(0);
  assert.equal(cleanupStarted, true);
  assert.deepEqual(child.killedSignals, []);
  resolveCleanup(CLEANUP_COMPLETE);
  const result = await resultWait;
  assert.equal(result.code, "fixture_attach_aborted");
  assert.equal(result.cleanupComplete, true);
  assert.deepEqual(child.killedSignals, ["SIGTERM"]);
});

function supportReceipt() {
  return {
    valid: true,
    phase: "support-created",
    runId: RUN_ID,
    containers: [
      { role: "fixture", id: FIXTURE_ID, state: "created" },
      { role: "proxy", id: PROXY_ID, state: "created" },
    ],
  };
}

function createChild({ closeOnKill = true } = {}) {
  const child = new EventEmitter();
  child.killedSignals = [];
  child.stdin = new EventEmitter();
  child.stdin.end = () => { child.stdinEnded = true; };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.closeOnKill = closeOnKill;
  child.kill = (signal) => {
    child.killedSignals.push(signal);
    if (child.closeOnKill) child.emit("close", null, signal);
    return true;
  };
  return child;
}
