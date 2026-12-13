import { isDeepStrictEqual } from "node:util";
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
  "certificateOptions", "cleanupDockerAdapter", "cleanupSupport", "coordinate",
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
    const result = await configured.coordinate({ runId, imageId, operations, signal });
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
    certificateOptions: input.certificateOptions ?? {},
    dockerEnvironment: input.dockerEnvironment,
    dockerExecFile: input.dockerExecFile,
  };
  return [
    "createResourceAdapter", "createCertificatesAdapter", "cleanupDockerAdapter", "cleanupSupport", "coordinate",
  ].every((key) => typeof configured[key] === "function") && isRecord(configured.certificateOptions)
    ? configured
    : undefined;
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
