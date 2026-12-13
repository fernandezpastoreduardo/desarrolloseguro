import { Buffer } from "node:buffer";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { isDeepStrictEqual } from "node:util";
import process from "node:process";
import {
  assertLabExecutorV2DockerContextName,
  assertLabExecutorV2LocalDockerEndpoint,
  parseLabExecutorV2ContextEndpoint,
} from "./lab-executor-v2-docker-endpoint.mjs";
import { assertLabExecutorV2EngineApiSupported } from "./lab-executor-v2-engine-api-support.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";

const execFileDefault = promisify(execFileCallback);
const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const SENTINEL_LABEL = "org.desarrolloseguro.lab.sentinel";
const TIMEOUT_MS = 15_000;
const MAX_BUFFER = 256 * 1024;
const STATES = new Set(["created", "running", "paused", "restarting", "exited", "dead"]);
const ACTIVE_STATES = new Set(["running", "paused", "restarting"]);
const TERMINAL_STATES = new Set(["created", "exited", "dead"]);
const CONTAINER_ROLES = Object.freeze(["fixture", "proxy"]);
const NETWORK_ROLES = Object.freeze(["fixture-network", "browser-network"]);

/** Creates a local, ownership-checked Docker port for V2 support cleanup. */
export async function createLabExecutorV2SupportCleanupDockerAdapter({
  plan,
  resources,
  dockerEnvironment = process.env,
  execFile = execFileDefault,
} = {}) {
  const manifest = validateManifest(plan, resources);
  if (typeof execFile !== "function") fail("support_cleanup_docker_executor_invalid");
  const environment = snapshotEnvironment(dockerEnvironment);
  const endpoint = await resolveEndpoint(environment, execFile);
  const dockerEnv = Object.freeze({ ...withoutDockerContext(environment), DOCKER_HOST: endpoint });
  await preflightApi(dockerEnv, environment.DOCKER_API_VERSION, execFile);

  const execute = async (args) => runDocker(execFile, args, dockerEnv);
  const inspectContainer = async (id) => inspectContainerDto(id, manifest, execute);
  const inspectNetwork = async (id) => inspectNetworkDto(id, manifest, execute);

  return Object.freeze({
    listRunInventory: async (input) => {
      assertOperationInput(input, ["runId", "timeoutMs"]);
      if (input.runId !== manifest.runId || input.timeoutMs !== TIMEOUT_MS) fail("support_cleanup_docker_inventory_invalid");
      try { return await listRunInventory(manifest, execute, inspectContainer, inspectNetwork); }
      catch { fail("support_cleanup_docker_inventory_invalid"); }
    },
    inspectContainer: async (input) => {
      assertOperationInput(input, ["id", "timeoutMs"]);
      if (input.timeoutMs !== TIMEOUT_MS) fail("support_cleanup_docker_container_inspect_failed");
      return inspectContainer(input.id);
    },
    stopContainer: async (input) => {
      assertOperationInput(input, ["id", "stopSeconds", "timeoutMs"]);
      const descriptor = manifest.containersById.get(input.id);
      if (!descriptor || input.stopSeconds !== 3 || input.timeoutMs !== TIMEOUT_MS) fail("support_cleanup_docker_container_id_invalid");
      const current = await inspectContainer(input.id);
      if (current.absent || !containerMatches(current, descriptor, manifest.runId) || !ACTIVE_STATES.has(current.state)) fail("support_cleanup_docker_container_identity_invalid");
      await runDocker(execFile, ["container", "stop", "--time", "3", input.id], dockerEnv);
    },
    removeContainer: async (input) => {
      assertOperationInput(input, ["id", "force", "timeoutMs"]);
      const descriptor = manifest.containersById.get(input.id);
      if (!descriptor || input.force !== false || input.timeoutMs !== TIMEOUT_MS) fail("support_cleanup_docker_container_id_invalid");
      const current = await inspectContainer(input.id);
      if (current.absent || !containerMatches(current, descriptor, manifest.runId) || !TERMINAL_STATES.has(current.state)) fail("support_cleanup_docker_container_identity_invalid");
      await runDocker(execFile, ["container", "rm", input.id], dockerEnv);
    },
    inspectNetwork: async (input) => {
      assertOperationInput(input, ["id", "timeoutMs"]);
      if (input.timeoutMs !== TIMEOUT_MS) fail("support_cleanup_docker_network_inspect_failed");
      return inspectNetwork(input.id);
    },
    removeNetwork: async (input) => {
      assertOperationInput(input, ["id", "timeoutMs"]);
      if (input.timeoutMs !== TIMEOUT_MS) fail("support_cleanup_docker_network_id_invalid");
      const descriptor = manifest.networksById.get(input.id);
      const sentinel = input.id === manifest.sentinel.id;
      if (!descriptor && !sentinel) fail("support_cleanup_docker_network_id_invalid");
      const current = await inspectNetwork(input.id);
      if (current.absent) fail("support_cleanup_docker_network_identity_invalid");
      if (sentinel) {
        if (!sentinelMatches(current, manifest.sentinel)) fail("support_cleanup_docker_sentinel_identity_invalid");
      } else if (!networkMatches(current, descriptor, manifest.runId) || current.containerIds.length !== 0) {
        fail("support_cleanup_docker_network_identity_invalid");
      }
      await runDocker(execFile, ["network", "rm", input.id], dockerEnv);
    },
  });
}

async function listRunInventory(manifest, execute, inspectContainer, inspectNetwork) {
  let containerRows;
  let networkRows;
  try {
    containerRows = parseJsonLines(await execute(["ps", "--all", "--no-trunc", "--filter", `label=${RUN_LABEL}=${manifest.runId}`, "--format", "{{json .}}"]), 4);
    networkRows = parseJsonLines(await execute(["network", "ls", "--no-trunc", "--filter", `label=${RUN_LABEL}=${manifest.runId}`, "--format", "{{json .}}"]), 4);
  } catch {
    fail("support_cleanup_docker_inventory_invalid");
  }

  const containers = [];
  const seenContainerIds = new Set();
  for (const row of containerRows) {
    const listed = parseListRow(row, "container", manifest);
    if (seenContainerIds.has(listed.id)) fail("support_cleanup_docker_inventory_invalid");
    seenContainerIds.add(listed.id);
    const inspected = await inspectContainer(listed.id);
    if (inspected.absent || inspected.name !== listed.name || inspected.role !== listed.role || inspected.runId !== manifest.runId) fail("support_cleanup_docker_inventory_invalid");
    containers.push({ id: inspected.id, name: inspected.name, role: inspected.role });
  }

  const networks = [];
  const seenNetworkIds = new Set();
  for (const row of networkRows) {
    const listed = parseListRow(row, "network", manifest);
    if (seenNetworkIds.has(listed.id)) fail("support_cleanup_docker_inventory_invalid");
    seenNetworkIds.add(listed.id);
    const inspected = await inspectNetwork(listed.id);
    if (inspected.absent || inspected.type === "network" || inspected.name !== listed.name || inspected.role !== listed.role || inspected.runId !== manifest.runId) fail("support_cleanup_docker_inventory_invalid");
    networks.push({ id: inspected.id, name: inspected.name, role: inspected.role });
  }
  return { containers, networks };
}

function parseListRow(row, kind, manifest) {
  const id = row?.ID;
  const name = kind === "container" ? row?.Names : row?.Name;
  const expected = kind === "container" ? manifest.containersById : manifest.networksById;
  if (typeof id !== "string" || !DOCKER_ID_PATTERN.test(id) || typeof name !== "string" || typeof row.Labels !== "string") fail("support_cleanup_docker_inventory_invalid");
  const labels = parseDockerLabels(row.Labels);
  const role = labels[ROLE_LABEL];
  const descriptor = expected.get(id);
  if (labels[RUN_LABEL] !== manifest.runId || !descriptor || descriptor.name !== name || descriptor.role !== role) fail("support_cleanup_docker_inventory_invalid");
  return { id, name, role };
}

async function inspectContainerDto(id, manifest, execute) {
  if (typeof id !== "string" || !DOCKER_ID_PATTERN.test(id)) fail("support_cleanup_docker_container_id_invalid");
  const descriptor = manifest.containersById.get(id);
  let raw;
  try {
    const stdout = await execute(["container", "inspect", id]);
    raw = parseInspectArray(stdout);
  } catch (error) {
    if (isExactAbsent(error, "container", id)) return { absent: true };
    fail("support_cleanup_docker_container_inspect_failed");
  }
  if (!descriptor) fail("support_cleanup_docker_container_identity_invalid");
  const labels = raw.Config?.Labels;
  const state = raw.State?.Status;
  if (raw.Id !== id || raw.Name !== `/${descriptor.name}` || !isRecord(labels) || labels[RUN_LABEL] !== manifest.runId ||
      labels[ROLE_LABEL] !== descriptor.role || !STATES.has(state)) fail("support_cleanup_docker_container_identity_invalid");
  return { id, name: descriptor.name, runId: manifest.runId, role: descriptor.role, state };
}

async function inspectNetworkDto(id, manifest, execute) {
  if (typeof id !== "string" || !DOCKER_ID_PATTERN.test(id)) fail("support_cleanup_docker_network_id_invalid");
  const descriptor = manifest.networksById.get(id);
  const isSentinel = id === manifest.sentinel.id;
  let raw;
  try {
    raw = parseInspectArray(await execute(["network", "inspect", id]));
  } catch (error) {
    if (isExactAbsent(error, "network", id)) return { absent: true };
    fail("support_cleanup_docker_network_inspect_failed");
  }
  if (!isRecord(raw.Labels)) fail("support_cleanup_docker_network_identity_invalid");
  const containerIds = parseContainerIds(raw.Containers);
  if (isSentinel) {
    if (raw.Id !== id || raw.Name !== manifest.sentinel.name) fail("support_cleanup_docker_sentinel_identity_invalid");
    return {
      id,
      name: raw.Name,
      type: "network",
      driver: requireString(raw.Driver, "support_cleanup_docker_sentinel_identity_invalid"),
      scope: requireString(raw.Scope, "support_cleanup_docker_sentinel_identity_invalid"),
      internal: raw.Internal === true,
      containerIds,
      labelValue: typeof raw.Labels[SENTINEL_LABEL] === "string" ? raw.Labels[SENTINEL_LABEL] : "",
      hasRunLabel: Object.hasOwn(raw.Labels, RUN_LABEL),
      hasRoleLabel: Object.hasOwn(raw.Labels, ROLE_LABEL),
    };
  }
  if (!descriptor || raw.Id !== id || raw.Name !== descriptor.name || raw.Labels[RUN_LABEL] !== manifest.runId ||
      raw.Labels[ROLE_LABEL] !== descriptor.role || typeof raw.Driver !== "string" || typeof raw.Scope !== "string" || raw.Internal !== true) {
    fail("support_cleanup_docker_network_identity_invalid");
  }
  return { id, name: descriptor.name, runId: manifest.runId, role: descriptor.role, driver: raw.Driver, scope: raw.Scope, internal: true, containerIds };
}

async function resolveEndpoint(environment, execFile) {
  if (Object.hasOwn(environment, "DOCKER_CONTEXT")) {
    let contextName;
    try { contextName = assertLabExecutorV2DockerContextName(environment.DOCKER_CONTEXT); }
    catch { fail("support_cleanup_docker_context_invalid"); }
    return await inspectContextEndpoint(contextName, environment, execFile);
  }
  if (Object.hasOwn(environment, "DOCKER_HOST")) return validateEndpoint(environment.DOCKER_HOST);
  let contextName;
  try {
    const { stdout } = await callExecFile(execFile, "docker", ["context", "show"], dockerOptions(withoutDockerHost(environment)));
    contextName = stdout.trim();
    assertLabExecutorV2DockerContextName(contextName);
  } catch {
    fail("support_cleanup_docker_context_invalid");
  }
  return inspectContextEndpoint(contextName, environment, execFile);
}

async function inspectContextEndpoint(contextName, environment, execFile) {
  try {
    const env = withoutDockerContext(withoutDockerHost(environment));
    const { stdout } = await callExecFile(execFile, "docker", ["context", "inspect", contextName, "--format", "{{json .Endpoints.docker.Host}}"], dockerOptions(env));
    return validateEndpoint(parseLabExecutorV2ContextEndpoint(stdout));
  } catch {
    fail("support_cleanup_docker_endpoint_invalid");
  }
}

function validateEndpoint(endpoint) {
  try { return assertLabExecutorV2LocalDockerEndpoint(endpoint).endpoint; }
  catch { fail("support_cleanup_docker_endpoint_invalid"); }
}

async function preflightApi(environment, apiOverride, execFile) {
  let stdout;
  try {
    ({ stdout } = await callExecFile(execFile, "docker", ["version", "--format={{json .Server}}"], dockerOptions(environment)));
  } catch {
    fail("support_cleanup_docker_api_preflight_failed");
  }
  let apiVersion;
  try { apiVersion = JSON.parse(stdout)?.ApiVersion; }
  catch { fail("support_cleanup_docker_api_preflight_failed"); }
  try { assertLabExecutorV2EngineApiSupported(apiVersion, apiOverride); }
  catch { fail("support_cleanup_docker_api_unsupported"); }
}

async function runDocker(execFile, args, environment) {
  try {
    const { stdout } = await callExecFile(execFile, "docker", args, dockerOptions(environment));
    if (typeof stdout !== "string" || Buffer.byteLength(stdout, "utf8") > MAX_BUFFER) fail("support_cleanup_docker_output_invalid");
    return stdout;
  } catch (error) {
    if (isAdapterError(error)) throw error;
    const sanitized = new Error("support_cleanup_docker_command_failed");
    Object.defineProperties(sanitized, {
      dockerExitCode: { value: error?.code },
      dockerStdout: { value: typeof error?.stdout === "string" ? error.stdout : "" },
      dockerStderr: { value: typeof error?.stderr === "string" ? error.stderr : "" },
    });
    throw sanitized;
  }
}

function parseJsonLines(output, maximumRows) {
  if (typeof output !== "string" || Buffer.byteLength(output, "utf8") > MAX_BUFFER) fail("support_cleanup_docker_inventory_invalid");
  if (output === "") return [];
  const lines = output.split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (lines.length > maximumRows || lines.some((line) => line.length === 0)) fail("support_cleanup_docker_inventory_invalid");
  try {
    return lines.map((line) => {
      const row = JSON.parse(line);
      if (!isRecord(row)) fail("support_cleanup_docker_inventory_invalid");
      return row;
    });
  } catch {
    fail("support_cleanup_docker_inventory_invalid");
  }
}

function parseInspectArray(output) {
  let parsed;
  try { parsed = JSON.parse(output); }
  catch { fail("support_cleanup_docker_inspect_invalid"); }
  if (!Array.isArray(parsed) || parsed.length !== 1 || !isRecord(parsed[0])) fail("support_cleanup_docker_inspect_invalid");
  return parsed[0];
}

function isExactAbsent(error, kind, id) {
  if (error?.dockerExitCode !== 1 || error?.dockerStdout !== "[]\n") return false;
  const stderr = typeof error.dockerStderr === "string" ? error.dockerStderr : "";
  const candidates = kind === "container"
    ? [`Error response from daemon: No such container: ${id}`, `Error: No such object: ${id}`]
    : [`Error response from daemon: network ${id} not found`, `Error response from daemon: No such network: ${id}`, `Error: No such object: ${id}`];
  return candidates.some((candidate) => stderr === candidate || stderr === `${candidate}\n`);
}

function parseContainerIds(rawContainers) {
  if (!isRecord(rawContainers)) fail("support_cleanup_docker_network_identity_invalid");
  const ids = Object.keys(rawContainers);
  if (ids.some((id) => !DOCKER_ID_PATTERN.test(id))) fail("support_cleanup_docker_network_identity_invalid");
  return ids.sort();
}

function parseDockerLabels(value) {
  const labels = {};
  for (const pair of value.split(",")) {
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    const key = pair.slice(0, separator);
    if (key === RUN_LABEL || key === ROLE_LABEL) labels[key] = pair.slice(separator + 1);
  }
  return labels;
}

function validateManifest(plan, resources) {
  if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId) ||
      !isDeepStrictEqual(plan, createLabExecutorV2NetworkPlan({ runId: plan.runId })) ||
      !isRecord(resources) || !hasExactKeys(resources, ["containers", "networks", "sentinel"]) ||
      !Array.isArray(resources.containers) || !Array.isArray(resources.networks)) fail("support_cleanup_docker_manifest_invalid");
  const expected = createLabExecutorV2NetworkPlan({ runId: plan.runId });
  const containersById = new Map();
  const networksById = new Map();
  const containersByRole = new Map();
  const networksByRole = new Map();
  for (const item of resources.containers) {
    if (!isRecord(item) || !hasExactKeys(item, ["id", "name", "runId", "role", "state"]) || !DOCKER_ID_PATTERN.test(item.id) ||
        item.runId !== plan.runId || !STATES.has(item.state) || !CONTAINER_ROLES.includes(item.role)) fail("support_cleanup_docker_manifest_invalid");
    const canonical = expected.containers.find(({ role }) => role === item.role);
    if (!canonical || item.name !== canonical.name || containersById.has(item.id) || containersByRole.has(item.role)) fail("support_cleanup_docker_manifest_invalid");
    const copy = Object.freeze({ id: item.id, name: item.name, runId: item.runId, role: item.role, state: item.state });
    containersById.set(copy.id, copy);
    containersByRole.set(copy.role, copy);
  }
  for (const item of resources.networks) {
    if (!isRecord(item) || !hasExactKeys(item, ["id", "name", "runId", "role", "driver", "scope", "internal", "containerIds"]) ||
        !DOCKER_ID_PATTERN.test(item.id) || item.runId !== plan.runId || !NETWORK_ROLES.includes(item.role) || item.driver !== "bridge" ||
        item.scope !== "local" || item.internal !== true || !Array.isArray(item.containerIds) || item.containerIds.some((id) => !DOCKER_ID_PATTERN.test(id))) fail("support_cleanup_docker_manifest_invalid");
    const canonical = expected.networks.find(({ labels }) => labels[ROLE_LABEL] === item.role);
    if (!canonical || item.name !== canonical.name || networksById.has(item.id) || networksByRole.has(item.role)) fail("support_cleanup_docker_manifest_invalid");
    const copy = Object.freeze({ ...item, containerIds: Object.freeze([...item.containerIds]) });
    networksById.set(copy.id, copy);
    networksByRole.set(copy.role, copy);
  }
  const sentinel = resources.sentinel;
  if (!isRecord(sentinel) || !hasExactKeys(sentinel, ["id", "name", "type", "driver", "scope", "internal", "containerIds", "labelValue", "hasRunLabel", "hasRoleLabel"]) ||
      !DOCKER_ID_PATTERN.test(sentinel.id) || new Set([...containersById.keys(), ...networksById.keys(), sentinel.id]).size !== containersById.size + networksById.size + 1 ||
      sentinel.name !== `public-audit-v2-cleanup-sentinel-${plan.runId}` || sentinel.type !== "network" || sentinel.driver !== "bridge" ||
      sentinel.scope !== "local" || sentinel.internal !== true || !Array.isArray(sentinel.containerIds) || sentinel.containerIds.length !== 0 ||
      sentinel.labelValue !== "preserve-until-verified" || sentinel.hasRunLabel !== false || sentinel.hasRoleLabel !== false) fail("support_cleanup_docker_manifest_invalid");
  const sentinelCopy = Object.freeze({ ...sentinel, containerIds: Object.freeze([]) });
  return Object.freeze({ runId: plan.runId, containersById, networksById, containersByRole, networksByRole, sentinel: sentinelCopy });
}

function containerMatches(value, descriptor, runId) {
  return value.id === descriptor.id && value.name === descriptor.name && value.runId === runId && value.role === descriptor.role && STATES.has(value.state);
}

function networkMatches(value, descriptor, runId) {
  return value.id === descriptor.id && value.name === descriptor.name && value.runId === runId && value.role === descriptor.role &&
    value.driver === descriptor.driver && value.scope === descriptor.scope && value.internal === descriptor.internal;
}

function sentinelMatches(value, descriptor) {
  return value.id === descriptor.id && value.name === descriptor.name && value.type === "network" && value.driver === "bridge" &&
    value.scope === "local" && value.internal === true && value.containerIds.length === 0 && value.labelValue === "preserve-until-verified" &&
    !value.hasRunLabel && !value.hasRoleLabel;
}

function snapshotEnvironment(environment) {
  if (!isRecord(environment)) fail("support_cleanup_docker_environment_invalid");
  const allowed = new Set(["PATH", "HOME", "DOCKER_CONFIG", "DOCKER_CONTEXT", "DOCKER_HOST", "DOCKER_API_VERSION"]);
  const copy = {};
  for (const key of allowed) {
    if (!Object.hasOwn(environment, key)) continue;
    const value = environment[key];
    if (typeof value !== "string" || /\0/u.test(value)) fail("support_cleanup_docker_environment_invalid");
    copy[key] = value;
  }
  if (!copy.PATH) copy.PATH = "/usr/bin:/bin";
  return Object.freeze(copy);
}

function withoutDockerContext(environment) {
  const copy = { ...environment };
  delete copy.DOCKER_CONTEXT;
  return copy;
}

function withoutDockerHost(environment) {
  const copy = { ...environment };
  delete copy.DOCKER_HOST;
  return copy;
}

function dockerOptions(environment) {
  return { env: { ...environment, LC_ALL: "C" }, shell: false, timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER, encoding: "utf8", windowsHide: true };
}

function callExecFile(execFile, binary, args, options) {
  return new Promise((resolve, reject) => {
    try {
      execFile(binary, args, options, (error, stdout, stderr) => {
        if (error) {
          error.stdout = typeof error.stdout === "string" ? error.stdout : stdout;
          error.stderr = typeof error.stderr === "string" ? error.stderr : stderr;
          reject(error);
        } else resolve({ stdout: typeof stdout === "string" ? stdout : "", stderr: typeof stderr === "string" ? stderr : "" });
      });
    } catch (error) {
      reject(error);
    }
  });
}

function assertOperationInput(input, keys) {
  if (!isRecord(input) || !hasExactKeys(input, keys)) fail("support_cleanup_docker_operation_invalid");
}

function requireString(value, code) {
  if (typeof value !== "string") fail(code);
  return value;
}

function isAdapterError(error) {
  return error instanceof Error && /^support_cleanup_docker_[a-z_]+$/u.test(error.message);
}

function hasExactKeys(record, keys) {
  return isRecord(record) && isDeepStrictEqual(Object.keys(record).sort(), [...keys].sort());
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail(code) {
  throw new Error(code);
}
