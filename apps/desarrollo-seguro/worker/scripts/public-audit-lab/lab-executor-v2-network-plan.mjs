import { isDeepStrictEqual } from "node:util";
import { validateLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const FIXTURE_ALIAS = "public-audit-v2-fixture";
const PROXY_ALIAS = "public-capture-proxy";
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const ENDPOINT_KEYS = Object.freeze(["EndpointID", "IPv4Address", "IPv6Address", "MacAddress", "Name"]);
const NETWORK_KEYS = Object.freeze([
  "Attachable", "ConfigFrom", "ConfigOnly", "Containers", "Created", "Driver", "EnableIPv4", "EnableIPv6", "Id", "Ingress",
  "Internal", "IPAM", "Labels", "Name", "Options", "Scope",
]);
const DEFAULT_DOCKER_NETWORK_OPTIONS = Object.freeze({
  "com.docker.network.enable_ipv4": "true",
  "com.docker.network.enable_ipv6": "false",
});

/** Returns the closed, run-scoped V2 network and resource topology. */
export function createLabExecutorV2NetworkPlan({ runId }) {
  const id = normalizeRunId(runId);
  const names = {
    fixtureNetwork: `public-audit-v2-fixture-${id}`,
    browserNetwork: `public-audit-v2-browser-${id}`,
    fixture: `public-audit-v2-fixture-${id}`,
    executor: `public-audit-executor-v2-${id}`,
    proxy: `public-audit-v2-proxy-${id}`,
  };
  const labelsFor = (role) => ({ [RUN_LABEL]: id, [ROLE_LABEL]: role });
  const member = (name, role, aliases = []) => ({ name, role, aliases });
  const fixture = member(names.fixture, "fixture", [FIXTURE_ALIAS]);
  const executor = member(names.executor, "public-audit-executor-v2");
  const proxy = member(names.proxy, "proxy", [PROXY_ALIAS]);
  const network = (name, role, members) => ({ name, internal: true, labels: labelsFor(role), members });
  const container = (name, role, networks) => ({
    name,
    role,
    labels: labelsFor(role),
    networks,
  });

  return {
    runId: id,
    names,
    networks: [
      network(names.fixtureNetwork, "fixture-network", [fixture, proxy]),
      network(names.browserNetwork, "browser-network", [executor, proxy]),
    ],
    containers: [
      container(names.fixture, "fixture", [{ name: names.fixtureNetwork, aliases: [FIXTURE_ALIAS] }]),
      container(names.executor, "public-audit-executor-v2", [{ name: names.browserNetwork, aliases: [] }]),
      container(names.proxy, "proxy", [
        { name: names.fixtureNetwork, aliases: [] },
        { name: names.browserNetwork, aliases: [PROXY_ALIAS] },
      ]),
    ],
    allowedTunnel: {
      hostname: `scan-${id}.example.net`,
      scheme: "https",
      port: 443,
      fixtureAlias: FIXTURE_ALIAS,
      fixturePort: 8443,
    },
  };
}

/** Normalizes raw `docker network inspect` objects; alias validation belongs to container inspect. */
export function verifyLabExecutorV2NetworkInspection(plan, rawNetworks, networkAddresses) {
  return normalizeLabExecutorV2NetworkInspection(plan, rawNetworks, "all", networkAddresses);
}

/** Validates the network snapshot before the created executor is connected. */
export function verifyLabExecutorV2PreStartNetworkInspection(plan, rawNetworks, networkAddresses) {
  return normalizeLabExecutorV2NetworkInspection(plan, rawNetworks, "executor-not-connected", networkAddresses);
}

/** Validates the fixture-ready snapshot before the proxy is connected to browser-network. */
export function verifyLabExecutorV2FixtureReadyNetworkInspection(plan, rawNetworks, networkAddresses) {
  const result = normalizeLabExecutorV2NetworkInspection(plan, rawNetworks, "fixture-ready", networkAddresses);
  return {
    valid: true,
    networks: result.networks.map(({ id, name, driver, internal, enableIPv6, subnet, gateway, peers }) => ({
      id, name, driver, internal, enableIPv6, subnet, gateway, peers,
    })),
  };
}

/** Validates the two empty networks before either support container is started. */
export function verifyLabExecutorV2SupportCreatedNetworkInspection(plan, rawNetworks, networkAddresses) {
  if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId)) failInspection();
  const expectedPlan = createLabExecutorV2NetworkPlan({ runId: plan.runId });
  if (!isDeepStrictEqual(plan, expectedPlan) || !Array.isArray(rawNetworks) || rawNetworks.length !== expectedPlan.networks.length) failInspection();
  validateNetworkAddressPlan(expectedPlan, networkAddresses);

  const expectedNetworks = expectedPlan.networks.map((network) => ({ ...network, members: [] }));
  const expectedByName = new Map(expectedNetworks.map((network) => [network.name, network]));
  const shared = { containerIdsByName: new Map(), containerNamesById: new Map(), endpointIds: new Set() };
  const normalizedByName = new Map();
  const networkIds = new Set();
  for (const raw of rawNetworks) {
    const expected = expectedByName.get(raw?.Name);
    if (!expected || normalizedByName.has(raw.Name)) failInspection();
    const normalized = normalizeRawNetwork(
      raw,
      expected,
      shared,
      networkAddressForName(expected.name, expectedPlan, networkAddresses),
    );
    if (networkIds.has(normalized.id)) failInspection();
    networkIds.add(normalized.id);
    normalizedByName.set(raw.Name, normalized);
  }

  const networks = expectedNetworks.map(({ name }) => normalizedByName.get(name));
  if (networks.some((network) => !network)) failInspection();
  if (networks[0].range.start <= networks[1].range.end && networks[1].range.start <= networks[0].range.end) failInspection();
  return {
    valid: true,
    networks: networks.map(({ id, name, driver, internal, enableIPv6, subnet, gateway, peers }) => ({
      id, name, driver, internal, enableIPv6, subnet, gateway, peers,
    })),
  };
}

/** Validates one empty, run-owned support network after an ambiguous create. */
export function verifyLabExecutorV2SupportNetworkResourceInspection(input = {}) {
  try {
    if (!isRecord(input) || !isDeepStrictEqual(Object.keys(input).sort(), ["networkAddresses", "plan", "rawInspection", "role"].sort())) failInspection();
    const { plan, networkAddresses, role, rawInspection } = input;
    if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId) ||
        !isDeepStrictEqual(plan, createLabExecutorV2NetworkPlan({ runId: plan.runId })) ||
        !["fixture-network", "browser-network"].includes(role) || !isRecord(rawInspection)) failInspection();
    validateNetworkAddressPlan(plan, networkAddresses);
    const expected = plan.networks.find(({ labels }) => labels[ROLE_LABEL] === role);
    if (!expected) failInspection();
    const plannedAddresses = networkAddressForName(expected.name, plan, networkAddresses);
    const normalized = normalizeRawNetwork(
      rawInspection,
      { ...expected, members: [] },
      { containerIdsByName: new Map(), containerNamesById: new Map(), endpointIds: new Set() },
      plannedAddresses,
    );
    return Object.freeze({
      valid: true,
      runId: plan.runId,
      resourceType: "network",
      role,
      id: normalized.id,
      name: normalized.name,
      driver: normalized.driver,
      scope: "local",
      internal: normalized.internal,
      enableIPv6: normalized.enableIPv6,
      subnet: normalized.subnet,
      gateway: normalized.gateway,
      containerIds: Object.freeze([]),
      status: normalized.status === null ? null : Object.freeze({ ...normalized.status }),
    });
  } catch {
    throw new Error("lab_executor_v2_network_resource_inspection_invalid");
  }
}

function normalizeLabExecutorV2NetworkInspection(plan, rawNetworks, topology, networkAddresses) {
  if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId)) failInspection();
  const expectedPlan = createLabExecutorV2NetworkPlan({ runId: plan.runId });
  if (!isDeepStrictEqual(plan, expectedPlan)) failInspection();
  validateNetworkAddressPlan(expectedPlan, networkAddresses);
  if (!Array.isArray(rawNetworks) || rawNetworks.length !== expectedPlan.networks.length) failInspection();

  const expectedNetworks = topology === "executor-not-connected"
    ? expectedPlan.networks.map((network) => ({
      ...network,
      members: network.members.filter(({ role }) => role !== "public-audit-executor-v2"),
    }))
    : topology === "fixture-ready"
      ? expectedPlan.networks.map((network) => ({
        ...network,
        members: network.name === expectedPlan.names.fixtureNetwork
          ? network.members.filter(({ role }) => role === "fixture" || role === "proxy")
          : [],
      }))
      : topology === "all" ? expectedPlan.networks : failInspection();
  const expectedByName = new Map(expectedNetworks.map((network) => [network.name, network]));
  const seenNetworkIds = new Set();
  const containerIdsByName = new Map();
  const containerNamesById = new Map();
  const endpointIds = new Set();
  const normalizedByName = new Map();
  for (const raw of rawNetworks) {
    if (!isRecord(raw) || !expectedByName.has(raw.Name) || normalizedByName.has(raw.Name)) failInspection();
    const expected = expectedByName.get(raw.Name);
    const normalized = normalizeRawNetwork(raw, expected, { containerIdsByName, containerNamesById, endpointIds }, networkAddressForName(expected.name, expectedPlan, networkAddresses));
    if (seenNetworkIds.has(raw.Id)) failInspection();
    seenNetworkIds.add(raw.Id);
    normalizedByName.set(raw.Name, normalized);
  }

  const networks = expectedPlan.networks.map(({ name }) => normalizedByName.get(name));
  if (networks.some((network) => !network)) failInspection();
  if (networks[0].range.start <= networks[1].range.end && networks[1].range.start <= networks[0].range.end) failInspection();

  return {
    valid: true,
    networks: networks.map(({ id, name, driver, internal, enableIPv6, subnet, gateway, peers, status }) => ({
      id, name, driver, internal, enableIPv6, subnet, gateway, peers, status,
    })),
  };
}

function normalizeRawNetwork(raw, expected, shared, plannedAddresses) {
  const allowedNetworkKeys = Object.hasOwn(raw, "Status") ? [...NETWORK_KEYS, "Status"] : NETWORK_KEYS;
  if (!hasExactKeys(raw, allowedNetworkKeys) || !DOCKER_ID_PATTERN.test(raw.Id) || typeof raw.Created !== "string" ||
      !Number.isFinite(Date.parse(raw.Created)) || raw.Name !== expected.name || raw.Scope !== "local" || raw.Driver !== "bridge" ||
      raw.EnableIPv4 !== true || raw.EnableIPv6 !== false || raw.Internal !== true || raw.Attachable !== false || raw.Ingress !== false || raw.ConfigOnly !== false ||
      !isRecord(raw.ConfigFrom) || !hasExactKeys(raw.ConfigFrom, ["Network"]) || raw.ConfigFrom.Network !== "" ||
      !isSupportedNetworkOptions(raw.Options) || !isDeepStrictEqual(raw.Labels, expected.labels)) failInspection();
  if (!isRecord(raw.IPAM) || !hasExactKeys(raw.IPAM, ["Driver", "Options", "Config"]) || raw.IPAM.Driver !== "default" ||
      !isEmptyOptions(raw.IPAM.Options) || !Array.isArray(raw.IPAM.Config) || raw.IPAM.Config.length !== 1) failInspection();

  const config = raw.IPAM.Config[0];
  if (!isRecord(config) || !hasExactKeys(config, ["Subnet", "Gateway"])) failInspection();
  const subnet = parseIpv4Cidr(config.Subnet);
  const gateway = parseIpv4(config.Gateway);
  if (subnet.address !== subnet.network || !isUsableHost(gateway, subnet) || config.Subnet !== plannedAddresses.subnet ||
      config.Gateway !== plannedAddresses.gateway) failInspection();
  const status = Object.hasOwn(raw, "Status") ? normalizeNetworkStatus(raw.Status, config.Subnet, subnet, expected.members.length) : null;

  const expectedMembers = expected.members.map(({ name }) => name).sort();
  // Docker keys the Containers map by ID; validate the exact endpoint names separately below.
  if (!isRecord(raw.Containers) || Object.keys(raw.Containers).length !== expectedMembers.length) failInspection();
  const peers = [];
  const actualNames = [];
  const addresses = new Set();
  for (const [containerId, endpoint] of Object.entries(raw.Containers)) {
    if (!DOCKER_ID_PATTERN.test(containerId) || !isRecord(endpoint) || !hasExactKeys(endpoint, ENDPOINT_KEYS) ||
        !DOCKER_ID_PATTERN.test(endpoint.EndpointID) || !isLocallyAdministeredUnicastMac(endpoint.MacAddress) ||
        endpoint.IPv6Address !== "" || !expectedMembers.includes(endpoint.Name)) failInspection();
    actualNames.push(endpoint.Name);
    const priorContainerId = shared.containerIdsByName.get(endpoint.Name);
    const priorContainerName = shared.containerNamesById.get(containerId);
    if ((priorContainerId && priorContainerId !== containerId) ||
        (priorContainerName && priorContainerName !== endpoint.Name) || shared.endpointIds.has(endpoint.EndpointID)) failInspection();
    shared.containerIdsByName.set(endpoint.Name, containerId);
    shared.containerNamesById.set(containerId, endpoint.Name);
    shared.endpointIds.add(endpoint.EndpointID);

    const address = parseIpv4Cidr(endpoint.IPv4Address);
    if (address.prefix !== subnet.prefix || address.network !== subnet.network || !isUsableHost(address.address, subnet) ||
        address.address === gateway || addresses.has(address.address.toString()) ||
        formatIpv4(address.address) !== plannedIpForMember(endpoint.Name, expected, plannedAddresses)) failInspection();
    addresses.add(address.address.toString());
    peers.push({ name: endpoint.Name, containerId, endpointId: endpoint.EndpointID, macAddress: endpoint.MacAddress, ipv4Address: formatIpv4(address.address) });
  }
  if (!sameStrings(actualNames.sort(), expectedMembers, false)) failInspection();
  peers.sort((left, right) => left.name.localeCompare(right.name));

  return {
    id: raw.Id,
    name: raw.Name,
    driver: raw.Driver,
    internal: raw.Internal,
    enableIPv6: raw.EnableIPv6,
    subnet: config.Subnet,
    gateway: config.Gateway,
    peers,
    status,
    range: subnet,
  };
}

function validateNetworkAddressPlan(plan, networkAddresses) {
  try {
    validateLabExecutorV2NetworkAddressPlan({ runId: plan.runId, networkAddresses });
  } catch { failInspection(); }
}

function networkAddressForName(name, plan, networkAddresses) {
  if (name === plan.names.fixtureNetwork) return networkAddresses.fixtureNetwork;
  if (name === plan.names.browserNetwork) return networkAddresses.browserNetwork;
  failInspection();
}

function plannedIpForMember(name, network, plannedAddresses) {
  const member = network.members.find(({ name: memberName }) => memberName === name);
  if (!member) failInspection();
  if (member.role === "fixture") return plannedAddresses.fixtureIp;
  if (member.role === "proxy") return plannedAddresses.proxyIp;
  if (member.role === "public-audit-executor-v2") return plannedAddresses.executorIp;
  failInspection();
}

function normalizeNetworkStatus(status, subnetCidr, subnet, expectedEndpointCount) {
  if (!isRecord(status) || !hasExactKeys(status, ["IPAM"]) || !isRecord(status.IPAM) ||
      !hasExactKeys(status.IPAM, ["Subnets"]) || !isRecord(status.IPAM.Subnets) ||
      !hasExactKeys(status.IPAM.Subnets, [subnetCidr])) failInspection();
  const counts = status.IPAM.Subnets[subnetCidr];
  if (!isRecord(counts) || !hasExactKeys(counts, ["DynamicIPsAvailable", "IPsInUse"]) ||
      !Number.isSafeInteger(counts.IPsInUse) || counts.IPsInUse < expectedEndpointCount ||
      !Number.isSafeInteger(counts.DynamicIPsAvailable) || counts.DynamicIPsAvailable < 0) failInspection();
  const subnetSize = Number(subnet.broadcast - subnet.network + 1n);
  if (counts.IPsInUse + counts.DynamicIPsAvailable !== subnetSize) failInspection();
  return { ipsInUse: counts.IPsInUse, dynamicIpsAvailable: counts.DynamicIPsAvailable };
}

function parseIpv4Cidr(value) {
  if (typeof value !== "string") failInspection();
  const parts = value.split("/");
  if (parts.length !== 2 || !/^(?:[1-9]|[12][0-9]|30)$/u.test(parts[1])) failInspection();
  const address = parseIpv4(parts[0]);
  const prefix = Number(parts[1]);
  const size = 1n << BigInt(32 - prefix);
  const network = (address / size) * size;
  const broadcast = network + size - 1n;
  return { address, prefix, network, broadcast };
}

function parseIpv4(value) {
  if (typeof value !== "string") failInspection();
  const octets = value.split(".");
  if (octets.length !== 4 || octets.some((octet) => !/^(?:0|[1-9][0-9]{0,2})$/u.test(octet) || Number(octet) > 255)) failInspection();
  return octets.reduce((result, octet) => (result << 8n) | BigInt(Number(octet)), 0n);
}

function formatIpv4(address) {
  return [24n, 16n, 8n, 0n].map((shift) => Number((address >> shift) & 255n)).join(".");
}

function isUsableHost(address, subnet) {
  return address > subnet.network && address < subnet.broadcast;
}

function isLocallyAdministeredUnicastMac(value) {
  if (typeof value !== "string" || !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/u.test(value)) return false;
  const firstOctet = Number.parseInt(value.slice(0, 2), 16);
  return (firstOctet & 1) === 0 && (firstOctet & 2) === 2;
}

function isEmptyOptions(value) {
  return value === null || isRecord(value) && Object.keys(value).length === 0;
}

function isSupportedNetworkOptions(value) {
  return isEmptyOptions(value) || isDeepStrictEqual(value, DEFAULT_DOCKER_NETWORK_OPTIONS);
}

function hasExactKeys(record, keys) {
  return isRecord(record) && sameStrings(Object.keys(record).sort(), [...keys].sort(), true);
}

function sameStrings(actual, expected, sort = true) {
  const left = sort ? [...actual].sort() : [...actual];
  const right = sort ? [...expected].sort() : [...expected];
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function normalizeRunId(runId) {
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId)) {
    throw new Error("lab_executor_v2_network_plan_invalid");
  }
  return runId.toLowerCase();
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function failInspection() {
  throw new Error("lab_executor_v2_network_inspection_invalid");
}
