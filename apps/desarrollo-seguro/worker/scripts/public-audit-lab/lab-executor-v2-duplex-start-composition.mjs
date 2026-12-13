import { performance } from "node:perf_hooks";
import { isDeepStrictEqual } from "node:util";
import { createLabExecutorV2RuntimeComposition } from "./lab-executor-v2-runtime-composition.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const DEPENDENCY_KEYS = Object.freeze(["adoptProcess", "createBridge", "createRuntimeComposition", "runRejectBranch", "runtimeDependencies"]);
const SAFE_BRIDGE_FAILURES = new Set(["capture_cancelled", "capture_cleanup_failed", "capture_protocol_failed", "capture_timeout"]);
const PROXY_URL = "http://public-capture-proxy:3128";

/** Starts the V2 protocol on the already attached synthetic LAB executor. */
export async function createLabExecutorV2DuplexStartComposition(input = {}, dependencies = {}) {
  const parsed = validateInput(input);
  if (!parsed) return failure(input?.runId, "duplex_start_input_invalid");
  const configured = resolveDependencies(dependencies);
  if (!configured) return failure(parsed.runId, "duplex_start_dependencies_invalid");

  let bridgeResult;
  let runtimeResult;
  try {
    runtimeResult = await configured.createRuntimeComposition({
      runId: parsed.runId,
      imageId: parsed.imageId,
      signal: parsed.signal,
    }, {
      ...configured.runtimeDependencies,
      withRuntimeAttachedContext: async (context) => {
        bridgeResult = await startBridge(context, parsed, configured);
      },
    });
  } catch {
    return failure(parsed.runId, "duplex_start_runtime_failed");
  }
  if (!isRecord(runtimeResult) || runtimeResult.status === "failed") return projectRuntimeFailure(runtimeResult, parsed.runId);
  if (bridgeResult?.status === "failed" && runtimeResult?.status === "runtime-attached" && bridgeResult.cleanupComplete !== true) {
    const cleanup = await safeCloseRuntime(runtimeResult.handle);
    if (cleanup?.closed === true) {
      const failedResult = { ...bridgeResult };
      delete failedResult.handle;
      return Object.freeze({ ...failedResult, cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false });
    }
  }
  if (bridgeResult) return bridgeResult;
  if (runtimeResult.status === "runtime-attached" && isRecord(runtimeResult.handle) && typeof runtimeResult.handle.close === "function") {
    const cleanup = await safeCloseRuntime(runtimeResult.handle);
    return failure(parsed.runId, "duplex_start_context_missing", {
      ...cleanupProjection(cleanup),
      ...(cleanup?.closed === true ? {} : { handle: createRecoveryHandle(undefined, runtimeResult.handle) }),
    });
  }
  return failure(parsed.runId, "duplex_start_runtime_invalid");
}

async function startBridge(context, input, dependencies) {
  let bridge;
  let child;
  try {
    validateRuntimeContext(context, input.runId);
    const hostname = context.plan.allowedTunnel.hostname;
    if (hostname !== `scan-${input.runId}.example.net`) throw new Error("duplex_start_fixture_hostname_invalid");
    child = context.runtimeHandle.takeAttachedProcess();
    const openProcess = createAdoptedProcessOpener({ child, input, dependencies });
    bridge = await dependencies.createBridge({
      identity: input.identity,
      requestedHostname: hostname,
      targetUrl: `https://${hostname}/`,
      deadlineAt: input.deadlineAt,
      proxyUrl: PROXY_URL,
      profileVersion: "public-audit-v1",
      branch: "reject",
      signal: input.signal,
      reserveBytes: input.reserveBytes,
      ...(input.transportBudget ? { transportBudget: input.transportBudget } : {}),
      process: { dockerBinary: "docker", dockerSocketPath: "/var/run/docker.sock", args: [] },
      now: input.now,
      ...(input.turnTimeoutMs ? { turnTimeoutMs: input.turnTimeoutMs } : {}),
      openProcess,
    });
    assertBridge(bridge);
    await bridge.attach();
    await bridge.verifyRuntimeTopology(() => context.verifyRuntimeTopology());
    await bridge.start();
    return Object.freeze({
      status: "protocol-ready",
      runId: input.runId,
      handle: createBridgeHandle(bridge, context.runtimeHandle, input, dependencies),
    });
  } catch (error) {
    const code = safeBridgeCode(error?.message);
    try { await bridge?.abort("capture_protocol_failed"); } catch { /* Runtime cleanup remains authoritative. */ }
    const cleanup = await safeCloseRuntime(context?.runtimeHandle);
    return failure(input.runId, code, {
      ...cleanupProjection(cleanup),
      ...(cleanup?.closed === true ? {} : { handle: createRecoveryHandle(bridge, context?.runtimeHandle) }),
    });
  }
}

function createAdoptedProcessOpener({ child, input, dependencies }) {
  let opened = false;
  return async (authorizeHeader) => {
    if (opened) throw new Error("capture_protocol_failed");
    opened = true;
    return dependencies.adoptProcess(child, {
      deadlineAt: input.deadlineAt,
      signal: input.signal,
      now: input.now,
      turnTimeoutMs: input.turnTimeoutMs,
      authorizeHeader,
    });
  };
}

function createBridgeHandle(bridge, runtimeHandle, input, dependencies) {
  let closed = false;
  let closePromise;
  let rejectFlowPromise;
  let rejectFlowStarted = false;
  const abort = async () => {
    if (closed) return Object.freeze({ closed: true });
    try { await bridge.abort("capture_cancelled"); } catch { /* Runtime cleanup remains authoritative. */ }
    const result = await safeCloseRuntime(runtimeHandle);
    if (result?.closed === true) closed = true;
    return result?.closed === true
      ? Object.freeze({ closed: true })
      : Object.freeze({ closed: false, code: "capture_cleanup_failed", sentinelPreserved: true });
  };
  return Object.freeze({
    captureCheckpoint: (checkpointIndex) => bridge.captureCheckpoint(checkpointIndex),
    receiveNext: () => bridge.receiveNext(),
    decideConsent: (decision) => bridge.decideConsent(decision),
    checkpointOutcomes: () => bridge.checkpointOutcomes(),
    async runRejectBranch(client) {
      if (closed || closePromise || rejectFlowStarted || !client || typeof client.interpret !== "function") {
        return Object.freeze({ status: "failed", runId: input.runId, code: "reject_flow_state_invalid" });
      }
      rejectFlowStarted = true;
      const run = dependencies.runRejectBranch ?? runStartedRejectFlow;
      rejectFlowPromise = (async () => {
        try {
          const result = await run({
          bridge: Object.freeze({
            captureCheckpoint: (index) => bridge.captureCheckpoint(index),
            receiveNext: () => bridge.receiveNext(),
            decideConsent: (decision) => bridge.decideConsent(decision),
            abort,
          }),
          client,
          signal: input.signal,
          deadlineAt: input.deadlineAt,
          now: input.now,
        });
          return projectRejectFlowResult(input.runId, result);
        } catch (error) {
          const code = SAFE_FLOW_ERRORS.has(error?.message) ? error.message : "capture_protocol_failed";
          return Object.freeze({ status: "failed", runId: input.runId, code });
        }
      })();
      return rejectFlowPromise;
    },
    async close() {
      if (closed) return Object.freeze({ closed: true });
      if (!closePromise) closePromise = Promise.resolve(rejectFlowPromise)
        .then(() => closeBridgeAndRuntime(bridge, runtimeHandle)).then((result) => {
        if (result.closed) closed = true;
        else closePromise = undefined;
        return result;
      });
      return closePromise;
    },
    abort,
  });
}

const SAFE_FLOW_ERRORS = new Set([
  "capture_cancelled", "capture_timeout", "capture_budget_exceeded", "capture_cleanup_failed",
  "capture_observation_incomplete", "capture_protocol_failed",
]);

async function runStartedRejectFlow(input) {
  const moduleUrl = new globalThis.URL("../../dist/public-audit-capture-reject-branch-host-flow-v2.js", import.meta.url);
  const { runPublicAuditCaptureRejectBranchStartedHostFlowV2 } = await import(moduleUrl.href);
  return runPublicAuditCaptureRejectBranchStartedHostFlowV2(input);
}

function projectRejectFlowResult(runId, value) {
  if (!isRecord(value) || !["confirmed", "not_authorized"].includes(value.consent) ||
      !isCheckpointSummary(value.initial) ||
      value.afterAction !== null && !isCheckpointSummary(value.afterAction) ||
      value.consentActionResult !== null && (!isRecord(value.consentActionResult) ||
        !["applied", "not_applied", "uncertain"].includes(value.consentActionResult.outcome) ||
        value.consentActionResult.causeCode !== null && !SAFE_CONSENT_CAUSES.has(value.consentActionResult.causeCode) ||
        (value.consentActionResult.outcome === "applied") !== (value.consentActionResult.causeCode === null))) {
    return Object.freeze({ status: "failed", runId, code: "capture_protocol_failed" });
  }
  return Object.freeze({
    status: "completed", runId, consent: value.consent,
    initial: checkpointSummary(value.initial),
    afterAction: value.afterAction === null ? null : checkpointSummary(value.afterAction),
    consentActionResult: value.consentActionResult === null ? null : Object.freeze({
      outcome: value.consentActionResult.outcome,
      causeCode: value.consentActionResult.causeCode,
    }),
  });
}

const SAFE_CONSENT_CAUSES = new Set([
  "consent_capture_unavailable", "consent_capture_budget_exceeded", "consent_capture_image_invalid",
  "consent_capture_ax_limit", "consent_prompt_candidate_limit", "consent_prompt_control_limit",
  "consent_prompt_name_limit", "consent_prompt_bytes_limit", "consent_prompt_control_character",
  "consent_decision_unavailable", "consent_decision_unconfirmed", "consent_decision_invalid",
  "consent_control_stale", "consent_control_not_actionable", "consent_action_cancelled",
  "consent_action_timeout", "consent_action_outcome_uncertain", "capture_budget_exceeded",
  "capture_timeout", "capture_observation_incomplete",
]);

const SAFE_SOURCES = new Set([
  "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket",
  "beacon", "iframe", "deferred_script", "form", "consent",
]);

function isCheckpointSummary(value) {
  return isRecord(value) && [0, 1].includes(value.checkpointIndex) &&
    ["complete", "incomplete"].includes(value.status) && isRecord(value.acceptedCounts) &&
    Object.keys(value.acceptedCounts).length === 14 &&
    Object.keys(value.acceptedCounts).every((source) => SAFE_SOURCES.has(source)) &&
    Object.values(value.acceptedCounts).every((count) => Number.isSafeInteger(count) && count >= 0) &&
    Array.isArray(value.incompleteSources) && new Set(value.incompleteSources).size === value.incompleteSources.length &&
    value.incompleteSources.every((source) => SAFE_SOURCES.has(source));
}

function checkpointSummary(value) {
  const acceptedCounts = {};
  for (const source of SAFE_SOURCES) acceptedCounts[source] = value.acceptedCounts[source];
  return Object.freeze({
    checkpointIndex: value.checkpointIndex,
    status: value.status,
    acceptedCounts: Object.freeze(acceptedCounts),
    incompleteSources: Object.freeze([...value.incompleteSources]),
  });
}

async function closeBridgeAndRuntime(bridge, runtimeHandle) {
  let runtimeCleanup;
  try {
    await bridge.close(async () => {
      runtimeCleanup = await runtimeHandle.close();
      return runtimeCleanup?.closed === true;
    });
    if (runtimeCleanup?.closed === true) return Object.freeze({ closed: true });
  } catch { /* A terminal bridge failure falls through to abort and run cleanup. */ }
  try { await bridge.abort("capture_cleanup_failed"); } catch { /* Keep cleanup retryable through runtimeHandle. */ }
  runtimeCleanup = await safeCloseRuntime(runtimeHandle);
  return runtimeCleanup?.closed === true
    ? Object.freeze({ closed: true })
    : Object.freeze({ closed: false, code: "capture_cleanup_failed", sentinelPreserved: true });
}

function createRecoveryHandle(bridge, runtimeHandle) {
  let promise;
  return Object.freeze({
    close: async () => {
      if (!promise) promise = (async () => {
        try { await bridge?.abort("capture_cleanup_failed"); } catch { /* Cleanup is still attempted. */ }
        const result = await safeCloseRuntime(runtimeHandle);
        if (result?.closed !== true) promise = undefined;
        return result?.closed === true
          ? Object.freeze({ closed: true })
          : Object.freeze({ closed: false, code: "capture_cleanup_failed", sentinelPreserved: true });
      })();
      return promise;
    },
  });
}

async function safeCloseRuntime(handle) {
  if (!isRecord(handle) || typeof handle.close !== "function") return undefined;
  try { return await handle.close(); } catch { return undefined; }
}

function cleanupProjection(value) {
  const closed = value?.closed === true;
  const complete = closed || value?.cleanupComplete === true && value.inventoryEmpty === true && value.sentinelPreserved === false;
  return {
    cleanupComplete: complete,
    inventoryEmpty: closed || value?.inventoryEmpty === true,
    sentinelPreserved: complete ? false : value?.sentinelPreserved !== false,
  };
}

function validateInput(value) {
  const keys = ["deadlineAt", "identity", "imageId", "now", "reserveBytes", "runId", "signal", "transportBudget", "turnTimeoutMs"];
  const now = value?.now ?? (() => performance.now());
  if (!isRecord(value) || Object.keys(value).some((key) => !keys.includes(key)) ||
      !RUN_ID_PATTERN.test(value.runId ?? "") || !IMAGE_ID_PATTERN.test(value.imageId ?? "") ||
      !(value.signal instanceof globalThis.AbortSignal) || !isRecord(value.identity) ||
      !isDeepStrictEqual(Object.keys(value.identity).sort(), ["analysisId", "requestId", "runId"].sort()) ||
      !Object.values(value.identity).every((item) => typeof item === "string" && RUN_ID_PATTERN.test(item)) ||
      new Set(Object.values(value.identity)).size !== 3 || value.identity.runId !== value.runId ||
      typeof value.reserveBytes !== "function" || !Number.isFinite(value.deadlineAt) ||
      typeof now !== "function" || value.deadlineAt <= now() ||
      value.transportBudget !== undefined && value.transportBudget?.analysisId !== value.identity.analysisId ||
      value.turnTimeoutMs !== undefined && (!Number.isSafeInteger(value.turnTimeoutMs) || value.turnTimeoutMs < 1 || value.turnTimeoutMs > 30_000)) {
    return undefined;
  }
  return { ...value, identity: Object.freeze({ ...value.identity }), now };
}

function resolveDependencies(value) {
  if (!isRecord(value) || Object.keys(value).some((key) => !DEPENDENCY_KEYS.includes(key))) return undefined;
  const runtimeDependencies = value.runtimeDependencies ?? {};
  if (!isRecord(runtimeDependencies) ||
      value.runRejectBranch !== undefined && typeof value.runRejectBranch !== "function") return undefined;
  return {
    createRuntimeComposition: value.createRuntimeComposition ?? createLabExecutorV2RuntimeComposition,
    createBridge: value.createBridge ?? createDefaultBridge,
    adoptProcess: value.adoptProcess ?? adoptDefaultProcess,
    runRejectBranch: value.runRejectBranch,
    runtimeDependencies,
  };
}

async function createDefaultBridge(options) {
  const moduleUrl = new globalThis.URL("../../dist/public-audit-capture-docker-executor-bridge-v2.js", import.meta.url);
  const { createPublicAuditCaptureDockerExecutorBridgeV2 } = await import(moduleUrl.href);
  return createPublicAuditCaptureDockerExecutorBridgeV2(options);
}

async function adoptDefaultProcess(child, options) {
  const moduleUrl = new globalThis.URL("../../dist/public-audit-capture-duplex-process-v2.js", import.meta.url);
  const { adoptPublicAuditCaptureDuplexChildV2 } = await import(moduleUrl.href);
  return adoptPublicAuditCaptureDuplexChildV2(child, options);
}

function validateRuntimeContext(context, runId) {
  if (!isRecord(context) || context.runId !== runId || !isRecord(context.plan) ||
      context.plan.allowedTunnel?.hostname !== `scan-${runId}.example.net` ||
      !isRecord(context.runtimeHandle) || typeof context.runtimeHandle.takeAttachedProcess !== "function" ||
      typeof context.runtimeHandle.close !== "function" || typeof context.verifyRuntimeTopology !== "function") {
    throw new Error("duplex_start_runtime_context_invalid");
  }
}

function assertBridge(value) {
  const methods = ["abort", "attach", "captureCheckpoint", "checkpointOutcomes", "close", "decideConsent", "receiveNext", "start", "verifyRuntimeTopology"];
  if (!isRecord(value) || methods.some((name) => typeof value[name] !== "function")) throw new Error("duplex_start_bridge_invalid");
}

function projectRuntimeFailure(value, runId) {
  return failure(runId, safeBridgeCode(value?.code ?? value?.failureCode, "duplex_start_runtime_failed"), {
    cleanupComplete: value?.cleanupComplete === true,
    inventoryEmpty: value?.inventoryEmpty === true,
    sentinelPreserved: value?.sentinelPreserved !== false,
    ...(typeof value?.handle?.close === "function" ? { handle: value.handle } : {}),
  });
}

function safeBridgeCode(value, fallback = "duplex_start_failed") {
  return typeof value === "string" && (SAFE_BRIDGE_FAILURES.has(value) ||
    /^(?:duplex_start|runtime_composition|support_run|fixture_proxy_attach|proxy_readiness|executor_create|executor_runtime_attach)_[a-z0-9_]{1,80}$/u.test(value))
    ? value
    : fallback;
}

function failure(runId, code, extra = {}) {
  return Object.freeze({ status: "failed", ...(typeof runId === "string" ? { runId } : {}), code, ...extra });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
