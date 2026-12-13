import { createChromiumSmokeNetworkAddresses } from "./chromium-smoke-v2/network-addresses.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const MAX_NETWORKS = 512;
const MAX_SUBNETS_PER_NETWORK = 32;

/** Allocates the executor V2 static addresses with the existing isolated smoke allocator. */
export function createLabExecutorV2NetworkAddressPlan({ runId, dockerNetworkInventory } = {}) {
  try {
    validateInputs(runId, dockerNetworkInventory);
    const allocatorInput = dockerNetworkInventory.map(({ subnets }) => ({
      IPAM: { Config: subnets.map((Subnet) => ({ Subnet })) },
    }));
    let allocated;
    try {
      allocated = createChromiumSmokeNetworkAddresses(allocatorInput, runId);
    } catch (error) {
      if (error?.message === "chromium_smoke_ipam_exhausted") {
        throw new Error("lab_executor_v2_network_address_space_exhausted", { cause: error });
      }
      throw new Error("lab_executor_v2_network_addresses_invalid", { cause: error });
    }

    const fixtureNetwork = {
      subnet: allocated.fixture.subnet,
      gateway: allocated.fixture.gateway,
      fixtureIp: allocated.fixture.fixtureAddress,
      proxyIp: allocated.fixture.proxy,
    };
    const browserNetwork = {
      subnet: allocated.browser.subnet,
      gateway: allocated.browser.gateway,
      proxyIp: allocated.browser.proxy,
      executorIp: allocated.browser.browserAddress,
    };
    validateAllocatedNetwork(fixtureNetwork, ["fixtureIp", "proxyIp"]);
    validateAllocatedNetwork(browserNetwork, ["proxyIp", "executorIp"]);
    if (rangesOverlap(parseCidr(fixtureNetwork.subnet), parseCidr(browserNetwork.subnet))) failInvalid();
    for (const { subnets } of dockerNetworkInventory) {
      for (const subnet of subnets) {
        const occupied = parseCidr(subnet);
        if (rangesOverlap(occupied, parseCidr(fixtureNetwork.subnet)) ||
            rangesOverlap(occupied, parseCidr(browserNetwork.subnet))) failInvalid();
      }
    }

    return Object.freeze({
      runId,
      fixtureNetwork: Object.freeze(fixtureNetwork),
      browserNetwork: Object.freeze(browserNetwork),
    });
  } catch (error) {
    if (error?.message === "lab_executor_v2_network_addresses_invalid" ||
        error?.message === "lab_executor_v2_network_address_space_exhausted") throw error;
    failInvalid();
  }
}

/** Validates the closed allocator output shape without access to Docker inventory. */
export function validateLabExecutorV2NetworkAddressPlan({ runId, networkAddresses } = {}) {
  try {
    if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId) || !isRecord(networkAddresses) ||
        !sameStrings(Object.keys(networkAddresses).sort(), ["browserNetwork", "fixtureNetwork", "runId"]) ||
        networkAddresses.runId !== runId) failInvalid();
    validateAllocatedNetwork(networkAddresses.fixtureNetwork, ["fixtureIp", "proxyIp"]);
    validateAllocatedNetwork(networkAddresses.browserNetwork, ["proxyIp", "executorIp"]);
    if (rangesOverlap(parseCidr(networkAddresses.fixtureNetwork.subnet), parseCidr(networkAddresses.browserNetwork.subnet))) failInvalid();
    return true;
  } catch { failInvalid(); }
}

function validateInputs(runId, inventory) {
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId) || !Array.isArray(inventory) || inventory.length > MAX_NETWORKS) failInvalid();
  const ids = new Set();
  const names = new Set();
  for (const network of inventory) {
    if (!isRecord(network) || !sameStrings(Object.keys(network).sort(), ["id", "name", "subnets"]) ||
        typeof network.id !== "string" || !DOCKER_ID_PATTERN.test(network.id) || ids.has(network.id) ||
        typeof network.name !== "string" || network.name.length < 1 || network.name.length > 255 ||
        /[\0\r\n]/u.test(network.name) || names.has(network.name) || !Array.isArray(network.subnets) ||
        network.subnets.length > MAX_SUBNETS_PER_NETWORK || network.subnets.some((subnet) => typeof subnet !== "string")) failInvalid();
    ids.add(network.id);
    names.add(network.name);
    for (const subnet of network.subnets) parseCidr(subnet);
  }
}

function validateAllocatedNetwork(network, resourceKeys) {
  const expectedKeys = resourceKeys.includes("fixtureIp")
    ? ["gateway", "subnet", "fixtureIp", "proxyIp"]
    : ["gateway", "subnet", "proxyIp", "executorIp"];
  if (!isRecord(network) || !sameStrings(Object.keys(network).sort(), [...expectedKeys].sort())) failInvalid();
  const subnet = parseCidr(network.subnet);
  const allocatorStart = parseIpv4("10.240.0.0");
  const allocatorEnd = parseIpv4("10.255.255.255");
  if (subnet.prefix !== 24 || subnet.start < allocatorStart || subnet.end > allocatorEnd ||
      network.subnet !== `${formatIpv4(subnet.start)}/24` || network.gateway !== formatIpv4(subnet.start + 1n)) failInvalid();
  const values = [network.gateway, ...resourceKeys.map((key) => network[key])];
  const seen = new Set();
  for (const value of values) {
    const address = parseIpv4(value);
    if (!isUsableHost(address, subnet) || seen.has(address.toString())) failInvalid();
    seen.add(address.toString());
  }
  const expectedOffsets = resourceKeys.includes("fixtureIp")
    ? { fixtureIp: 3n, proxyIp: 2n }
    : { proxyIp: 2n, executorIp: 3n };
  for (const [key, offset] of Object.entries(expectedOffsets)) {
    if (network[key] !== formatIpv4(subnet.start + offset)) failInvalid();
  }
}

function parseCidr(value) {
  if (typeof value !== "string") failInvalid();
  const parts = value.split("/");
  if (parts.length !== 2 || !/^(?:0|[1-9][0-9]?)$/u.test(parts[1])) failInvalid();
  const prefix = Number(parts[1]);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) failInvalid();
  const address = parseIpv4(parts[0]);
  const size = 1n << BigInt(32 - prefix);
  const start = (address / size) * size;
  if (address !== start) failInvalid();
  return { start, end: start + size - 1n, prefix };
}

function parseIpv4(value) {
  if (typeof value !== "string") failInvalid();
  const octets = value.split(".");
  if (octets.length !== 4 || octets.some((octet) => !/^(?:0|[1-9][0-9]{0,2})$/u.test(octet) || Number(octet) > 255)) failInvalid();
  return octets.reduce((result, octet) => (result << 8n) | BigInt(Number(octet)), 0n);
}

function formatIpv4(value) {
  return [24n, 16n, 8n, 0n].map((shift) => Number((value >> shift) & 255n)).join(".");
}

function isUsableHost(address, subnet) {
  return address > subnet.start && address < subnet.end;
}

function rangesOverlap(left, right) {
  return left.start <= right.end && right.start <= left.end;
}

function sameStrings(actual, expected) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function failInvalid() {
  throw new Error("lab_executor_v2_network_addresses_invalid");
}
