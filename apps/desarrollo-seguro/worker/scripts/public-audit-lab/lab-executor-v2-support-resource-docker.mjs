import { Buffer } from "node:buffer";
import { isDeepStrictEqual } from "node:util";
import { createLabExecutorV2NetworkArguments } from "./lab-executor-v2-network-arguments.mjs";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2SupportCreateArguments } from "./lab-executor-v2-support-container-plan.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const SENTINEL_LABEL = "org.desarrolloseguro.lab.sentinel";
const SENTINEL_VALUE = "preserve-until-verified";
const TIMEOUT_MS = 15_000;
const MAX_NETWORKS = 512;
const MAX_RUN_RESOURCES = 4;
const MAX_OUTPUT_BYTES = 256 * 1024;
const NETWORK_ROLES = Object.freeze(["fixture-network", "browser-network"]);
const CONTAINER_ROLES = Object.freeze(["fixture", "proxy"]);

/** Creates run-scoped Docker operations around one already validated local client. */
export function createLabExecutorV2SupportResourceDockerAdapter(input = {}) {
  if (!isRecord(input) || !sameStrings(Object.keys(input).sort(), ["dockerClient", "imageId", "plan"])) fail("support_resource_docker_input_invalid");
  const { plan, imageId, dockerClient } = input;
  validateAdapterInput({ plan, imageId, dockerClient });
  let ipamSnapshotPromise;
  let networkAddresses;
  const cleanupContext = Object.freeze({ dockerClient });
  const operations = Object.freeze({
    preflight: async (input) => {
      assertOperation(input, ["timeoutMs"]);
      assertTimeout(input.timeoutMs);
      return Object.freeze({ valid: true });
    },
    listRunInventory: async (input) => {
      assertOperation(input, ["runId", "timeoutMs"]);
      assertRun(input.runId, plan.runId);
      const containers = parseList(await runDocker(dockerClient, ["ps", "--all", "--no-trunc", "--filter", `label=${RUN_LABEL}=${plan.runId}`, "--format", "{{json .}}"]), "containers", plan.runId);
      const networks = parseList(await runDocker(dockerClient, ["network", "ls", "--no-trunc", "--filter", `label=${RUN_LABEL}=${plan.runId}`, "--format", "{{json .}}"]), "networks", plan.runId);
      if (containers.length > MAX_RUN_RESOURCES || networks.length > MAX_RUN_RESOURCES) fail("support_resource_docker_inventory_invalid");
      return Object.freeze({
        containers: containers.map((row) => projectRunRow(row, "container")),
        networks: networks.map((row) => projectRunRow(row, "network")),
      });
    },
    inspectCanonicalResource: async (input) => {
      assertOperation(input, ["kind", "name", "role", "timeoutMs"]);
      assertTimeout(input.timeoutMs);
      assertCanonical(input.kind, input.name, input.role, plan);
      return inspectBySelector(dockerClient, input.kind, input.name);
    },
    inspectResource: async (input) => {
      assertOperation(input, ["kind", "id", "timeoutMs"]);
      assertTimeout(input.timeoutMs);
      if (!["network", "container"].includes(input.kind) || !isDockerId(input.id)) fail("support_resource_docker_inspect_invalid");
      return inspectBySelector(dockerClient, input.kind, input.id);
    },
    inspectImage: async (input) => {
      assertOperation(input, ["imageId", "timeoutMs"]);
      assertTimeout(input.timeoutMs);
      if (input.imageId !== imageId) fail("support_resource_docker_image_invalid");
      try {
        const inspected = await runDocker(dockerClient, ["image", "inspect", imageId]);
        const rows = parseInspectArray(inspected);
        if (rows.length !== 1 || typeof rows[0].Id !== "string") fail("support_resource_docker_image_invalid");
        return Object.freeze({ present: rows[0].Id === imageId, id: rows[0].Id });
      } catch (error) {
        if (isExactImageAbsent(error, imageId)) return Object.freeze({ present: false, id: "" });
        fail("support_resource_docker_image_invalid");
      }
    },
    listNetworkIpam: async (input) => {
      assertOperation(input, ["timeoutMs"]);
      assertTimeout(input.timeoutMs);
      if (!ipamSnapshotPromise) {
        ipamSnapshotPromise = inspectNetworkIpam(dockerClient).then((snapshot) => {
          try { networkAddresses = createLabExecutorV2NetworkAddressPlan({ runId: plan.runId, dockerNetworkInventory: snapshot }); }
          catch { fail("support_resource_docker_ipam_invalid"); }
          return snapshot;
        });
      }
      return ipamSnapshotPromise;
    },
    createSentinel: async (input) => {
      assertOperation(input, ["name", "labelName", "labelValue", "timeoutMs", "signal"]);
      assertTimeout(input.timeoutMs);
      requireNetworkAddresses(networkAddresses);
      const name = `public-audit-v2-cleanup-sentinel-${plan.runId}`;
      if (input.name !== name || input.labelName !== SENTINEL_LABEL || input.labelValue !== SENTINEL_VALUE) fail("support_resource_docker_create_invalid");
      return createResource(dockerClient, ["network", "create", "--driver=bridge", "--internal", `--label=${SENTINEL_LABEL}=${SENTINEL_VALUE}`, name], input.signal);
    },
    createNetwork: async (input) => {
      assertOperation(input, ["name", "args", "timeoutMs", "signal"]);
      assertTimeout(input.timeoutMs);
      const expectedNetworkArgs = createLabExecutorV2NetworkArguments({ networkPlan: plan, networkAddresses: requireNetworkAddresses(networkAddresses) });
      const expected = expectedNetworkArgs.networks.find(({ name }) => name === input.name);
      if (!expected || !isDeepStrictEqual(input.args, expected.args)) fail("support_resource_docker_create_invalid");
      return createResource(dockerClient, input.args, input.signal);
    },
    createContainer: async (input) => {
      assertOperation(input, ["role", "name", "args", "timeoutMs", "signal"]);
      assertTimeout(input.timeoutMs);
      if (!CONTAINER_ROLES.includes(input.role) || input.name !== plan.names[input.role]) fail("support_resource_docker_create_invalid");
      validateContainerArgs(input.role, input.args, { plan, networkAddresses: requireNetworkAddresses(networkAddresses), imageId });
      return createResource(dockerClient, input.args, input.signal);
    },
  });
  return Object.freeze({ operations, cleanupContext });
}

async function inspectNetworkIpam(dockerClient) {
  let rows;
  try {
    rows = parseJsonLines(await runDocker(dockerClient, ["network", "ls", "--no-trunc", "--format", "{{json .}}"]), MAX_NETWORKS);
  } catch { fail("support_resource_docker_ipam_invalid"); }
  if (rows.length > MAX_NETWORKS) fail("support_resource_docker_ipam_invalid");
  const ids = rows.map((row) => row?.ID);
  if (ids.some((id) => !isDockerId(id)) || new Set(ids).size !== ids.length) fail("support_resource_docker_ipam_invalid");
  const listedById = new Map(rows.map((row) => [row.ID, row]));

  const inspectedRows = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    let inspected;
    try { inspected = parseInspectArray(await runDocker(dockerClient, ["network", "inspect", ...batch])); }
    catch { fail("support_resource_docker_ipam_invalid"); }
    if (inspected.length !== batch.length) fail("support_resource_docker_ipam_invalid");
    inspectedRows.push(...inspected);
  }
  const seen = new Set();
  return inspectedRows.map((raw) => {
    const listed = isRecord(raw) ? listedById.get(raw.Id) : undefined;
    if (!isRecord(raw) || !isDockerId(raw.Id) || seen.has(raw.Id) || !ids.includes(raw.Id) ||
        typeof raw.Name !== "string" || raw.Name.length < 1 || raw.Name.length > 255 || /[\0\r\n]/u.test(raw.Name) ||
        !isRecord(listed) || listed.Name !== raw.Name || typeof listed.Driver !== "string" ||
        listed.Driver !== raw.Driver || !isRecord(raw.IPAM)) fail("support_resource_docker_ipam_invalid");
    seen.add(raw.Id);
    const builtInWithoutIpam = raw.IPAM.Config === null &&
      (raw.Name === "host" && raw.Driver === "host" || raw.Name === "none" && raw.Driver === "null");
    if (!builtInWithoutIpam && (!Array.isArray(raw.IPAM.Config) || raw.IPAM.Config.length > 32)) fail("support_resource_docker_ipam_invalid");
    const subnets = builtInWithoutIpam ? [] : raw.IPAM.Config.map((entry) => entry?.Subnet);
    if (subnets.some((subnet) => typeof subnet !== "string")) fail("support_resource_docker_ipam_invalid");
    return Object.freeze({ id: raw.Id, name: raw.Name, subnets: Object.freeze(subnets) });
  });
}

function validateContainerArgs(role, args, configuration) {
  if (!Array.isArray(args) || args.length > 128 || args.some((arg) => typeof arg !== "string" || /\0/u.test(arg))) fail("support_resource_docker_create_invalid");
  let certificateDirectory = `/tmp/public-audit-v2-${configuration.plan.runId}/certificates`;
  let fixtureIdentity = { uid: 1001, gid: 1001 };
  if (role === "fixture") {
    const mount = args.find((arg) => arg.startsWith("type=bind,source="));
    const match = typeof mount === "string" && /^type=bind,source=(.+)\/leaf\.pem,target=\/run\/public-audit-lab\/leaf\.pem,readonly$/u.exec(mount);
    if (!match) fail("support_resource_docker_create_invalid");
    certificateDirectory = match[1];
    const userIndex = args.indexOf("--user");
    const user = userIndex >= 0 ? args[userIndex + 1] : "";
    const identity = /^(\d+):(\d+)$/u.exec(user);
    if (!identity) fail("support_resource_docker_create_invalid");
    fixtureIdentity = { uid: Number(identity[1]), gid: Number(identity[2]) };
  }
  let expected;
  try {
    expected = createLabExecutorV2SupportCreateArguments({
      networkPlan: configuration.plan,
      networkAddresses: configuration.networkAddresses,
      imageId: configuration.imageId,
      certificateDirectory,
      fixtureIdentity,
    })[role].args;
  } catch { fail("support_resource_docker_create_invalid"); }
  if (!isDeepStrictEqual(args, expected)) fail("support_resource_docker_create_invalid");
}

function projectRunRow(row, kind) {
  if (!isRecord(row)) fail("support_resource_docker_inventory_invalid");
  const id = row.ID;
  const name = kind === "container" ? row.Names : row.Name;
  const labels = parseLabels(row.Labels);
  const role = labels[ROLE_LABEL];
  const roles = kind === "container" ? CONTAINER_ROLES : NETWORK_ROLES;
  if (!isDockerId(id) || typeof name !== "string" || !roles.includes(role) || labels[RUN_LABEL] === undefined) fail("support_resource_docker_inventory_invalid");
  return Object.freeze({ id, name, role });
}

async function inspectBySelector(dockerClient, kind, selector) {
  const command = kind === "container" ? ["container", "inspect", selector] : ["network", "inspect", selector];
  let output;
  try { output = await runDocker(dockerClient, command); }
  catch (error) {
    if (isExactAbsent(error, kind, selector)) return Object.freeze({ absent: true });
    fail("support_resource_docker_inspect_failed");
  }
  const values = parseInspectArray(output);
  if (values.length !== 1) fail("support_resource_docker_inspect_invalid");
  return values[0];
}

async function createResource(dockerClient, args, signal) {
  try {
    const { stdout, stderr } = await dockerClient.run(args, { timeoutMs: TIMEOUT_MS, signal });
    if (stderr !== "") fail("support_resource_docker_create_output_invalid");
    const match = /^([0-9a-f]{64})\n?$/u.exec(stdout);
    if (!match) fail("support_resource_docker_create_output_invalid");
    return match[1];
  } catch (error) {
    if (isAdapterError(error)) throw error;
    fail("support_resource_docker_create_failed");
  }
}

async function runDocker(dockerClient, args) {
  try {
    const result = await dockerClient.run(args, { timeoutMs: TIMEOUT_MS });
    if (!isRecord(result) || typeof result.stdout !== "string" || typeof result.stderr !== "string" || result.stderr !== "" ||
        Buffer.byteLength(result.stdout, "utf8") + Buffer.byteLength(result.stderr, "utf8") > MAX_OUTPUT_BYTES) fail("support_resource_docker_command_failed");
    return result.stdout;
  } catch (error) {
    if (isAdapterError(error)) throw error;
    const safe = new Error("support_resource_docker_command_failed");
    if (Number.isSafeInteger(error?.dockerExitCode)) Object.defineProperty(safe, "dockerExitCode", { value: error.dockerExitCode });
    if (typeof error?.dockerStdout === "string" && error.dockerStdout.length <= MAX_OUTPUT_BYTES) Object.defineProperty(safe, "dockerStdout", { value: error.dockerStdout });
    if (typeof error?.dockerStderr === "string" && error.dockerStderr.length <= MAX_OUTPUT_BYTES) Object.defineProperty(safe, "dockerStderr", { value: error.dockerStderr });
    throw safe;
  }
}

function parseInspectArray(stdout) {
  let value;
  try { value = JSON.parse(stdout); } catch { fail("support_resource_docker_inspect_invalid"); }
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_NETWORKS || value.some((item) => !isRecord(item))) fail("support_resource_docker_inspect_invalid");
  return value;
}

function parseList(stdout, type, runId) {
  const rows = parseJsonLines(stdout, MAX_RUN_RESOURCES);
  return rows.map((row) => {
    const labels = parseLabels(row?.Labels);
    if (labels[RUN_LABEL] === runId) {
      if (type === "containers" && !CONTAINER_ROLES.includes(labels[ROLE_LABEL]) || type === "networks" && !NETWORK_ROLES.includes(labels[ROLE_LABEL])) {
        fail("support_resource_docker_inventory_invalid");
      }
    }
    if (labels[RUN_LABEL] !== runId) fail("support_resource_docker_inventory_invalid");
    return row;
  });
}

function parseJsonLines(stdout, maxRows) {
  if (typeof stdout !== "string" || Buffer.byteLength(stdout, "utf8") > MAX_OUTPUT_BYTES) fail("support_resource_docker_output_invalid");
  if (stdout === "") return [];
  const lines = stdout.replace(/\n$/u, "").split("\n");
  if (lines.length > maxRows || lines.some((line) => line.length === 0)) fail("support_resource_docker_output_invalid");
  return lines.map((line) => {
    try {
      const value = JSON.parse(line);
      if (!isRecord(value)) fail("support_resource_docker_output_invalid");
      return value;
    } catch { fail("support_resource_docker_output_invalid"); }
  });
}

function parseLabels(value) {
  if (typeof value !== "string") fail("support_resource_docker_inventory_invalid");
  const labels = {};
  for (const item of value.split(",")) {
    const separator = item.indexOf("=");
    if (separator <= 0) continue;
    const key = item.slice(0, separator);
    if (key === RUN_LABEL || key === ROLE_LABEL) labels[key] = item.slice(separator + 1);
  }
  return labels;
}

function isExactAbsent(error, kind, selector) {
  if (error?.dockerExitCode !== 1 || error?.dockerStdout !== "[]\n") return false;
  const stderr = error.dockerStderr;
  const candidates = kind === "container"
    ? [`Error response from daemon: No such container: ${selector}`, `Error: No such object: ${selector}`]
    : [`Error response from daemon: network ${selector} not found`, `Error response from daemon: No such network: ${selector}`, `Error: No such object: ${selector}`];
  return candidates.some((candidate) => stderr === candidate || stderr === `${candidate}\n`);
}

function isExactImageAbsent(error, imageId) {
  if (error?.dockerExitCode !== 1 || error?.dockerStdout !== "[]\n") return false;
  const candidates = [`Error response from daemon: No such image: ${imageId}`, `Error: No such image: ${imageId}`, `Error: No such object: ${imageId}`];
  return candidates.some((candidate) => error.dockerStderr === candidate || error.dockerStderr === `${candidate}\n`);
}

function assertCanonical(kind, name, role, plan) {
  if (role === "sentinel") {
    if (kind !== "network" || name !== `public-audit-v2-cleanup-sentinel-${plan.runId}`) fail("support_resource_docker_canonical_invalid");
    return;
  }
  const expectedKind = role === "fixture-network" || role === "browser-network" ? "network" : "container";
  const nameKey = role === "fixture-network" ? "fixtureNetwork" : role === "browser-network" ? "browserNetwork" : role;
  if (![...NETWORK_ROLES, ...CONTAINER_ROLES].includes(role) || kind !== expectedKind || name !== plan.names[nameKey]) {
    fail("support_resource_docker_canonical_invalid");
  }
}

function validateAdapterInput({ plan, imageId, dockerClient }) {
  if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId) ||
      !isDeepStrictEqual(plan, createLabExecutorV2NetworkPlan({ runId: plan.runId })) ||
      typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId) || !isRecord(dockerClient) || typeof dockerClient.run !== "function") {
    fail("support_resource_docker_input_invalid");
  }
}

function requireNetworkAddresses(value) {
  if (!value) fail("support_resource_docker_ipam_not_observed");
  return value;
}

function assertOperation(input, keys) {
  if (!isRecord(input) || !sameStrings(Object.keys(input).sort(), [...keys].sort())) fail("support_resource_docker_operation_invalid");
  assertTimeout(input.timeoutMs);
}

function assertTimeout(value) {
  if (value !== TIMEOUT_MS) fail("support_resource_docker_timeout_invalid");
}

function assertRun(value, expectedRunId) {
  if (value !== expectedRunId) fail("support_resource_docker_run_id_invalid");
}

function isDockerId(value) {
  return typeof value === "string" && DOCKER_ID_PATTERN.test(value);
}

function isAdapterError(error) {
  return error instanceof Error && /^support_resource_docker_[a-z_]+$/u.test(error.message);
}

function sameStrings(actual, expected) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail(code) {
  throw new Error(code);
}
