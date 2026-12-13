import { isIPv4 } from "node:net";
import { isAbsolute, normalize } from "node:path";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { validateLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const IMAGE_REPOSITORY = "desarrolloseguro-public-audit-executor-v2";
const CERTIFICATE_TARGET = "/run/public-audit-lab/fixture-ca.pem";
const ENTRYPOINT = "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js";
const EXECUTOR_ROLE = "public-audit-executor-v2";
const CONTAINER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const ALLOWED_INPUT_KEYS = Object.freeze(["runId", "image", "imageId", "browserNetwork", "certificatePath", "hostname", "networkAddresses"]);

/** Returns the fixed argv to create, but not start, one run-owned executor container. */
export function createLabExecutorV2DockerCreateArguments(input) {
  const configuration = validateInput(input);
  const containerName = `public-audit-executor-v2-${configuration.runId}`;

  return [
    "create", "--interactive", "--pull=never",
    "--name", containerName,
    "--label", `org.desarrolloseguro.lab.run=${configuration.runId}`,
    "--label", "org.desarrolloseguro.lab.role=public-audit-executor-v2",
    "--network", configuration.browserNetwork,
    "--ip", configuration.executorIp,
    "--read-only", "--user", "1001:1001", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "128",
    "--memory", "1024m", "--memory-swap", "1024m", "--cpus", "1",
    "--shm-size", "128m", "--log-driver", "none",
    "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=64m,uid=1001,gid=1001,mode=0700",
    "--mount", `type=bind,source=${configuration.certificatePath},target=${CERTIFICATE_TARGET},readonly`,
    "--env", `DS_LAB_RUN_ID=${configuration.runId}`,
    "--env", `DS_LAB_CAPTURE_HOSTNAME=${configuration.hostname}`,
    configuration.imageId,
    ENTRYPOINT,
  ];
}

/** Starts only an executor whose complete pre-start container inspection passed. */
export function createLabExecutorV2DockerStartArguments(inspection) {
  const executorId = validatePreStartInspection(inspection);
  return ["start", "--attach", "--interactive", executorId];
}

function validatePreStartInspection(inspection) {
  if (!isRecord(inspection) || inspection.valid !== true || inspection.phase !== "pre-start-composite" ||
      typeof inspection.runId !== "string" || !RUN_ID_PATTERN.test(inspection.runId) ||
      !sameStrings(Object.keys(inspection).sort(), ["containers", "executor", "networkAddresses", "networkInspection", "phase", "runId", "valid"])) {
    throw new Error("lab_executor_v2_docker_start_plan_invalid");
  }
  try { validateLabExecutorV2NetworkAddressPlan({ runId: inspection.runId, networkAddresses: inspection.networkAddresses }); } catch { failStart(); }
  const expectedPlan = createLabExecutorV2NetworkPlan({ runId: inspection.runId });
  const expectedNetworks = new Map(expectedPlan.networks.map((network) => [network.name, network]));
  const networkInspection = inspection.networkInspection;
  if (!isRecord(networkInspection) || networkInspection.valid !== true ||
      !sameStrings(Object.keys(networkInspection).sort(), ["networks", "valid"]) || !Array.isArray(networkInspection.networks) ||
      networkInspection.networks.length !== expectedNetworks.size) failStart();
  const networks = new Map();
  for (const network of networkInspection.networks) {
    const expected = expectedNetworks.get(network?.name);
    const plannedAddresses = network?.name === expectedPlan.names.fixtureNetwork
      ? inspection.networkAddresses.fixtureNetwork
      : inspection.networkAddresses.browserNetwork;
    if (!expected || networks.has(network.name) || !isRecord(network) || !sameStrings(Object.keys(network).sort(), [
      "driver", "enableIPv6", "gateway", "id", "internal", "name", "peers", "status", "subnet",
    ]) || !CONTAINER_ID_PATTERN.test(network.id) || network.driver !== "bridge" || network.internal !== true ||
        network.enableIPv6 !== false || !isPrivateIPv4(network.gateway) || !isPrivateSubnet(network.subnet) ||
        network.gateway !== plannedAddresses.gateway || network.subnet !== plannedAddresses.subnet ||
        !isValidNetworkStatus(network.status) || !Array.isArray(network.peers)) failStart();
    const expectedPeers = expected.members.filter(({ role }) => role !== EXECUTOR_ROLE).map(({ name }) => name).sort();
    if (network.peers.length !== expectedPeers.length) failStart();
    const peers = new Map();
    for (const peer of network.peers) {
      const member = expected.members.find(({ name }) => name === peer?.name);
      if (!isRecord(peer) || !sameStrings(Object.keys(peer).sort(), ["containerId", "endpointId", "ipv4Address", "macAddress", "name"]) ||
          !expectedPeers.includes(peer.name) || !CONTAINER_ID_PATTERN.test(peer.containerId) || !CONTAINER_ID_PATTERN.test(peer.endpointId) ||
          !isPrivateIPv4(peer.ipv4Address) || !isLocallyAdministeredUnicastMac(peer.macAddress) || peers.has(peer.name) ||
          !member || peer.ipv4Address !== plannedIpForMember(member.role, plannedAddresses)) failStart();
      peers.set(peer.name, peer);
    }
    if (!sameStrings([...peers.keys()].sort(), expectedPeers)) failStart();
    networks.set(network.name, { ...network, peers });
  }
  if (!sameStrings([...networks.keys()].sort(), [...expectedNetworks.keys()].sort())) failStart();

  if (!Array.isArray(inspection.containers) || inspection.containers.length !== 2) failStart();
  const containers = new Map();
  for (const container of inspection.containers) {
    if (!isRecord(container) || containers.has(container.role) || !CONTAINER_ID_PATTERN.test(container.id) ||
        typeof container.imageId !== "string" || !IMAGE_ID_PATTERN.test(container.imageId) || container.state !== "running" ||
        container.publishedPorts !== false || container.hardeningVerified !== true || container.mountsVerified !== true ||
        container.environmentVerified !== true || !Array.isArray(container.networks)) failStart();
    containers.set(container.role, container);
  }
  if (!sameStrings([...containers.keys()].sort(), ["fixture", "proxy"])) failStart();
  const containerIds = new Set();
  const endpointIds = new Set();
  const ipAddresses = new Map();
  for (const role of ["fixture", "proxy"]) {
    const expectedContainer = expectedPlan.containers.find(({ role: expectedRole }) => expectedRole === role);
    const container = containers.get(role);
    if (!isRecord(container) || !sameStrings(Object.keys(container).sort(), [
      "commandVerified", "environmentVerified", "hardeningVerified", "id", "imageId", "mountsVerified", "name", "networks", "publishedPorts", "role", "state",
    ]) || container.name !== expectedContainer.name || container.networks.length !== expectedContainer.networks.length ||
        container.commandVerified !== true || containerIds.has(container.id)) failStart();
    containerIds.add(container.id);
    for (const expectedMembership of expectedContainer.networks) {
      const observed = container.networks.find((network) => isRecord(network) && network.name === expectedMembership.name);
      const network = networks.get(expectedMembership.name);
      const peer = network?.peers.get(expectedContainer.name);
      if (!observed || !isRecord(observed) || !sameStrings(Object.keys(observed).sort(), [
        "aliases", "endpointId", "ipAddress", "macAddress", "name", "networkId",
      ]) || observed.networkId !== network?.id || observed.endpointId !== peer?.endpointId ||
          observed.ipAddress !== peer?.ipv4Address || observed.macAddress !== peer?.macAddress || peer?.containerId !== container.id ||
          !Array.isArray(observed.aliases) || !sameStrings([...observed.aliases].sort(), [...expectedMembership.aliases].sort()) ||
          endpointIds.has(observed.endpointId)) failStart();
      endpointIds.add(observed.endpointId);
      const addresses = ipAddresses.get(expectedMembership.name) ?? new Set();
      if (addresses.has(observed.ipAddress)) failStart();
      addresses.add(observed.ipAddress);
      ipAddresses.set(expectedMembership.name, addresses);
    }
  }

  const executor = inspection.executor;
  const expectedExecutor = expectedPlan.containers.find(({ role }) => role === EXECUTOR_ROLE);
  const expectedNetworkNames = expectedExecutor.networks.map(({ name }) => name);
  if (!isRecord(executor) || !sameStrings(Object.keys(executor).sort(), [
    "commandVerified", "endpointAttached", "environmentVerified", "hardeningVerified", "id", "imageId", "mountsVerified", "name", "networkNames",
    "publishedPorts", "role", "state",
  ]) || executor.role !== EXECUTOR_ROLE || executor.name !== expectedExecutor.name || executor.state !== "created" || executor.endpointAttached !== false ||
      !CONTAINER_ID_PATTERN.test(executor.id) || typeof executor.imageId !== "string" || !IMAGE_ID_PATTERN.test(executor.imageId) ||
      executor.publishedPorts !== false || executor.hardeningVerified !== true || executor.mountsVerified !== true ||
      executor.environmentVerified !== true || executor.commandVerified !== true || containerIds.has(executor.id) ||
      !sameStrings(executor.networkNames, expectedNetworkNames)) failStart();
  if (networks.get(expectedNetworkNames[0]).peers.has(expectedExecutor.name)) failStart();
  return executor.id;
}

function plannedIpForMember(role, plannedAddresses) {
  if (role === "fixture") return plannedAddresses.fixtureIp;
  if (role === "proxy") return plannedAddresses.proxyIp;
  if (role === EXECUTOR_ROLE) return plannedAddresses.executorIp;
  failStart();
}

function isValidNetworkStatus(status) {
  return status === null || isRecord(status) && sameStrings(Object.keys(status).sort(), ["dynamicIpsAvailable", "ipsInUse"]) &&
    Number.isSafeInteger(status.dynamicIpsAvailable) && status.dynamicIpsAvailable >= 0 &&
    Number.isSafeInteger(status.ipsInUse) && status.ipsInUse >= 0;
}

function isPrivateIPv4(value) {
  if (!isIPv4(value)) return false;
  const [first, second] = value.split(".").map(Number);
  return first === 10 || first === 172 && second >= 16 && second <= 31 || first === 192 && second === 168;
}

function isPrivateSubnet(value) {
  return typeof value === "string" && /^\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}$/u.test(value) && isPrivateIPv4(value.split("/")[0]);
}

function isLocallyAdministeredUnicastMac(value) {
  if (typeof value !== "string" || !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/u.test(value)) return false;
  const firstOctet = Number.parseInt(value.slice(0, 2), 16);
  return (firstOctet & 1) === 0 && (firstOctet & 2) === 2;
}

function failStart() {
  throw new Error("lab_executor_v2_docker_start_plan_invalid");
}

function validateInput(input) {
  if (!isRecord(input) || !sameStrings(Object.keys(input).sort(), [...ALLOWED_INPUT_KEYS].sort())) fail();
  const { runId, image, imageId, browserNetwork, certificatePath, hostname, networkAddresses } = input;
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId) ||
      image !== `${IMAGE_REPOSITORY}:${runId}` ||
      typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId) ||
      browserNetwork !== `public-audit-v2-browser-${runId}` ||
      hostname !== `scan-${runId}.example.net` ||
      typeof certificatePath !== "string" || !isAbsolute(certificatePath) || normalize(certificatePath) !== certificatePath ||
      /[\0\r\n,\\:]/u.test(certificatePath) || certificatePath === "/") fail();
  try { validateLabExecutorV2NetworkAddressPlan({ runId, networkAddresses }); } catch { fail(); }

  return { runId, image, imageId, browserNetwork, certificatePath, hostname, executorIp: networkAddresses.browserNetwork.executorIp, networkAddresses };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sameStrings(actual, expected) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function fail() {
  throw new Error("lab_executor_v2_docker_plan_invalid");
}
