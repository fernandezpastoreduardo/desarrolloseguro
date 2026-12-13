import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import {
  createLabExecutorV2LocalDockerClient,
  isValidatedLabExecutorV2LocalDockerClient,
} from "./lab-executor-v2-local-docker-client.mjs";
import { cleanupLabExecutorV2Support } from "./lab-executor-v2-support-cleanup.mjs";
import { createLabExecutorV2SupportCleanupDockerAdapter } from "./lab-executor-v2-support-cleanup-docker.mjs";
import { createLabExecutorV2SupportCertificates } from "./lab-executor-v2-support-certificates.mjs";
import { createLabExecutorV2SupportResourceDockerAdapter } from "./lab-executor-v2-support-resource-docker.mjs";
import { createLabExecutorV2SupportRunCoordinator } from "./lab-executor-v2-support-run-coordinator.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const OPERATION_TIMEOUT_MS = 15_000;
const RESOURCE_PORTS = Object.freeze([
  "preflight", "listRunInventory", "inspectCanonicalResource", "inspectResource", "inspectImage",
  "listNetworkIpam", "createSentinel", "createNetwork", "createContainer",
]);
const CERTIFICATE_PORTS = Object.freeze(["prepareCertificates", "removeCertificates", "discardPreparedCertificates"]);
const DEPENDENCY_KEYS = Object.freeze([
  "certificateOptions", "cleanupDockerAdapter", "cleanupSupport", "coordinate", "withSupportCreatedContext",
  "createResourceAdapter", "createCertificatesAdapter", "dockerEnvironment", "dockerExecFile",
]);

/** Wires one pinned local Docker client to the support-run lifecycle and cleanup. */
export async function createLabExecutorV2SupportRunComposition(input = {}, dependencies = {}) {
  const parsed = validateInput(input);
  if (!parsed.valid) return compositionFailure(parsed.runId, "support_run_composition_input_invalid");
  const { runId, imageId, signal } = parsed;
  const configured = resolveDependencies(dependencies);
  if (!configured) return compositionFailure(runId, "support_run_composition_input_invalid");

  const plan = createLabExecutorV2NetworkPlan({ runId });
  let dockerClient;
  try {
    dockerClient = await createLabExecutorV2LocalDockerClient(createDockerClientOptions(configured, signal));
  } catch {
    return compositionFailure(runId, "support_run_composition_docker_client_failed");
  }
  if (!isValidatedLabExecutorV2LocalDockerClient(dockerClient)) {
    return compositionFailure(runId, "support_run_composition_docker_client_failed");
  }

  let resourceBundle;
  try {
    resourceBundle = configured.createResourceAdapter({ plan, imageId, dockerClient });
    assertResourceBundle(resourceBundle, dockerClient);
  } catch {
    return compositionFailure(runId, "support_run_composition_resource_adapter_failed");
  }

  let certificatePorts;
  try {
    certificatePorts = await configured.createCertificatesAdapter(configured.certificateOptions);
    assertCertificatePorts(certificatePorts);
  } catch {
    return compositionFailure(runId, "support_run_composition_certificates_adapter_failed");
  }

  const operations = Object.freeze({
    ...pickPorts(resourceBundle.operations, RESOURCE_PORTS),
    ...pickPorts(certificatePorts, CERTIFICATE_PORTS),
    cleanup: (cleanupInput) => runOwnedCleanup({
      cleanupInput,
      expectedPlan: plan,
      dockerClient,
      dependencies: configured,
    }),
  });

  try {
    const coordinateInput = { runId, imageId, operations, signal };
    if (configured.withSupportCreatedContext) {
      coordinateInput.withSupportCreatedContext = async (coordinatorContext) => {
        const context = createScopedContext({
          coordinatorContext,
          runId,
          imageId,
          plan,
          dockerClient,
          resourceOperations: resourceBundle.operations,
          configured,
        });
        return configured.withSupportCreatedContext(context);
      };
    }
    const result = await configured.coordinate(coordinateInput);
    if (!isRecord(result) || !["support-created", "failed"].includes(result.status)) {
      return compositionFailure(runId, "support_run_composition_coordinator_failed", true);
    }
    return result;
  } catch {
    return compositionFailure(runId, "support_run_composition_coordinator_failed", true);
  }
}

async function runOwnedCleanup({ cleanupInput, expectedPlan, dockerClient, dependencies }) {
  if (!isRecord(cleanupInput) || !isDeepStrictEqual(cleanupInput.plan, expectedPlan) ||
      !isDeepStrictEqual(Object.keys(cleanupInput).sort(), ["plan", "preserveSentinel", "reasonCode", "resources", "timeoutMs"].sort()) ||
      !isRecord(cleanupInput.resources) || !Number.isSafeInteger(cleanupInput.timeoutMs) ||
      cleanupInput.timeoutMs !== OPERATION_TIMEOUT_MS || typeof cleanupInput.reasonCode !== "string" ||
      !/^[a-z0-9_]{1,64}$/u.test(cleanupInput.reasonCode) ||
      typeof cleanupInput.preserveSentinel !== "boolean") {
    throw new Error("support_run_cleanup_failed");
  }

  let cleanupOperations;
  try {
    cleanupOperations = await dependencies.cleanupDockerAdapter({
      plan: expectedPlan,
      resources: cleanupInput.resources,
      dockerClient,
    });
    if (!isRecord(cleanupOperations)) throw new Error("invalid_cleanup_adapter");
  } catch {
    throw new Error("support_run_cleanup_failed");
  }
  try {
    return await dependencies.cleanupSupport({
      plan: expectedPlan,
      resources: cleanupInput.resources,
      operations: cleanupOperations,
      preserveSentinel: cleanupInput.preserveSentinel,
    });
  } catch {
    throw new Error("support_run_cleanup_failed");
  }
}

function createDockerClientOptions(dependencies, signal) {
  const options = { signal };
  if (dependencies.dockerEnvironment !== undefined) options.dockerEnvironment = dependencies.dockerEnvironment;
  if (dependencies.dockerExecFile !== undefined) options.execFile = dependencies.dockerExecFile;
  return options;
}

function resolveDependencies(input) {
  if (!isRecord(input) || Object.keys(input).some((key) => !DEPENDENCY_KEYS.includes(key))) return undefined;
  const configured = {
    createResourceAdapter: input.createResourceAdapter ?? createLabExecutorV2SupportResourceDockerAdapter,
    createCertificatesAdapter: input.createCertificatesAdapter ?? createLabExecutorV2SupportCertificates,
    cleanupDockerAdapter: input.cleanupDockerAdapter ?? createLabExecutorV2SupportCleanupDockerAdapter,
    cleanupSupport: input.cleanupSupport ?? cleanupLabExecutorV2Support,
    coordinate: input.coordinate ?? createLabExecutorV2SupportRunCoordinator,
    withSupportCreatedContext: input.withSupportCreatedContext,
    certificateOptions: input.certificateOptions ?? {},
    dockerEnvironment: input.dockerEnvironment,
    dockerExecFile: input.dockerExecFile,
  };
  return [
    "createResourceAdapter", "createCertificatesAdapter", "cleanupDockerAdapter", "cleanupSupport", "coordinate",
  ].every((key) => typeof configured[key] === "function") &&
    (configured.withSupportCreatedContext === undefined || typeof configured.withSupportCreatedContext === "function") &&
    isRecord(configured.certificateOptions)
    ? configured
    : undefined;
}

function createScopedContext({ coordinatorContext, runId, imageId, plan, dockerClient, resourceOperations, configured }) {
  if (!isRecord(coordinatorContext) || coordinatorContext.runId !== runId ||
      !isDeepStrictEqual(coordinatorContext.plan, plan) || coordinatorContext.imageId !== imageId ||
      !isRecord(coordinatorContext.networkAddresses) || coordinatorContext.networkAddresses.runId !== runId ||
      !isRecord(coordinatorContext.fixtureIdentity) || !isRecord(coordinatorContext.resources) ||
      !isRecord(coordinatorContext.supportRun) || coordinatorContext.supportRun.status !== "support-created" ||
      coordinatorContext.supportRun.receipt?.valid !== true || coordinatorContext.supportRun.receipt.runId !== runId) {
    throw new Error("support_run_continuation_context_invalid");
  }
  const supportResources = projectResources(coordinatorContext.resources);
  const context = {
    runId,
    plan: freezeValue(plan),
    imageId,
    imageIds: Object.freeze({ fixture: imageId, proxy: imageId, executor: imageId }),
    networkAddresses: freezeValue(coordinatorContext.networkAddresses),
    fixtureIdentity: freezeValue(coordinatorContext.fixtureIdentity),
    certificateDirectory: coordinatorContext.certificateDirectory,
    certificatePath: join(coordinatorContext.certificateDirectory, "ca.pem"),
    resources: supportResources,
      supportRun: projectSupportRun(coordinatorContext.supportRun),
    dockerClient,
    inspectResource: (input) => inspectScopedResource({ input, runId, plan, resourceOperations }),
    cleanupOwnedResources: (input) => cleanupScopedResources({ input, runId, plan, dockerClient, dependencies: configured }),
  };
  return Object.freeze(context);
}

async function inspectScopedResource({ input, runId, plan, resourceOperations }) {
  if (!isRecord(input) || !isDeepStrictEqual(Object.keys(input).sort(), ["id", "kind", "timeoutMs"]) ||
      !["container", "network"].includes(input.kind) || typeof input.id !== "string" ||
      !/^[0-9a-f]{64}$/u.test(input.id) || !Number.isSafeInteger(input.timeoutMs) ||
      input.timeoutMs < 1 || input.timeoutMs > OPERATION_TIMEOUT_MS) {
    throw new Error("support_run_scoped_inspection_invalid");
  }
  try {
    const inventory = await resourceOperations.listRunInventory({ runId, timeoutMs: input.timeoutMs });
    if (!isRecord(inventory) || !Array.isArray(inventory.containers) || !Array.isArray(inventory.networks)) {
      throw new Error("support_run_scoped_inspection_invalid");
    }
    const rows = input.kind === "container" ? inventory.containers : inventory.networks;
    const expectedRoles = input.kind === "container"
      ? plan.containers.map(({ role }) => role)
      : plan.networks.map(({ labels }) => labels["org.desarrolloseguro.lab.role"]);
    const match = rows.find((row) => row?.id === input.id);
    if (!isRecord(match) || !expectedRoles.includes(match.role) || typeof match.name !== "string") {
      throw new Error("support_run_scoped_inspection_invalid");
    }
    const expectedName = input.kind === "container"
      ? plan.containers.find(({ role }) => role === match.role)?.name
      : plan.networks.find(({ labels }) => labels["org.desarrolloseguro.lab.role"] === match.role)?.name;
    if (match.name !== expectedName) throw new Error("support_run_scoped_inspection_invalid");
    return await resourceOperations.inspectResource({ kind: input.kind, id: input.id, timeoutMs: input.timeoutMs });
  } catch {
    throw new Error("support_run_scoped_inspection_failed");
  }
}

async function cleanupScopedResources({ input, runId, plan, dockerClient, dependencies }) {
  const allowedKeys = ["browserNetworkId", "executorId", "fixtureId", "fixtureNetworkId", "preserveSentinel", "proxyId", "reasonCode", "resources", "runId", "timeoutMs", "plan"];
  if (!isRecord(input) || Object.keys(input).some((key) => !allowedKeys.includes(key)) ||
      !["runId", "plan", "resources", "reasonCode", "timeoutMs", "preserveSentinel"].every((key) => Object.hasOwn(input, key)) ||
      input.runId !== runId || !isDeepStrictEqual(input.plan, plan) || !Number.isSafeInteger(input.timeoutMs) ||
      input.timeoutMs !== OPERATION_TIMEOUT_MS || typeof input.reasonCode !== "string" ||
      !/^[a-z0-9_]{1,64}$/u.test(input.reasonCode) || typeof input.preserveSentinel !== "boolean" ||
      !isRecord(input.resources) || !Array.isArray(input.resources.containers) || !Array.isArray(input.resources.networks)) {
    throw new Error("support_run_scoped_cleanup_invalid");
  }
  for (const [key, role] of [["executorId", "public-audit-executor-v2"], ["fixtureId", "fixture"], ["proxyId", "proxy"],
    ["fixtureNetworkId", "fixture-network"], ["browserNetworkId", "browser-network"]]) {
    const value = input[key];
    if (value === undefined) continue;
    const rows = role.endsWith("network") ? input.resources.networks : input.resources.containers;
    if (typeof value !== "string" || !/^[0-9a-f]{64}$/u.test(value) || !rows.some((row) => row?.id === value && row.role === role && row.runId === runId)) {
      throw new Error("support_run_scoped_cleanup_invalid");
    }
  }
  const cleanupInput = {
    plan: input.plan,
    resources: input.resources,
    reasonCode: input.reasonCode,
    timeoutMs: input.timeoutMs,
    preserveSentinel: input.preserveSentinel,
  };
  try {
    return await runOwnedCleanup({ cleanupInput, expectedPlan: plan, dockerClient, dependencies });
  } catch {
    throw new Error("support_run_scoped_cleanup_failed");
  }
}

function projectResources(resources) {
  return Object.freeze({
    containers: Object.freeze(resources.containers.map((item) => Object.freeze({ ...item }))),
    networks: Object.freeze(resources.networks.map((item) => Object.freeze({ ...item, containerIds: Object.freeze([...(item.containerIds ?? [])]) }))),
    sentinel: resources.sentinel ? Object.freeze({ ...resources.sentinel, containerIds: Object.freeze([...(resources.sentinel.containerIds ?? [])]) }) : undefined,
  });
}

function freezeValue(value) {
  if (!value || (typeof value !== "object" && typeof value !== "function")) return value;
  for (const child of Object.values(value)) freezeValue(child);
  return Object.isFrozen(value) ? value : Object.freeze(value);
}

function projectSupportRun(value) {
  if (!isRecord(value) || !isDeepStrictEqual(Object.keys(value).sort(), ["handle", "receipt", "resources", "status"].sort()) ||
      value.status !== "support-created" || !isRecord(value.handle) ||
      !isDeepStrictEqual(Object.keys(value.handle).sort(), ["close", "receipt", "resources", "runId"].sort()) ||
      typeof value.handle.close !== "function" || value.handle.runId !== value.receipt?.runId) {
    throw new Error("support_run_continuation_context_invalid");
  }
  return freezeValue({
    status: value.status,
    receipt: value.receipt,
    resources: value.resources,
    handle: value.handle,
  });
}

function assertResourceBundle(value, dockerClient) {
  if (!isRecord(value) || !isRecord(value.cleanupContext) ||
      !isDeepStrictEqual(Object.keys(value.cleanupContext).sort(), ["dockerClient"]) ||
      value.cleanupContext.dockerClient !== dockerClient) {
    throw new Error("support_run_composition_resource_adapter_invalid");
  }
  assertPortSet(value.operations, RESOURCE_PORTS, "support_run_composition_resource_adapter_invalid");
}

function assertCertificatePorts(value) {
  assertPortSet(value, CERTIFICATE_PORTS, "support_run_composition_certificates_adapter_invalid");
}

function assertPortSet(value, names, errorCode) {
  if (!isRecord(value) || !isDeepStrictEqual(Object.keys(value).sort(), [...names].sort()) ||
      names.some((name) => typeof value[name] !== "function")) {
    throw new Error(errorCode);
  }
}

function pickPorts(source, names) {
  return Object.fromEntries(names.map((name) => [name, source[name]]));
}

function validateInput(input) {
  if (!isRecord(input) || Object.keys(input).some((key) => !["imageId", "runId", "signal"].includes(key))) return { valid: false };
  const { imageId, runId, signal } = input;
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId)) return { valid: false };
  if (typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId) || (signal !== undefined && !isAbortSignal(signal))) {
    return { valid: false, runId };
  }
  return { valid: true, runId, imageId, signal };
}

function isAbortSignal(value) {
  return isRecord(value) && typeof value.aborted === "boolean" &&
    typeof value.addEventListener === "function" && typeof value.removeEventListener === "function";
}

function compositionFailure(runId, failureCode, uncertain = false) {
  return Object.freeze({
    status: "failed",
    ...(typeof runId === "string" ? { runId } : {}),
    failureCode,
    ...(uncertain ? { cleanupComplete: false, sentinelPreserved: true } : {}),
  });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
