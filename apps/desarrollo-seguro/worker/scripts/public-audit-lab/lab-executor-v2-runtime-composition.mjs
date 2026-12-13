import { createLabExecutorV2ExecutorCreateLifecycle } from "./lab-executor-v2-executor-create-lifecycle.mjs";
import {
  createLabExecutorV2ExecutorRuntimeAttachLifecycle,
  verifyLabExecutorV2ExecutorProcesses,
} from "./lab-executor-v2-runtime-attach-lifecycle.mjs";
import { verifyLabExecutorV2ContainerInspections } from "./lab-executor-v2-container-inspection.mjs";
import { verifyLabExecutorV2NetworkInspection } from "./lab-executor-v2-network-plan.mjs";
import { startLabExecutorV2FixtureProxyAttachLifecycle } from "./lab-executor-v2-fixture-proxy-attach-lifecycle.mjs";
import { startLabExecutorV2ProxyReadinessLifecycle } from "./lab-executor-v2-proxy-readiness-lifecycle.mjs";
import { createLabExecutorV2SupportRunComposition } from "./lab-executor-v2-support-run-composition.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const DEPENDENCY_KEYS = Object.freeze([
  "attachExecutor", "createExecutor", "createSupportRun", "startFixtureProxy", "startProxy", "withRuntimeAttachedContext",
]);

/** Composes the owned V2 lab through a verified executor process that has not received protocol bytes. */
export async function createLabExecutorV2RuntimeComposition(input = {}, dependencies = {}) {
  if (!isRecord(input) || Object.keys(input).some((key) => !["imageId", "runId", "signal"].includes(key)) ||
      !RUN_ID_PATTERN.test(input.runId ?? "") || !IMAGE_ID_PATTERN.test(input.imageId ?? "") ||
      input.signal !== undefined && !isAbortSignal(input.signal)) {
    return failure(input?.runId, "runtime_composition_input_invalid");
  }
  const configured = resolveDependencies(dependencies);
  if (!configured) return failure(input.runId, "runtime_composition_dependencies_invalid");

  let continuationResult;
  let supportRun;
  try {
    supportRun = await configured.createSupportRun({ runId: input.runId, imageId: input.imageId, signal: input.signal }, {
      ...configured.supportRunDependencies,
      withSupportCreatedContext: async (context) => {
        try {
          continuationResult = await continueSupportRun({ context, signal: input.signal, dependencies: configured });
        } catch (error) {
          continuationResult = failure(input.runId, safeContinuationError(error));
        }
      },
    });
  } catch {
    return failure(input.runId, "runtime_composition_support_failed");
  }
  if (!isRecord(supportRun) || supportRun.status === "failed") {
    const processHandle = continuationResult?.handle?.close ? continuationResult.handle : undefined;
    if (processHandle) {
      return await finishFailedContinuation(failure(input.runId,
        safeCode(supportRun?.failureCode, "runtime_composition_support_failed"), { handle: processHandle }), supportRun, input.runId);
    }
    return projectSupportFailure(supportRun, input.runId);
  }
  if (supportRun.status === "support-created" && isRecord(supportRun.handle) && typeof supportRun.handle.close === "function" &&
      (!isRecord(supportRun.receipt) || supportRun.receipt.valid !== true || supportRun.receipt.runId !== input.runId ||
       !isRecord(supportRun.resources) || !Array.isArray(supportRun.resources.containers) || !Array.isArray(supportRun.resources.networks))) {
    return await finishFailedContinuation(failure(input.runId, "runtime_composition_support_invalid",
      continuationResult?.handle?.close ? { handle: continuationResult.handle } : {}), supportRun, input.runId);
  }
  if (supportRun.status !== "support-created" || !isRecord(supportRun.handle) || typeof supportRun.handle.close !== "function") {
    if (continuationResult?.handle?.close) {
      return await finishFailedContinuation(failure(input.runId, "runtime_composition_support_invalid", { handle: continuationResult.handle }), undefined, input.runId);
    }
    return failure(input.runId, "runtime_composition_support_invalid");
  }
  if (!continuationResult) {
    return await finishFailedContinuation(failure(input.runId, "runtime_composition_context_missing"), supportRun, input.runId);
  }
  if (continuationResult.status === "failed") {
    return await finishFailedContinuation(continuationResult, supportRun, input.runId);
  }
  if (continuationResult.status !== "runtime-attached" || !isRecord(continuationResult.receipt) ||
      !isRecord(continuationResult.handle) || typeof continuationResult.handle.close !== "function" ||
      typeof continuationResult.handle.takeAttachedProcess !== "function") {
    return await finishFailedContinuation(failure(input.runId, "runtime_composition_result_invalid"), supportRun, input.runId);
  }
  return continuationResult;
}

async function continueSupportRun({ context, signal, dependencies }) {
  validateContext(context);
  const base = {
    runId: context.runId,
    plan: context.plan,
    networkAddresses: context.networkAddresses,
    imageIds: context.imageIds,
    fixtureIdentity: context.fixtureIdentity,
    certificateDirectory: context.certificateDirectory,
    dockerClient: context.dockerClient,
    signal,
    timeoutMs: undefined,
    monotonicNow: undefined,
  };
  const supportRun = Object.freeze({
    status: "support-created",
    receipt: context.supportRun.receipt,
    resources: context.resources,
  });
  const supportImageIds = Object.freeze({ fixture: context.imageIds.fixture, proxy: context.imageIds.proxy });
  const sharedDependencies = {
    cleanupOwnedResources: context.cleanupOwnedResources,
  };

  const fixtureProxyStage = await dependencies.startFixtureProxy({
    ...base,
    imageIds: supportImageIds,
    supportRun,
    dependencies: {
      ...sharedDependencies,
      read: {
        inspectSupportCreated: (request) => inspectSnapshot(context, request, false),
        inspectFixtureReady: (request) => inspectSnapshot(context, request, false),
        inspectFixtureRuntime: (request) => inspectSnapshot(context, request, false),
      },
    },
  });
  if (!isSuccessfulStage(fixtureProxyStage, "fixture-running-proxy-connected")) {
    return projectStageFailure(fixtureProxyStage, "fixture_proxy_attach_failed", context.runId);
  }

  const fixtureProxyReady = await dependencies.startProxy({
    ...base,
    imageIds: supportImageIds,
    fixtureStage: fixtureProxyStage,
    resources: context.resources,
    dependencies: {
      ...sharedDependencies,
      read: {
        inspectFixtureRuntime: (request) => inspectSnapshot(context, request, false),
        inspectFixtureProxyReady: (request) => inspectSnapshot(context, request, false),
      },
    },
  });
  if (!isSuccessfulStage(fixtureProxyReady, "fixture-proxy-ready")) {
    return projectStageFailure(fixtureProxyReady, "proxy_readiness_failed", context.runId);
  }

  const executorCreated = await dependencies.createExecutor({
    ...base,
    certificatePath: context.certificatePath,
    image: `desarrolloseguro-public-audit-executor-v2:${context.runId}`,
    hostname: context.plan.allowedTunnel.hostname,
    fixtureProxyStage: fixtureProxyReady,
    resources: context.resources,
    dependencies: {
      ...sharedDependencies,
      read: {
        inspectFixtureProxyReady: (request) => inspectSnapshot(context, request, false),
        inspectPreStart: (request) => inspectSnapshot(context, request, true),
      },
    },
  });
  if (!isSuccessfulStage(executorCreated, "executor-created")) {
    return projectStageFailure(executorCreated, "executor_create_failed", context.runId);
  }

  const resources = appendExecutor(context.resources, executorCreated.receipt.container, context.runId);
  const runtimeAttached = await dependencies.attachExecutor({
    ...base,
    executorStage: executorCreated,
    resources,
    dependencies: {
      read: {
        inspectPreStart: (request) => inspectSnapshot(context, request, true),
        inspectRuntime: (request) => inspectSnapshot(context, request, true),
      },
    },
  });
  if (!isSuccessfulStage(runtimeAttached, "runtime-attached")) {
    return projectStageFailure(runtimeAttached, "executor_runtime_attach_failed", context.runId);
  }
  const runtimeHandle = createRuntimeHandle(runtimeAttached.handle, context.runId);
  if (dependencies.withRuntimeAttachedContext) {
    try {
      const scopedContext = createScopedRuntimeContext({ context, resources, runtimeHandle, signal });
      await dependencies.withRuntimeAttachedContext(scopedContext);
    } catch {
      let cleanup;
      try { cleanup = await runtimeHandle.close(); } catch { cleanup = undefined; }
      return failure(context.runId, "runtime_composition_continuation_failed", {
        cleanupComplete: cleanup?.closed === true,
        inventoryEmpty: cleanup?.closed === true,
        sentinelPreserved: cleanup?.closed !== true,
        ...(cleanup?.closed === true ? {} : { handle: runtimeHandle }),
      });
    }
  }
  return Object.freeze({
    status: "runtime-attached",
    runId: context.runId,
    receipt: runtimeAttached.receipt,
    handle: runtimeHandle,
  });
}

async function inspectSnapshot(context, request, includeExecutor) {
  if (!isRecord(request) || !Number.isSafeInteger(request.timeoutMs) || request.timeoutMs < 1 || request.timeoutMs > 15_000) {
    throw new Error("runtime_composition_inspection_invalid");
  }
  const roles = includeExecutor ? ["fixture", "proxy", "public-audit-executor-v2"] : ["fixture", "proxy"];
  const containers = await Promise.all(roles.map(async (role) => {
    const item = role === "public-audit-executor-v2"
      ? { id: request.executorId, runId: context.runId }
      : context.resources.containers.find((row) => row.role === role);
    if (!item || item.runId !== context.runId || !/^[0-9a-f]{64}$/u.test(item.id)) throw new Error("runtime_composition_inspection_invalid");
    return context.inspectResource({ kind: "container", id: item.id, timeoutMs: request.timeoutMs });
  }));
  const networks = await Promise.all(["fixture-network", "browser-network"].map(async (role) => {
    const item = context.resources.networks.find((row) => row.role === role);
    if (!item || item.runId !== context.runId || !/^[0-9a-f]{64}$/u.test(item.id)) throw new Error("runtime_composition_inspection_invalid");
    return context.inspectResource({ kind: "network", id: item.id, timeoutMs: request.timeoutMs });
  }));
  return Object.freeze({
    rawNetworks: Object.freeze(networks),
    rawInspections: Object.freeze(Object.fromEntries(roles.map((role, index) => [roleKey(role), Object.freeze([containers[index]])]))),
  });
}

function appendExecutor(resources, executor, runId) {
  if (!isRecord(executor) || executor.role !== "public-audit-executor-v2" || executor.state !== "created" ||
      executor.endpointAttached !== false || executor.publishedPorts !== false || !/^[0-9a-f]{64}$/u.test(executor.id) ||
      typeof executor.name !== "string") throw new Error("runtime_composition_executor_receipt_invalid");
  return Object.freeze({
    containers: Object.freeze([...resources.containers, Object.freeze({
      id: executor.id, name: executor.name, runId, role: executor.role, state: executor.state,
    })]),
    networks: resources.networks,
    sentinel: resources.sentinel,
  });
}

function createRuntimeHandle(runtimeHandle, runId) {
  let taken = false;
  let closed = false;
  let closePromise;
  return Object.freeze({
    runId,
    takeAttachedProcess() {
      if (closed || taken) throw new Error("executor_runtime_attach_process_unavailable");
      taken = true;
      return runtimeHandle.takeAttachedProcess();
    },
    async close() {
      if (closed) return Object.freeze({ closed: true });
      if (!closePromise) closePromise = Promise.resolve().then(() => runtimeHandle.close()).then((result) => {
        if (result?.closed === true) closed = true;
        else closePromise = undefined;
        return result;
      }, () => {
        closePromise = undefined;
        return Object.freeze({ closed: false, code: "runtime_composition_cleanup_failed" });
      });
      return closePromise;
    },
  });
}

function createScopedRuntimeContext({ context, resources, runtimeHandle, signal }) {
  const executor = resources.containers.find((item) => item.role === "public-audit-executor-v2");
  if (!executor || executor.runId !== context.runId || !/^[0-9a-f]{64}$/u.test(executor.id)) {
    throw new Error("runtime_composition_executor_receipt_invalid");
  }
  return Object.freeze({
    runId: context.runId,
    plan: context.plan,
    imageId: context.imageId,
    imageIds: context.imageIds,
    networkAddresses: context.networkAddresses,
    fixtureIdentity: context.fixtureIdentity,
    certificateDirectory: context.certificateDirectory,
    resources,
    dockerClient: context.dockerClient,
    inspectResource: context.inspectResource,
    cleanupOwnedResources: context.cleanupOwnedResources,
    runtimeHandle,
    verifyRuntimeTopology: async () => verifyRuntimeTopology({ context, resources, executorId: executor.id, signal }),
  });
}

async function verifyRuntimeTopology({ context, resources, executorId, signal }) {
  try {
    const snapshot = await inspectSnapshot(context, { executorId, timeoutMs: 15_000 }, true);
    const networkInspection = verifyLabExecutorV2NetworkInspection(context.plan, snapshot.rawNetworks, context.networkAddresses);
    if (networkInspection?.valid !== true) return false;
    const receipt = verifyLabExecutorV2ContainerInspections({
      plan: context.plan,
      imageIds: context.imageIds,
      fixtureIdentity: context.fixtureIdentity,
      certificateDirectory: context.certificateDirectory,
      networkInspection,
      networkAddresses: context.networkAddresses,
      rawInspections: snapshot.rawInspections,
    });
    if (receipt?.valid !== true || receipt.runId !== context.runId) return false;
    for (const resource of resources.containers) {
      const observed = receipt.containers.find(({ role }) => role === resource.role);
      if (!observed || observed.id !== resource.id || observed.name !== resource.name) return false;
    }
    for (const resource of resources.networks) {
      const observed = networkInspection.networks.find(({ name }) => name === resource.name);
      if (!observed || observed.id !== resource.id) return false;
    }
    const executor = receipt.containers.find(({ role }) => role === "public-audit-executor-v2");
    if (!executor || executor.id !== executorId || executor.state !== "running") return false;
    const wrapperPid = snapshot.rawInspections.executor[0]?.State?.Pid;
    const top = await context.dockerClient.run(["top", executorId, "-eo", "pid,comm,args"], { timeoutMs: 15_000, signal });
    return isRecord(top) && top.stderr === "" && verifyLabExecutorV2ExecutorProcesses(top.stdout, wrapperPid);
  } catch {
    return false;
  }
}

async function finishFailedContinuation(result, supportRun, runId) {
  let cleanup;
  if (typeof result.handle?.close === "function") {
    try { cleanup = await result.handle.close(); } catch { cleanup = undefined; }
  }
  if (!isCompleteCleanup(cleanup) && typeof supportRun?.handle?.close === "function") {
    try { cleanup = await supportRun.handle.close(); } catch { cleanup = undefined; }
  }
  const cleanupComplete = isCompleteCleanup(cleanup) || result.cleanupComplete === true;
  return Object.freeze({
    status: "failed",
    runId,
    code: safeCode(result.code, "runtime_composition_failed"),
    cleanupComplete,
    inventoryEmpty: isCompleteCleanup(cleanup) || result.inventoryEmpty === true,
    sentinelPreserved: cleanupComplete ? false : cleanup?.sentinelPreserved === true || result.sentinelPreserved !== false,
    ...(!cleanupComplete && result.handle?.close ? { handle: result.handle } : {}),
  });
}

function isCompleteCleanup(value) {
  return value?.closed === true || value?.cleanupComplete === true && value.inventoryEmpty === true && value.sentinelPreserved === false;
}

function resolveDependencies(input) {
  if (!isRecord(input) || Object.keys(input).some((key) => ![...DEPENDENCY_KEYS, "supportRunDependencies"].includes(key))) return undefined;
  const configured = {
    createSupportRun: input.createSupportRun ?? createLabExecutorV2SupportRunComposition,
    startFixtureProxy: input.startFixtureProxy ?? startLabExecutorV2FixtureProxyAttachLifecycle,
    startProxy: input.startProxy ?? startLabExecutorV2ProxyReadinessLifecycle,
    createExecutor: input.createExecutor ?? createLabExecutorV2ExecutorCreateLifecycle,
    attachExecutor: input.attachExecutor ?? createLabExecutorV2ExecutorRuntimeAttachLifecycle,
    withRuntimeAttachedContext: input.withRuntimeAttachedContext,
    supportRunDependencies: input.supportRunDependencies ?? {},
  };
  if (DEPENDENCY_KEYS.filter((key) => key !== "withRuntimeAttachedContext").some((key) => typeof configured[key] !== "function") ||
      configured.withRuntimeAttachedContext !== undefined && typeof configured.withRuntimeAttachedContext !== "function" ||
      !isRecord(configured.supportRunDependencies)) return undefined;
  return configured;
}

function validateContext(value) {
  if (!isRecord(value) || !RUN_ID_PATTERN.test(value.runId ?? "") || !IMAGE_ID_PATTERN.test(value.imageId ?? "") ||
      !isRecord(value.plan) || value.plan.runId !== value.runId || !isRecord(value.networkAddresses) ||
      value.networkAddresses.runId !== value.runId || !isRecord(value.imageIds) ||
      value.imageIds.fixture !== value.imageId || value.imageIds.proxy !== value.imageId || value.imageIds.executor !== value.imageId ||
      !isRecord(value.fixtureIdentity) || !isRecord(value.resources) || !Array.isArray(value.resources.containers) ||
      !Array.isArray(value.resources.networks) || !isRecord(value.supportRun) || value.supportRun.status !== "support-created" ||
      value.supportRun.receipt?.valid !== true || value.supportRun.receipt.runId !== value.runId ||
      typeof value.inspectResource !== "function" || typeof value.cleanupOwnedResources !== "function" ||
      !/\/ca\.pem$/u.test(value.certificatePath ?? "")) throw new Error("runtime_composition_context_invalid");
}

function isSuccessfulStage(value, status) {
  return isRecord(value) && value.status === status && value.receipt?.valid === true && isRecord(value.handle);
}

function projectStageFailure(value, fallback, runId) {
  return failure(runId, safeCode(value?.code, fallback), {
    cleanupComplete: value?.cleanupComplete === true,
    inventoryEmpty: value?.inventoryEmpty === true,
    sentinelPreserved: value?.sentinelPreserved !== false,
    ...(typeof value?.handle?.close === "function" ? { handle: value.handle } : {}),
  });
}

function projectSupportFailure(value, runId) {
  return failure(runId, safeCode(value?.failureCode, "runtime_composition_support_failed"), {
    cleanupComplete: value?.cleanupComplete === true,
    inventoryEmpty: value?.inventoryEmpty === true,
    sentinelPreserved: value?.sentinelPreserved !== false,
    ...(typeof value?.handle?.close === "function" ? { handle: value.handle } : {}),
  });
}

function failure(runId, code, extra = {}) {
  return Object.freeze({ status: "failed", ...(typeof runId === "string" ? { runId } : {}), code, ...extra });
}

function safeCode(value, fallback) {
  return typeof value === "string" && /^[a-z0-9_]{1,96}$/u.test(value) ? value : fallback;
}

function safeContinuationError(error) {
  const code = error?.message;
  return typeof code === "string" && /^(?:runtime_composition|fixture_proxy_attach|proxy_readiness|executor_create|executor_runtime_attach)_[a-z0-9_]{1,80}$/u.test(code)
    ? code
    : "runtime_composition_failed";
}

function roleKey(role) {
  return role === "public-audit-executor-v2" ? "executor" : role;
}

function isAbortSignal(value) {
  return isRecord(value) && typeof value.aborted === "boolean" &&
    typeof value.addEventListener === "function" && typeof value.removeEventListener === "function";
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
