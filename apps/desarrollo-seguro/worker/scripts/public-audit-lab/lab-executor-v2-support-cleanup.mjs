import { isDeepStrictEqual } from "node:util";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const OPERATION_TIMEOUT_MS = 15_000;
const CONTAINER_STOP_SECONDS = 3;
const CONTAINER_ORDER = Object.freeze(["public-audit-executor-v2", "proxy", "fixture"]);
const NETWORK_ORDER = Object.freeze(["browser-network", "fixture-network"]);
const CONTAINER_STATES = new Set(["created", "running", "paused", "restarting", "exited", "dead"]);

/** Cleans only manifest-owned executor/fixture/proxy resources and preserves the sentinel on uncertainty. */
export async function cleanupLabExecutorV2Support({ plan, resources, operations, preserveSentinel = false } = {}) {
  const failures = [];
  const removedContainers = [];
  const removedNetworks = [];
  let sentinelPreserved = true;
  let inventoryEmpty = false;

  if (!validPlan(plan) || !isRecord(resources) || !hasExactKeys(resources, ["containers", "networks", "sentinel"]) ||
      !isRecord(operations) || typeof preserveSentinel !== "boolean") {
    return failureResult(["manifest_invalid"], removedContainers, removedNetworks, sentinelPreserved, inventoryEmpty);
  }
  const manifest = validateManifest(plan, resources, failures);
  if (!hasOperations(operations)) {
    return failureResult([...failures, "operations_invalid"], removedContainers, removedNetworks, sentinelPreserved, inventoryEmpty);
  }

  let inventory;
  try {
    inventory = normalizeInventory(await operations.listRunInventory({ runId: plan.runId, timeoutMs: OPERATION_TIMEOUT_MS }), plan);
  } catch {
    addFailure(failures, "inventory_list_failed");
  }
  if (inventory) reconcileInventory(inventory, manifest, failures);

  try {
    const canonicalNames = await operations.inspectCanonicalNames({ runId: plan.runId, timeoutMs: OPERATION_TIMEOUT_MS });
    if (!verifyCanonicalNamesOwned(canonicalNames, plan, manifest)) addFailure(failures, "canonical_name_present");
  } catch {
    addFailure(failures, "canonical_name_inspection_failed");
  }

  const containerOutcomes = new Map();
  const networkOutcomes = new Map();
  const ownershipValidated = failures.length === 0;
  for (const role of ownershipValidated ? CONTAINER_ORDER : []) {
    const descriptor = manifest.containers.get(role);
    if (!descriptor) continue;
    const outcome = await cleanContainer(descriptor, plan.runId, operations, failures);
    containerOutcomes.set(role, outcome);
    if (outcome.removed) removedContainers.push({ id: descriptor.id, role });
  }

  const allContainersAbsent = [...manifest.containers.keys()].every((role) => containerOutcomes.get(role)?.absent === true);
  if (ownershipValidated && allContainersAbsent) {
    for (const role of NETWORK_ORDER) {
      const descriptor = manifest.networks.get(role);
      if (!descriptor) continue;
      const outcome = await cleanNetwork(descriptor, plan.runId, operations, failures);
      if (outcome.removed) removedNetworks.push({ id: descriptor.id, role });
      networkOutcomes.set(role, outcome);
    }
  }

  try {
    const finalInventory = normalizeInventory(await operations.listRunInventory({ runId: plan.runId, timeoutMs: OPERATION_TIMEOUT_MS }), plan);
    inventoryEmpty = finalInventory.containers.length === 0 && finalInventory.networks.length === 0;
    if (!inventoryEmpty) addFailure(failures, "final_inventory_not_empty");
  } catch {
    addFailure(failures, "final_inventory_failed");
  }

  const allNetworksAbsent = [...manifest.networks.keys()].every((role) => networkOutcomes.get(role)?.absent === true);
  if (failures.length === 0 && inventoryEmpty && allContainersAbsent && allNetworksAbsent) {
    let canonicalNamesAbsent = false;
    try {
      canonicalNamesAbsent = verifyCanonicalNamesAbsent(
        await operations.inspectCanonicalNames({ runId: plan.runId, timeoutMs: OPERATION_TIMEOUT_MS }),
        plan,
      );
      if (!canonicalNamesAbsent) addFailure(failures, "canonical_name_present");
    } catch {
      addFailure(failures, "canonical_name_inspection_failed");
    }
    if (canonicalNamesAbsent && failures.length === 0) {
      if (preserveSentinel) {
        addFailure(failures, "sentinel_preserved_by_request");
      } else {
        const sentinelResult = await cleanSentinel(manifest.sentinel, operations, failures);
        sentinelPreserved = !sentinelResult.absent;
      }
    }
  }

  const cleanupComplete = failures.length === 0 && inventoryEmpty && allContainersAbsent && allNetworksAbsent && !sentinelPreserved;
  return {
    cleanupComplete,
    sentinelPreserved,
    removedContainers,
    removedNetworks,
    inventoryEmpty,
    failures: [...failures],
  };
}

async function cleanContainer(descriptor, runId, operations, failures) {
  let inspected;
  try {
    inspected = normalizeAbsenceOrContainer(await operations.inspectContainer({ id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS }));
  } catch {
    addFailure(failures, "container_inspect_failed");
    return { absent: false };
  }
  if (inspected.absent) return { absent: true, removed: false };
  if (!containerOwned(inspected, descriptor, runId)) {
    addFailure(failures, "container_identity_mismatch");
    return { absent: false };
  }

  if (["running", "paused", "restarting"].includes(inspected.state)) {
    let stopFailed = false;
    try {
      await operations.stopContainer({ id: descriptor.id, stopSeconds: CONTAINER_STOP_SECONDS, timeoutMs: OPERATION_TIMEOUT_MS });
    } catch {
      stopFailed = true;
      addFailure(failures, "container_stop_failed");
    }
    try {
      inspected = normalizeAbsenceOrContainer(await operations.inspectContainer({ id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS }));
    } catch {
      addFailure(failures, "container_stop_verify_failed");
      return { absent: false };
    }
    if (inspected.absent) return { absent: true, removed: false };
    if (!containerOwned(inspected, descriptor, runId) || !["exited", "dead"].includes(inspected.state)) {
      addFailure(failures, "container_stop_verify_failed");
      return { absent: false };
    }
    // A timed-out stop can still have stopped the process; the fresh inspection is authoritative.
    if (stopFailed) {
      // The stop error remains in the result, but the now-terminal container is safe to remove.
    }
  } else if (!["created", "exited", "dead"].includes(inspected.state)) {
    addFailure(failures, "container_identity_mismatch");
    return { absent: false };
  }

  let removeFailed = false;
  try {
    await operations.removeContainer({ id: descriptor.id, force: false, timeoutMs: OPERATION_TIMEOUT_MS });
  } catch {
    removeFailed = true;
    addFailure(failures, "container_remove_failed");
  }
  try {
    const after = normalizeAbsenceOrContainer(await operations.inspectContainer({ id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS }));
    if (after.absent) return { absent: true, removed: !removeFailed };
  } catch {
    addFailure(failures, "container_absence_unconfirmed");
    return { absent: false };
  }
  if (!removeFailed) addFailure(failures, "container_absence_unconfirmed");
  return { absent: false };
}

async function cleanNetwork(descriptor, runId, operations, failures) {
  let inspected;
  try {
    inspected = normalizeAbsenceOrNetwork(await operations.inspectNetwork({ id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS }));
  } catch {
    addFailure(failures, "network_inspect_failed");
    return { absent: false, removed: false };
  }
  if (inspected.absent) return { absent: true, removed: false };
  if (!networkOwned(inspected, descriptor, runId)) {
    addFailure(failures, "network_identity_mismatch");
    return { absent: false, removed: false };
  }
  if (inspected.containerIds.length !== 0) {
    addFailure(failures, "network_has_endpoints");
    return { absent: false, removed: false };
  }

  let removeFailed = false;
  try {
    await operations.removeNetwork({ id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS });
  } catch {
    removeFailed = true;
    addFailure(failures, "network_remove_failed");
  }
  try {
    const after = normalizeAbsenceOrNetwork(await operations.inspectNetwork({ id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS }));
    if (after.absent) return { absent: true, removed: !removeFailed };
  } catch {
    addFailure(failures, "network_absence_unconfirmed");
    return { absent: false, removed: false };
  }
  if (!removeFailed) addFailure(failures, "network_absence_unconfirmed");
  return { absent: false, removed: false };
}

async function cleanSentinel(descriptor, operations, failures) {
  let inspected;
  try {
    inspected = normalizeAbsenceOrSentinel(await operations.inspectNetwork({ id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS }));
  } catch {
    addFailure(failures, "sentinel_inspect_failed");
    return { absent: false };
  }
  if (inspected.absent) return { absent: true };
  if (!sentinelOwned(inspected, descriptor)) {
    addFailure(failures, "sentinel_identity_mismatch");
    return { absent: false };
  }
  try {
    await operations.removeNetwork({ id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS });
  } catch {
    addFailure(failures, "sentinel_remove_failed");
  }
  try {
    const after = normalizeAbsenceOrSentinel(await operations.inspectNetwork({ id: descriptor.id, timeoutMs: OPERATION_TIMEOUT_MS }));
    return { absent: after.absent };
  } catch {
    addFailure(failures, "sentinel_absence_unconfirmed");
    return { absent: false };
  }
}

function validateManifest(plan, resources, failures) {
  const expected = createLabExecutorV2NetworkPlan({ runId: plan.runId });
  const containers = new Map();
  const networks = new Map();
  if (!Array.isArray(resources.containers) || !Array.isArray(resources.networks)) {
    addFailure(failures, "manifest_invalid");
    return { containers, networks, sentinel: null };
  }
  for (const descriptor of resources.containers) {
    const role = descriptor?.role;
    const expectedContainer = expected.containers.find(({ role: itemRole }) => itemRole === role && CONTAINER_ORDER.includes(itemRole));
    if (!expectedContainer || !validContainerDescriptor(descriptor, expectedContainer, plan.runId) || containers.has(role) ||
        [...containers.values()].some((item) => item.id === descriptor.id)) {
      addFailure(failures, "manifest_invalid");
      continue;
    }
    containers.set(role, descriptor);
  }
  for (const descriptor of resources.networks) {
    const role = descriptor?.role;
    const expectedNetwork = expected.networks.find(({ labels }) => labels[ROLE_LABEL] === role && ["fixture-network", "browser-network"].includes(role));
    if (!expectedNetwork || !validNetworkDescriptor(descriptor, expectedNetwork, plan.runId) || networks.has(role) ||
        [...networks.values()].some((item) => item.id === descriptor.id)) {
      addFailure(failures, "manifest_invalid");
      continue;
    }
    networks.set(role, descriptor);
  }
  const sentinel = validSentinelDescriptor(resources.sentinel, plan.runId) ? resources.sentinel : null;
  if (!sentinel) addFailure(failures, "manifest_invalid");
  return { containers, networks, sentinel };
}

function validContainerDescriptor(item, expected, runId) {
  return isRecord(item) && hasExactKeys(item, ["id", "name", "runId", "role", "state"]) &&
    DOCKER_ID_PATTERN.test(item.id) && item.name === expected.name && item.runId === runId && item.role === expected.role &&
    CONTAINER_STATES.has(item.state);
}

function validNetworkDescriptor(item, expected, runId) {
  return isRecord(item) && hasExactKeys(item, ["id", "name", "runId", "role", "driver", "scope", "internal", "containerIds"]) &&
    DOCKER_ID_PATTERN.test(item.id) && item.name === expected.name && item.runId === runId && item.role === expected.labels[ROLE_LABEL] &&
    item.driver === "bridge" && item.scope === "local" && item.internal === true && Array.isArray(item.containerIds) &&
    item.containerIds.every((id) => DOCKER_ID_PATTERN.test(id));
}

function validSentinelDescriptor(item, runId) {
  return isRecord(item) && hasExactKeys(item, ["id", "name", "type", "driver", "scope", "internal", "containerIds", "labelValue", "hasRunLabel", "hasRoleLabel"]) &&
    DOCKER_ID_PATTERN.test(item.id) && item.name === `public-audit-v2-cleanup-sentinel-${runId}` && item.type === "network" &&
    item.driver === "bridge" && item.scope === "local" && item.internal === true && Array.isArray(item.containerIds) && item.containerIds.length === 0 &&
    item.containerIds.every((id) => DOCKER_ID_PATTERN.test(id)) && item.labelValue === "preserve-until-verified" &&
    item.hasRunLabel === false && item.hasRoleLabel === false;
}

function reconcileInventory(inventory, manifest, failures) {
  const knownContainers = new Map([...manifest.containers.values()].map(({ id, name, role }) => [id, { name, role }]));
  const knownNetworks = new Map([...manifest.networks.values()].map(({ id, name, role }) => [id, { name, role }]));
  for (const item of inventory.containers) {
    const known = knownContainers.get(item.id);
    if (!known || known.name !== item.name || known.role !== item.role) addFailure(failures, "inventory_unregistered_resource");
  }
  for (const item of inventory.networks) {
    const known = knownNetworks.get(item.id);
    if (!known || known.name !== item.name || known.role !== item.role) addFailure(failures, "inventory_unregistered_resource");
  }
}

function normalizeInventory(value, plan) {
  if (!isRecord(value) || !hasExactKeys(value, ["containers", "networks"]) || !Array.isArray(value.containers) || !Array.isArray(value.networks)) throw new Error("invalid");
  const validateItems = (items) => {
    const ids = new Set();
    return items.map((item) => {
      if (!isRecord(item) || !hasExactKeys(item, ["id", "name", "role"]) || !DOCKER_ID_PATTERN.test(item.id) ||
          typeof item.name !== "string" || typeof item.role !== "string" || ids.has(item.id)) throw new Error("invalid");
      ids.add(item.id);
      return { id: item.id, name: item.name, role: item.role };
    });
  };
  void plan;
  return { containers: validateItems(value.containers), networks: validateItems(value.networks) };
}

function normalizeAbsenceOrContainer(value) {
  if (isRecord(value) && hasExactKeys(value, ["absent"]) && value.absent === true) return { absent: true };
  if (!isRecord(value) || !hasExactKeys(value, ["id", "name", "runId", "role", "state"]) || !DOCKER_ID_PATTERN.test(value.id) ||
      typeof value.name !== "string" || typeof value.runId !== "string" || typeof value.role !== "string" || !CONTAINER_STATES.has(value.state)) throw new Error("invalid");
  return value;
}

function normalizeAbsenceOrNetwork(value) {
  if (isRecord(value) && hasExactKeys(value, ["absent"]) && value.absent === true) return { absent: true };
  if (!isRecord(value) || !hasExactKeys(value, ["id", "name", "runId", "role", "driver", "scope", "internal", "containerIds"]) ||
      !DOCKER_ID_PATTERN.test(value.id) || typeof value.name !== "string" || typeof value.runId !== "string" || typeof value.role !== "string" ||
      typeof value.driver !== "string" || typeof value.scope !== "string" || typeof value.internal !== "boolean" || !isIdArray(value.containerIds)) throw new Error("invalid");
  return value;
}

function normalizeAbsenceOrSentinel(value) {
  if (isRecord(value) && hasExactKeys(value, ["absent"]) && value.absent === true) return { absent: true };
  if (!isRecord(value) || !hasExactKeys(value, ["id", "name", "type", "driver", "scope", "internal", "containerIds", "labelValue", "hasRunLabel", "hasRoleLabel"]) ||
      !DOCKER_ID_PATTERN.test(value.id) || typeof value.name !== "string" || typeof value.type !== "string" || typeof value.driver !== "string" ||
      typeof value.scope !== "string" || typeof value.internal !== "boolean" || !isIdArray(value.containerIds) || typeof value.labelValue !== "string" ||
      typeof value.hasRunLabel !== "boolean" || typeof value.hasRoleLabel !== "boolean") throw new Error("invalid");
  return value;
}

function containerOwned(observed, expected, runId) {
  return observed.id === expected.id && observed.name === expected.name && observed.runId === runId && observed.role === expected.role &&
    CONTAINER_STATES.has(observed.state);
}

function networkOwned(observed, expected, runId) {
  return observed.id === expected.id && observed.name === expected.name && observed.runId === runId && observed.role === expected.role &&
    observed.driver === "bridge" && observed.scope === "local" && observed.internal === true;
}

function sentinelOwned(observed, expected) {
  return isDeepStrictEqual(observed, expected);
}

function hasOperations(operations) {
  return ["listRunInventory", "inspectCanonicalNames", "inspectContainer", "stopContainer", "removeContainer", "inspectNetwork", "removeNetwork"]
    .every((name) => typeof operations[name] === "function");
}

function verifyCanonicalNamesAbsent(value, plan) {
  if (!isRecord(value) || !hasExactKeys(value, ["containers", "networks"]) ||
      !isRecord(value.containers) || !hasExactKeys(value.containers, ["fixture", "proxy", "executor"]) ||
      !isRecord(value.networks) || !hasExactKeys(value.networks, ["fixture-network", "browser-network"])) return false;
  const projections = [
    [value.containers.fixture, plan.names.fixture],
    [value.containers.proxy, plan.names.proxy],
    [value.containers.executor, plan.names.executor],
    [value.networks["fixture-network"], plan.names.fixtureNetwork],
    [value.networks["browser-network"], plan.names.browserNetwork],
  ];
  return projections.every(([projection]) => isRecord(projection) && hasExactKeys(projection, ["absent"]) && projection.absent === true);
}

function verifyCanonicalNamesOwned(value, plan, manifest) {
  if (!isRecord(value) || !hasExactKeys(value, ["containers", "networks"]) ||
      !isRecord(value.containers) || !hasExactKeys(value.containers, ["fixture", "proxy", "executor"]) ||
      !isRecord(value.networks) || !hasExactKeys(value.networks, ["fixture-network", "browser-network"])) return false;
  const containers = [
    ["fixture", plan.names.fixture], ["proxy", plan.names.proxy], ["public-audit-executor-v2", plan.names.executor],
  ];
  for (const [role, name] of containers) {
    const descriptor = manifest.containers.get(role);
    const projection = value.containers[role === "public-audit-executor-v2" ? "executor" : role];
    if (isRecord(projection) && hasExactKeys(projection, ["absent"]) && projection.absent === true) continue;
    if (!descriptor) {
      return false;
    }
    if (!isRecord(projection) || !hasExactKeys(projection, ["absent", "id", "name", "resourceType", "runLabelMatches", "roleLabelMatches", "sentinelLabelMatches"]) ||
        projection.absent !== false || projection.id !== descriptor.id || projection.name !== name || projection.resourceType !== "container" ||
        projection.runLabelMatches !== true || projection.roleLabelMatches !== true || projection.sentinelLabelMatches !== false) return false;
  }
  for (const [role, key] of [["fixture-network", "fixture-network"], ["browser-network", "browser-network"]]) {
    const descriptor = manifest.networks.get(role);
    const projection = value.networks[key];
    if (isRecord(projection) && hasExactKeys(projection, ["absent"]) && projection.absent === true) continue;
    if (!descriptor) {
      return false;
    }
    if (!isRecord(projection) || !hasExactKeys(projection, ["absent", "id", "name", "resourceType", "runLabelMatches", "roleLabelMatches", "sentinelLabelMatches"]) ||
        projection.absent !== false || projection.id !== descriptor.id || projection.name !== descriptor.name || projection.resourceType !== "network" ||
        projection.runLabelMatches !== true || projection.roleLabelMatches !== true || projection.sentinelLabelMatches !== false) return false;
  }
  return true;
}

function validPlan(plan) {
  return isRecord(plan) && typeof plan.runId === "string" && RUN_ID_PATTERN.test(plan.runId) &&
    isDeepStrictEqual(plan, createLabExecutorV2NetworkPlan({ runId: plan.runId }));
}

function failureResult(failures, removedContainers, removedNetworks, sentinelPreserved, inventoryEmpty) {
  return { cleanupComplete: false, sentinelPreserved, removedContainers, removedNetworks, inventoryEmpty, failures };
}

function addFailure(failures, code) {
  if (!failures.includes(code)) failures.push(code);
}

function isIdArray(value) {
  return Array.isArray(value) && value.every((id) => typeof id === "string" && DOCKER_ID_PATTERN.test(id));
}

function hasExactKeys(value, expected) {
  return isRecord(value) && isDeepStrictEqual(Object.keys(value).sort(), [...expected].sort());
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
