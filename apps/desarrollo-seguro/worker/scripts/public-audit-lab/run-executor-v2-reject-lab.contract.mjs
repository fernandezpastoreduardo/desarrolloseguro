import assert from "node:assert/strict";
import test from "node:test";
import { runPublicAuditExecutorV2RejectLab } from "./run-executor-v2-reject-lab.mjs";

const IDS = Object.freeze({
  analysisId: "11111111-1111-4111-8111-111111111111",
  requestId: "22222222-2222-4222-8222-222222222222",
  runId: "33333333-3333-4333-8333-333333333333",
});
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const API_KEY = `sk-${"secret".repeat(8)}`;

test("orchestrates one synthetic V2 reject run with shared identity/budget and complete cleanup", async () => {
  const state = { events: [], buildInput: undefined, runtimeInput: undefined, clientOptions: undefined };
  const result = await runPublicAuditExecutorV2RejectLab({ apiKey: API_KEY }, dependencies(state));

  assert.equal(result.status, "completed");
  assert.equal(result.runId, IDS.runId);
  assert.deepEqual(result.capture, {
    consent: "confirmed", initialStatus: "incomplete", afterActionStatus: "complete", actionOutcome: "applied",
  });
  assert.deepEqual(result.cleanup, { runtime: "closed", image: "removed" });
  assert.deepEqual(state.events, ["client", "build", "runtime", "capture", "runtime-close", "image-remove"]);
  assert.equal(state.buildInput.runId, IDS.runId);
  assert.equal(state.buildInput.imageId, undefined);
  assert.deepEqual(state.runtimeInput.identity, IDS);
  assert.equal(state.runtimeInput.transportBudget.analysisId, IDS.analysisId);
  assert.equal(state.clientOptions.reasoningEffort, "high");
  assert.equal(state.clientOptions.apiKey, API_KEY);
  state.clientOptions.reserve(5);
  assert.equal(state.ledger.snapshot().consumedBytes, 133);
  assert.equal(JSON.stringify(result).includes(API_KEY), false);
  assert.equal(JSON.stringify(result).includes("must-not-be-projected"), false);
  assert.equal(JSON.stringify(state.buildInput).includes(API_KEY), false);
  assert.equal(JSON.stringify(state.runtimeInput).includes(API_KEY), false);
});

test("rejects malformed configuration before building or exposing key-bearing dependencies", async () => {
  const state = { events: [] };
  const result = await runPublicAuditExecutorV2RejectLab({ apiKey: `${API_KEY}\n--bad` }, dependencies(state));

  assert.deepEqual(result, { status: "failed", stage: "configuration", code: "lab_runner_input_invalid" });
  assert.deepEqual(state.events, []);
});

test("does not remove the run image when runtime cleanup is unconfirmed", async () => {
  const state = { events: [] };
  const result = await runPublicAuditExecutorV2RejectLab({ apiKey: API_KEY }, dependencies(state, {
    closeResult: { closed: false },
  }));

  assert.deepEqual(result, {
    status: "failed", stage: "runtime_cleanup", code: "capture_cleanup_failed", runId: IDS.runId,
  });
  assert.equal(state.events.includes("image-remove"), false);
});

test("reports image cleanup failure after an otherwise completed capture", async () => {
  const state = { events: [] };
  const result = await runPublicAuditExecutorV2RejectLab({ apiKey: API_KEY }, dependencies(state, {
    imageCleanup: { removed: false, absent: false },
  }));

  assert.deepEqual(result, {
    status: "failed", stage: "image_cleanup", code: "executor_v2_image_cleanup_failed", runId: IDS.runId,
  });
});

test("fails the smoke when the fixture rejection is not confirmed, while still cleaning both resources", async () => {
  const state = { events: [] };
  const result = await runPublicAuditExecutorV2RejectLab({ apiKey: API_KEY }, dependencies(state, {
    consent: "not_authorized", actionOutcome: null, afterActionStatus: null,
  }));

  assert.deepEqual(result, {
    status: "failed",
    stage: "capture",
    code: "capture_observation_incomplete",
    runId: IDS.runId,
    capture: { consent: "not_authorized", initialStatus: "incomplete", afterActionStatus: null, actionOutcome: null },
  });
  assert.deepEqual(state.events.slice(-2), ["runtime-close", "image-remove"]);
});

test("fails the smoke when the post-reject checkpoint is incomplete despite an applied action", async () => {
  const state = { events: [] };
  const result = await runPublicAuditExecutorV2RejectLab({ apiKey: API_KEY }, dependencies(state, {
    afterActionStatus: "incomplete",
  }));

  assert.equal(result.status, "failed");
  assert.equal(result.code, "capture_observation_incomplete");
  assert.deepEqual(result.capture, {
    consent: "confirmed", initialStatus: "incomplete", afterActionStatus: "incomplete", actionOutcome: "applied",
  });
  assert.deepEqual(state.events.slice(-2), ["runtime-close", "image-remove"]);
});

function dependencies(state, {
  closeResult = { closed: true }, imageCleanup = { removed: true, absent: true }, captureStatus = "completed",
  consent = "confirmed", actionOutcome = "applied", afterActionStatus = "complete",
} = {}) {
  return {
    createIds: () => IDS,
    createBudgetLedger: (analysisId) => {
      assert.equal(analysisId, IDS.analysisId);
      let consumedBytes = 0;
      state.ledger = {
        reserve(byteLength) { consumedBytes += byteLength; return this.snapshot(); },
        snapshot() { return { analysisId, consumedBytes }; },
      };
      return state.ledger;
    },
    resolvePnpmStoreDirectory: async () => "/tmp/pnpm-store",
    buildImage: async (input) => {
      state.events.push("build");
      state.buildInput = input;
      return { image: `desarrolloseguro-public-audit-executor-v2:${IDS.runId}`, imageId: IMAGE_ID, runId: IDS.runId };
    },
    createConsentClient: async (options) => {
      state.events.push("client");
      state.clientOptions = options;
      return { async interpret() { throw new Error("synthetic client is not called by this harness"); } };
    },
    createRuntimeComposition: async (input) => {
      state.events.push("runtime");
      state.runtimeInput = input;
      return {
        status: "protocol-ready",
        runId: IDS.runId,
        handle: {
          async runRejectBranch(client) {
            state.events.push("capture");
            assert.equal(typeof client.interpret, "function");
            input.reserveBytes(128);
            return {
              status: captureStatus,
              runId: IDS.runId,
              consent,
              initial: { status: "incomplete" },
              afterAction: afterActionStatus === null ? null : { status: afterActionStatus },
              consentActionResult: actionOutcome === null ? null : { outcome: actionOutcome, causeCode: null },
              rawEvidence: "must-not-be-projected",
            };
          },
          async close() { state.events.push("runtime-close"); return closeResult; },
        },
      };
    },
    removeImage: async (input) => {
      state.events.push("image-remove");
      assert.equal(input.runId, IDS.runId);
      assert.equal(input.imageId, IMAGE_ID);
      return imageCleanup;
    },
  };
}
