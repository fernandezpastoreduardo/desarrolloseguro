import { isDeepStrictEqual } from "node:util";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import { verifyLabExecutorV2SupportPreStartInspection } from "./lab-executor-v2-container-inspection.mjs";
import { verifyLabExecutorV2SupportContainerResourceInspection } from "./lab-executor-v2-container-inspection.mjs";
import { verifyLabExecutorV2SupportNetworkResourceInspection } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2NetworkArguments } from "./lab-executor-v2-network-arguments.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2SupportCreateArguments } from "./lab-executor-v2-support-container-plan.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const OPERATION_TIMEOUT_MS = 15_000;
const SENTINEL_LABEL = "org.desarrolloseguro.lab.sentinel";
const SENTINEL_VALUE = "preserve-until-verified";
const FAILURE_CODES = new Set([
  "support_run_aborted",
  "support_run_canonical_name_occupied",
  "support_run_certificate_failed",
  "support_run_cleanup_failed",
  "support_run_container_create_failed",
  "support_run_image_invalid",
  "support_run_inventory_failed",
  "support_run_inventory_not_empty",
  "support_run_network_create_failed",
  "support_run_network_inventory_invalid",
  "support_run_preflight_failed",
  "support_run_resource_identity_invalid",
  "support_run_sentinel_create_failed",
  "support_run_sentinel_invalid",
  "support_run_continuation_failed",
  "support_run_support_created_invalid",
]);

/** Creates the run-scoped support resources but leaves all containers stopped. */
export async function createLabExecutorV2SupportRunCoordinator({
  runId,
  imageId,
  operations,
  signal,
  withSupportCreatedContext,
} = {}) {
  validateInput({ runId, imageId, operations, signal, withSupportCreatedContext });
  const plan = createLabExecutorV2NetworkPlan({ runId });
  const state = {
    runId,
    certificateDirectory: undefined,
    fixtureIdentity: undefined,
    networkAddresses: undefined,
    resources: { containers: [], networks: [], sentinel: undefined },
    receipt: undefined,
    cleanupPromise: undefined,
    closePromise: undefined,
    closed: false,
    retryCleanup: undefined,
    retryCleanupPromise: undefined,
    mutationStarted: false,
    failureCode: undefined,
  };

  try {
    const preflight = await runOperation(operations.preflight, { timeoutMs: OPERATION_TIMEOUT_MS }, "support_run_preflight_failed");
    if (!isRecord(preflight) || !hasExactKeys(preflight, ["valid"]) || preflight.valid !== true) fail("support_run_preflight_failed");
    throwIfAborted(signal);
    const inventory = await runOperation(operations.listRunInventory, { runId, timeoutMs: OPERATION_TIMEOUT_MS }, "support_run_inventory_failed");
    if (!isEmptyRunInventory(inventory, plan)) fail("support_run_inventory_not_empty");

    const canonicalNames = await inspectAllCanonicalNames(operations, plan);
    if (canonicalNames.some(({ absent }) => absent !== true)) fail("support_run_canonical_name_occupied");
    throwIfAborted(signal);

    const image = await runOperation(operations.inspectImage, { imageId, timeoutMs: OPERATION_TIMEOUT_MS }, "support_run_image_invalid");
    if (!isVerifiedImage(image, imageId)) fail("support_run_image_invalid");
    const dockerNetworkInventory = await runOperation(operations.listNetworkIpam, { timeoutMs: OPERATION_TIMEOUT_MS }, "support_run_network_inventory_invalid");
    state.networkAddresses = createLabExecutorV2NetworkAddressPlan({ runId, dockerNetworkInventory });

    const certificates = await runOperation(operations.prepareCertificates, { runId, timeoutMs: OPERATION_TIMEOUT_MS, signal }, "support_run_certificate_failed");
    if (!validCertificates(certificates, runId)) {
      await discardPreparedCertificatesIfSafe(operations, runId, certificates);
      fail("support_run_certificate_failed");
    }
    state.certificateDirectory = certificates.certificateDirectory;
    state.fixtureIdentity = certificates.fixtureIdentity;
    throwIfAborted(signal);

    const sentinelName = `public-audit-v2-cleanup-sentinel-${runId}`;
    state.mutationStarted = true;
    let sentinelCreated = false;
    try {
      const sentinelId = await operations.createSentinel({
        name: sentinelName,
        labelName: SENTINEL_LABEL,
        labelValue: SENTINEL_VALUE,
        timeoutMs: OPERATION_TIMEOUT_MS,
        signal,
      });
      sentinelCreated = true;
      state.resources.sentinel = await inspectSentinelById(operations, sentinelId, sentinelName, signal);
    } catch {
      const failureCode = sentinelCreated ? "support_run_sentinel_invalid" : "support_run_sentinel_create_failed";
      await reconcileAfterFailure(state, operations, plan, runId, imageId, failureCode);
      return failureResult(failureCode, state);
    }

    const networkArguments = createLabExecutorV2NetworkArguments({ networkPlan: plan, networkAddresses: state.networkAddresses });
    try {
      for (const network of networkArguments.networks) {
        throwIfAborted(signal);
        let descriptor;
        let createReturned = false;
        try {
          const id = await operations.createNetwork({
            name: network.name,
            args: network.args,
            timeoutMs: OPERATION_TIMEOUT_MS,
            signal,
          });
          createReturned = true;
          descriptor = await inspectNetworkById(operations, id, plan, network.name, state.networkAddresses, signal);
        } catch {
          descriptor = await recoverNetworkByName(operations, plan, network.name, state.networkAddresses, signal);
          if (!descriptor) {
            state.failureCode = createReturned ? "support_run_resource_identity_invalid" : "support_run_network_create_failed";
            fail(state.failureCode);
          }
        }
        addNetwork(state.resources, descriptor, runId);
      }

      const supportArguments = createLabExecutorV2SupportCreateArguments({
        networkPlan: plan,
        networkAddresses: state.networkAddresses,
        imageId,
        certificateDirectory: state.certificateDirectory,
        fixtureIdentity: state.fixtureIdentity,
      });
      for (const role of ["fixture", "proxy"]) {
        throwIfAborted(signal);
        let descriptor;
        let createReturned = false;
        try {
          const creation = supportArguments[role];
          const id = await operations.createContainer({
            role,
            name: creation.name,
            args: creation.args,
            timeoutMs: OPERATION_TIMEOUT_MS,
            signal,
          });
          createReturned = true;
          descriptor = await inspectContainerById(operations, id, plan, role, imageId, state, signal);
        } catch {
          descriptor = await recoverContainerByName(operations, plan, role, imageId, state, signal);
          if (!descriptor) {
            state.failureCode = createReturned ? "support_run_resource_identity_invalid" : "support_run_container_create_failed";
            fail(state.failureCode);
          }
        }
        addContainer(state.resources, descriptor, runId);
      }

      state.receipt = await buildSupportCreatedReceipt(operations, plan, imageId, state, signal);
      throwIfAborted(signal);
      const supportRun = createSuccessHandle(state, operations, plan, runId);
      if (withSupportCreatedContext) {
        try {
          await withSupportCreatedContext(Object.freeze({
            runId,
            plan,
            imageId,
            networkAddresses: state.networkAddresses,
            fixtureIdentity: state.fixtureIdentity,
            certificateDirectory: state.certificateDirectory,
            resources: projectResources(state.resources),
            supportRun,
          }));
          throwIfAborted(signal);
        } catch {
          const failureCode = signal?.aborted ? "support_run_aborted" : "support_run_continuation_failed";
          state.failureCode = failureCode;
          await reconcileAfterFailure(state, operations, plan, runId, imageId, failureCode);
          return failureResult(failureCode, state);
        }
      }
      return supportRun;
    } catch {
      const failureCode = state.failureCode ?? "support_run_resource_identity_invalid";
      await reconcileAfterFailure(state, operations, plan, runId, imageId, failureCode);
      return failureResult(state.failureCode ?? "support_run_resource_identity_invalid", state);
    }
  } catch (error) {
    const failureCode = safeFailureCode(error, "support_run_preflight_failed");
    if (state.certificateDirectory && !state.resources.sentinel) {
      await removeCertificatesIfSafe(operations, runId, {
        certificateDirectory: state.certificateDirectory,
        fixtureIdentity: state.fixtureIdentity,
      });
    }
    return failureResult(failureCode, state);
  }
}

function createSuccessHandle(state, operations, plan, runId) {
  const handle = Object.freeze({
    runId,
    receipt: state.receipt,
    resources: projectResources(state.resources),
    close: async () => {
      if (state.closed) return successfulCloseResult(state.resources);
      if (!state.closePromise) {
        const closePromise = closeResources(state, operations, plan, runId, "support_run_session_complete");
        state.closePromise = closePromise.then((result) => {
          if (result.cleanupComplete) state.closed = true;
          else state.closePromise = undefined;
          return result;
        });
      }
      return state.closePromise;
    },
  });
  return { status: "support-created", receipt: state.receipt, resources: projectResources(state.resources), handle };
}

async function closeResources(state, operations, plan, runId, reasonCode) {
  let cleanup;
  try {
    cleanup = await operations.cleanup({
      plan,
      resources: state.resources,
      timeoutMs: OPERATION_TIMEOUT_MS,
      reasonCode,
      preserveSentinel: state.uncertainResourcePresent === true,
    });
  } catch {
    cleanup = undefined;
  }
  const normalizedCleanup = normalizeCleanup(cleanup);
  if (state.uncertainResourcePresent) {
    return { ...normalizedCleanup, cleanupComplete: false, sentinelPreserved: true, inventoryEmpty: false, failureCode: "support_run_cleanup_failed" };
  }
  if (normalizedCleanup.cleanupComplete) {
    try {
      await operations.removeCertificates({ runId, certificateDirectory: state.certificateDirectory, timeoutMs: OPERATION_TIMEOUT_MS });
    } catch {
      return { ...normalizedCleanup, cleanupComplete: false, sentinelPreserved: false, failureCode: "support_run_cleanup_failed" };
    }
  }
  return normalizedCleanup;
}

async function reconcileAfterFailure(state, operations, plan, runId, imageId, failureCode) {
  try {
    return await reconcileFailureState(state, operations, plan, runId, imageId, failureCode);
  } catch {
    state.cleanup = { cleanupComplete: false, sentinelPreserved: true, inventoryEmpty: false, failureCode: "support_run_cleanup_failed" };
    return state.cleanup;
  }
}

async function reconcileFailureState(state, operations, plan, runId, imageId, failureCode) {
  state.failureCode = failureCode;
  state.uncertainResourcePresent = false;
  state.retryCleanup = () => reconcileAfterFailure(state, operations, plan, runId, imageId, failureCode);
  try {
    const sentinelName = `public-audit-v2-cleanup-sentinel-${runId}`;
    const sentinelRaw = await operations.inspectCanonicalResource({ kind: "network", name: sentinelName, timeoutMs: OPERATION_TIMEOUT_MS });
    const sentinel = normalizeSentinelRaw(sentinelRaw, sentinelName);
    if (sentinel) state.resources.sentinel = sentinel;
  } catch {
    // Unknown sentinel identity means no cleanup mutation is safe.
  }
  let inventory;
  try {
    inventory = await operations.listRunInventory({ runId, timeoutMs: OPERATION_TIMEOUT_MS });
  } catch {
    state.uncertainResourcePresent = true;
    inventory = { containers: [], networks: [] };
  }
  const inventoryValid = validateRunInventoryShape(inventory, plan);
  if (!inventoryValid.valid) {
    state.uncertainResourcePresent = true;
    inventory = { containers: [], networks: [] };
  }

  let present = [];
  try { present = await inspectAllCanonicalNames(operations, plan); }
  catch { state.uncertainResourcePresent = true; }
  if (!state.resources.sentinel) {
    const noCanonicalResources = present.length === 5 && present.every(({ absent }) => absent === true);
    const runEmpty = inventoryValid.valid && inventory.containers.length === 0 && inventory.networks.length === 0;
    if (!state.uncertainResourcePresent && noCanonicalResources && runEmpty && state.certificateDirectory) {
      try {
        await operations.removeCertificates({ runId, certificateDirectory: state.certificateDirectory, timeoutMs: OPERATION_TIMEOUT_MS });
        state.cleanup = { cleanupComplete: true, sentinelPreserved: false, inventoryEmpty: true };
        return state.cleanup;
      } catch { /* Retain certificates when the filesystem cleanup is uncertain. */ }
    }
    state.cleanup = { cleanupComplete: false, sentinelPreserved: true, inventoryEmpty: false, failureCode: "support_run_sentinel_invalid" };
    return state.cleanup;
  }
  for (const item of present) {
    if (item.role === "sentinel") continue;
    if (item.absent) continue;
    if (!DOCKER_ID_PATTERN.test(item.id) || !inventoryContains(inventory, item)) {
      state.uncertainResourcePresent = true;
      continue;
    }
    let descriptor;
    try { descriptor = await recoverResource(operations, plan, item, imageId, state); }
    catch { descriptor = undefined; }
    if (!descriptor) {
      state.uncertainResourcePresent = true;
      continue;
    }
    if (item.kind === "network") addNetwork(state.resources, descriptor, runId);
    else addContainer(state.resources, descriptor, runId);
  }
  const registeredIds = new Set([
    ...state.resources.containers.map(({ id }) => id),
    ...state.resources.networks.map(({ id }) => id),
  ]);
  if ([...inventory.containers, ...inventory.networks].some(({ id }) => !registeredIds.has(id))) state.uncertainResourcePresent = true;

  const cleanup = await closeResources(state, operations, plan, runId, failureCode);
  state.cleanup = cleanup;
  return state.cleanup;
}

async function recoverResource(operations, plan, item, imageId, state) {
  const raw = await operations.inspectResource({ kind: item.kind, id: item.id, timeoutMs: OPERATION_TIMEOUT_MS });
  if (item.kind === "network") {
    return verifyLabExecutorV2SupportNetworkResourceInspection({
      plan,
      networkAddresses: state.networkAddresses,
      role: item.role,
      rawInspection: raw,
    });
  }
  return verifyLabExecutorV2SupportContainerResourceInspection({
    plan,
    imageId,
    fixtureIdentity: state.fixtureIdentity,
    certificateDirectory: state.certificateDirectory,
    networkAddresses: state.networkAddresses,
    role: item.role,
    rawInspection: Array.isArray(raw) ? raw : [raw],
  });
}

async function inspectAllCanonicalNames(operations, plan) {
  const expected = [
    { kind: "network", role: "sentinel", name: `public-audit-v2-cleanup-sentinel-${plan.runId}` },
    { kind: "network", role: "fixture-network", name: plan.names.fixtureNetwork },
    { kind: "network", role: "browser-network", name: plan.names.browserNetwork },
    { kind: "container", role: "fixture", name: plan.names.fixture },
    { kind: "container", role: "proxy", name: plan.names.proxy },
  ];
  const observed = [];
  for (const entry of expected) {
    let value;
    try {
      value = await operations.inspectCanonicalResource({ ...entry, timeoutMs: OPERATION_TIMEOUT_MS });
    } catch { fail("support_run_resource_identity_invalid"); }
    if (isAbsent(value)) {
      observed.push({ ...entry, absent: true });
      continue;
    }
    const id = rawId(value);
    const roleLabel = rawRole(value, entry.kind);
    const runLabel = rawRunId(value, entry.kind);
    observed.push({ ...entry, id, roleLabel, runLabel, absent: false });
  }
  return observed;
}

async function inspectSentinelById(operations, id, name, signal) {
  if (typeof id !== "string" || !DOCKER_ID_PATTERN.test(id)) fail("support_run_sentinel_invalid");
  throwIfAborted(signal);
  const raw = await operations.inspectResource({ kind: "network", id, timeoutMs: OPERATION_TIMEOUT_MS });
  const projection = normalizeSentinelRaw(raw, name);
  if (!projection) fail("support_run_sentinel_invalid");
  return projection;
}

function normalizeSentinelRaw(raw, name) {
  if (!isRecord(raw) || !DOCKER_ID_PATTERN.test(raw.Id) || raw.Name !== name || raw.Driver !== "bridge" ||
      raw.Scope !== "local" || raw.Internal !== true || !isRecord(raw.Containers) || Object.keys(raw.Containers).length !== 0 ||
      !isRecord(raw.Labels) || !hasExactKeys(raw.Labels, [SENTINEL_LABEL]) || raw.Labels[SENTINEL_LABEL] !== SENTINEL_VALUE) return undefined;
  return {
    id: raw.Id,
    name,
    type: "network",
    driver: "bridge",
    scope: "local",
    internal: true,
    containerIds: [],
    labelValue: SENTINEL_VALUE,
    hasRunLabel: false,
    hasRoleLabel: false,
  };
}

async function recoverNetworkByName(operations, plan, name, networkAddresses, signal) {
  throwIfAborted(signal);
  const role = name === plan.names.fixtureNetwork ? "fixture-network" : "browser-network";
  const raw = await operations.inspectCanonicalResource({ kind: "network", role, name, timeoutMs: OPERATION_TIMEOUT_MS });
  if (isAbsent(raw)) return undefined;
  return verifyLabExecutorV2SupportNetworkResourceInspection({ plan, networkAddresses, role, rawInspection: raw });
}

async function recoverContainerByName(operations, plan, role, imageId, state, signal) {
  throwIfAborted(signal);
  const name = plan.names[role];
  const raw = await operations.inspectCanonicalResource({ kind: "container", role, name, timeoutMs: OPERATION_TIMEOUT_MS });
  if (isAbsent(raw)) return undefined;
  return verifyLabExecutorV2SupportContainerResourceInspection({
    plan,
    imageId,
    fixtureIdentity: state.fixtureIdentity,
    certificateDirectory: state.certificateDirectory,
    networkAddresses: state.networkAddresses,
    role,
    rawInspection: Array.isArray(raw) ? raw : [raw],
  });
}

async function inspectNetworkById(operations, id, plan, name, networkAddresses, signal) {
  if (typeof id !== "string" || !DOCKER_ID_PATTERN.test(id)) fail("support_run_resource_identity_invalid");
  throwIfAborted(signal);
  const raw = await operations.inspectResource({ kind: "network", id, timeoutMs: OPERATION_TIMEOUT_MS });
  const role = name === plan.names.fixtureNetwork ? "fixture-network" : "browser-network";
  return verifyLabExecutorV2SupportNetworkResourceInspection({ plan, networkAddresses, role, rawInspection: raw });
}

async function inspectContainerById(operations, id, plan, role, imageId, state, signal) {
  if (typeof id !== "string" || !DOCKER_ID_PATTERN.test(id)) fail("support_run_resource_identity_invalid");
  throwIfAborted(signal);
  const raw = await operations.inspectResource({ kind: "container", id, timeoutMs: OPERATION_TIMEOUT_MS });
  return verifyLabExecutorV2SupportContainerResourceInspection({
    plan,
    imageId,
    fixtureIdentity: state.fixtureIdentity,
    certificateDirectory: state.certificateDirectory,
    networkAddresses: state.networkAddresses,
    role,
    rawInspection: Array.isArray(raw) ? raw : [raw],
  });
}

async function buildSupportCreatedReceipt(operations, plan, imageId, state, signal) {
  const rawNetworks = [];
  for (const role of ["fixture-network", "browser-network"]) {
    throwIfAborted(signal);
    const descriptor = state.resources.networks.find((network) => network.role === role);
    if (!descriptor) fail("support_run_support_created_invalid");
    rawNetworks.push(await operations.inspectResource({ kind: "network", id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS }));
  }
  const rawInspections = {};
  for (const role of ["fixture", "proxy"]) {
    throwIfAborted(signal);
    const descriptor = state.resources.containers.find((container) => container.role === role);
    if (!descriptor) fail("support_run_support_created_invalid");
    const raw = await operations.inspectResource({ kind: "container", id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS });
    rawInspections[role] = Array.isArray(raw) ? raw : [raw];
  }
  try {
    return verifyLabExecutorV2SupportPreStartInspection({
      plan,
      imageIds: { fixture: imageId, proxy: imageId },
      fixtureIdentity: state.fixtureIdentity,
      certificateDirectory: state.certificateDirectory,
      networkAddresses: state.networkAddresses,
      rawNetworks,
      rawInspections,
    });
  } catch { fail("support_run_support_created_invalid"); }
}

function addNetwork(resources, projection, runId) {
  if (!projection?.valid || projection.resourceType !== "network" ||
      resources.networks.some((item) => item.role !== projection.role && item.id === projection.id)) fail("support_run_resource_identity_invalid");
  const descriptor = {
    id: projection.id, name: projection.name, runId, role: projection.role,
    driver: projection.driver, scope: projection.scope, internal: projection.internal,
    containerIds: [...projection.containerIds],
  };
  const existing = resources.networks.find((item) => item.role === projection.role);
  if (existing) {
    if (!isDeepStrictEqual(existing, descriptor)) fail("support_run_resource_identity_invalid");
    return;
  }
  resources.networks.push(descriptor);
}

function addContainer(resources, projection, runId) {
  if (!projection?.valid || projection.resourceType !== "container" ||
      resources.containers.some((item) => item.role !== projection.role && item.id === projection.id)) fail("support_run_resource_identity_invalid");
  const descriptor = { id: projection.id, name: projection.name, runId, role: projection.role, state: projection.state };
  const existing = resources.containers.find((item) => item.role === projection.role);
  if (existing) {
    if (!isDeepStrictEqual(existing, descriptor)) fail("support_run_resource_identity_invalid");
    return;
  }
  resources.containers.push(descriptor);
}

function inventoryContains(inventory, item) {
  const list = item.kind === "network" ? inventory.networks : inventory.containers;
  return list.some(({ id, name, role }) => id === item.id && name === item.name && role === item.role);
}

function isEmptyRunInventory(inventory, plan) {
  return validateRunInventoryShape(inventory, plan).valid && inventory.containers.length === 0 && inventory.networks.length === 0;
}

function validateRunInventoryShape(value, plan) {
  if (!isRecord(value) || !hasExactKeys(value, ["containers", "networks"]) || !Array.isArray(value.containers) || !Array.isArray(value.networks) ||
      value.containers.length > 4 || value.networks.length > 4) return { valid: false };
  const validate = (items, roles) => {
    const ids = new Set();
    const names = new Set();
    for (const item of items) {
      if (!isRecord(item) || !hasExactKeys(item, ["id", "name", "role"]) || !DOCKER_ID_PATTERN.test(item.id) ||
          typeof item.name !== "string" || !roles.includes(item.role) || ids.has(item.id) || names.has(item.name)) return false;
      ids.add(item.id);
      names.add(item.name);
    }
    return true;
  };
  const valid = validate(value.containers, ["fixture", "proxy"]) && validate(value.networks, ["fixture-network", "browser-network"]);
  if (!valid) return { valid: false };
  if (plan) {
    const expected = new Map([
      ["fixture", plan.names.fixture], ["proxy", plan.names.proxy],
      ["fixture-network", plan.names.fixtureNetwork], ["browser-network", plan.names.browserNetwork],
    ]);
    if ([...value.containers, ...value.networks].some(({ name, role }) => expected.get(role) !== name)) return { valid: false };
  }
  return { valid: true };
}

function isVerifiedImage(value, imageId) {
  return isRecord(value) && hasExactKeys(value, ["present", "id"]) && value.present === true && value.id === imageId;
}

function validCertificates(value, runId) {
  return isRecord(value) && hasExactKeys(value, ["certificateDirectory", "fixtureIdentity"]) &&
    typeof value.certificateDirectory === "string" && isRunScopedCertificateDirectory(value.certificateDirectory, runId) &&
    !/[\0\r\n,:\\]/u.test(value.certificateDirectory) && value.certificateDirectory !== "/" &&
    isRecord(value.fixtureIdentity) && hasExactKeys(value.fixtureIdentity, ["uid", "gid"]) &&
    Number.isSafeInteger(value.fixtureIdentity.uid) && value.fixtureIdentity.uid > 0 && value.fixtureIdentity.uid <= 65534 &&
    Number.isSafeInteger(value.fixtureIdentity.gid) && value.fixtureIdentity.gid > 0 && value.fixtureIdentity.gid <= 65534;
}

function isRunScopedCertificateDirectory(candidate, runId) {
  return typeof candidate === "string" && isAbsolute(candidate) && resolve(candidate) === candidate && basename(candidate) === "certificates" &&
    basename(dirname(candidate)) === `public-audit-v2-${runId}` && !/[\0\r\n,:\\]/u.test(candidate);
}

async function removeCertificatesIfSafe(operations, runId, value) {
  if (!validCertificates(value, runId)) return;
  try { await operations.removeCertificates({ runId, certificateDirectory: value.certificateDirectory, timeoutMs: OPERATION_TIMEOUT_MS }); }
  catch { /* The filesystem port owns safe cleanup diagnostics. */ }
}

async function discardPreparedCertificatesIfSafe(operations, runId, value) {
  const candidate = value?.certificateDirectory;
  if (typeof candidate !== "string" || !isAbsolute(candidate) || resolve(candidate) !== candidate || /[\0\r\n,:\\]/u.test(candidate)) return;
  try { await operations.discardPreparedCertificates({ runId, candidateDirectory: candidate, timeoutMs: OPERATION_TIMEOUT_MS }); }
  catch { /* The filesystem port owns safe cleanup diagnostics. */ }
}

function projectResources(resources) {
  return Object.freeze({
    containers: Object.freeze(resources.containers.map((item) => Object.freeze({ ...item }))),
    networks: Object.freeze(resources.networks.map((item) => Object.freeze({ ...item, containerIds: Object.freeze([...item.containerIds]) }))),
    sentinel: resources.sentinel ? Object.freeze({ ...resources.sentinel, containerIds: Object.freeze([...resources.sentinel.containerIds]) }) : undefined,
  });
}

function failureResult(code, state) {
  const failureCode = FAILURE_CODES.has(code) ? code : "support_run_resource_identity_invalid";
  return Object.freeze({
    status: "failed",
    runId: state.runId,
    failureCode,
    cleanupComplete: state.cleanup?.cleanupComplete === true,
    sentinelPreserved: state.cleanup?.sentinelPreserved ?? Boolean(state.mutationStarted),
    resources: projectResources(state.resources),
    ...(state.retryCleanup ? { handle: createFailureHandle(state) } : {}),
  });
}

function createFailureHandle(state) {
  return Object.freeze({
    close: async () => {
      if (state.cleanup?.cleanupComplete) return state.cleanup;
      if (!state.retryCleanup) return state.cleanup ?? { cleanupComplete: false, sentinelPreserved: true, failureCode: "support_run_cleanup_failed" };
      if (!state.retryCleanupPromise) {
        state.retryCleanupPromise = state.retryCleanup().finally(() => { state.retryCleanupPromise = undefined; });
      }
      return state.retryCleanupPromise;
    },
  });
}

function successfulCloseResult(resources) {
  return { cleanupComplete: true, sentinelPreserved: false, inventoryEmpty: true, resources: projectResources(resources) };
}

function normalizeCleanup(value) {
  if (!isRecord(value) || value.cleanupComplete !== true && value.cleanupComplete !== false ||
      typeof value.sentinelPreserved !== "boolean" || typeof value.inventoryEmpty !== "boolean" ||
      value.cleanupComplete === true && (value.sentinelPreserved !== false || value.inventoryEmpty !== true)) {
    return { cleanupComplete: false, sentinelPreserved: true, inventoryEmpty: false, failureCode: "support_run_cleanup_failed" };
  }
  return {
    cleanupComplete: value.cleanupComplete,
    sentinelPreserved: value.sentinelPreserved,
    inventoryEmpty: value.inventoryEmpty,
    ...(value.cleanupComplete ? {} : { failureCode: "support_run_cleanup_failed" }),
  };
}

function isAbsent(value) {
  return isRecord(value) && hasExactKeys(value, ["absent"]) && value.absent === true;
}

function rawId(value) {
  const id = value?.Id;
  return typeof id === "string" && DOCKER_ID_PATTERN.test(id) ? id : undefined;
}

function rawRole(value, kind) {
  return kind === "container" ? value?.Config?.Labels?.["org.desarrolloseguro.lab.role"] : value?.Labels?.["org.desarrolloseguro.lab.role"];
}

function rawRunId(value, kind) {
  return kind === "container" ? value?.Config?.Labels?.["org.desarrolloseguro.lab.run"] : value?.Labels?.["org.desarrolloseguro.lab.run"];
}

async function runOperation(operation, input, failureCode) {
  try { return await operation(input); }
  catch { fail(failureCode); }
}

function validateInput(input) {
  const { runId, imageId, operations, signal } = input;
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId) || typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId) ||
      !isRecord(operations) || ![
        "preflight", "listRunInventory", "inspectCanonicalResource", "inspectResource", "inspectImage", "listNetworkIpam",
        "prepareCertificates", "removeCertificates", "discardPreparedCertificates", "createSentinel", "createNetwork", "createContainer", "cleanup",
      ].every((name) => typeof operations[name] === "function") || (signal !== undefined && !isAbortSignal(signal)) ||
      (input.withSupportCreatedContext !== undefined && typeof input.withSupportCreatedContext !== "function")) {
    fail("support_run_resource_identity_invalid");
  }
}

function isAbortSignal(value) {
  return typeof globalThis.AbortSignal !== "undefined" && value instanceof globalThis.AbortSignal;
}

function throwIfAborted(signal) {
  if (signal?.aborted) fail("support_run_aborted");
}

function safeFailureCode(error, fallback) {
  return FAILURE_CODES.has(error?.message) ? error.message : fallback;
}

function hasExactKeys(value, keys) {
  return isRecord(value) && isDeepStrictEqual(Object.keys(value).sort(), [...keys].sort());
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail(code) {
  throw new Error(code);
}
