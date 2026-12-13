import { isDeepStrictEqual } from "node:util";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";

const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

/** Projects the canonical V2 topology and static addresses to Docker CLI argument arrays. */
export function createLabExecutorV2NetworkArguments({ networkPlan, networkAddresses } = {}) {
  try {
    validateInputs(networkPlan, networkAddresses);
    const addressesByName = new Map([
      [networkPlan.names.fixtureNetwork, networkAddresses.fixtureNetwork],
      [networkPlan.names.browserNetwork, networkAddresses.browserNetwork],
    ]);
    const networks = networkPlan.networks.map((network) => ({
      name: network.name,
      args: [
        "network", "create", "--driver=bridge", "--internal",
        `--subnet=${addressesByName.get(network.name).subnet}`,
        `--gateway=${addressesByName.get(network.name).gateway}`,
        `--label=${RUN_LABEL}=${networkPlan.runId}`,
        `--label=${ROLE_LABEL}=${network.labels[ROLE_LABEL]}`,
        network.name,
      ],
    }));
    const containers = networkPlan.containers.map((container) => {
      const [primary, ...secondary] = container.networks;
      const primaryAddress = addressFor(container.role, primary.name, networkPlan, addressesByName);
      return {
        name: container.name,
        primaryNetwork: primary.name,
        primaryArgs: [
          `--network=${primary.name}`,
          `--ip=${primaryAddress}`,
          ...primary.aliases.map((alias) => `--network-alias=${alias}`),
        ],
        secondaryConnections: secondary.map((attachment) => ({
          networkName: attachment.name,
          args: [
            "network", "connect",
            `--ip=${addressFor(container.role, attachment.name, networkPlan, addressesByName)}`,
            ...attachment.aliases.map((alias) => `--network-alias=${alias}`),
            attachment.name,
            container.name,
          ],
        })),
      };
    });
    return deepFreeze({ runId: networkPlan.runId, networks, containers });
  } catch (error) {
    if (error?.message === "lab_executor_v2_network_arguments_invalid") throw error;
    failInvalid();
  }
}

function validateInputs(networkPlan, networkAddresses) {
  if (!isRecord(networkPlan) || typeof networkPlan.runId !== "string" || !RUN_ID_PATTERN.test(networkPlan.runId) ||
      !isDeepStrictEqual(networkPlan, createLabExecutorV2NetworkPlan({ runId: networkPlan.runId })) ||
      !isRecord(networkAddresses) || !hasExactKeys(networkAddresses, ["browserNetwork", "fixtureNetwork", "runId"]) ||
      networkAddresses.runId !== networkPlan.runId) failInvalid();
  validateAddressNetwork(networkAddresses.fixtureNetwork, ["fixtureIp", "proxyIp"]);
  validateAddressNetwork(networkAddresses.browserNetwork, ["executorIp", "proxyIp"]);
  if (rangesOverlap(parseSubnet(networkAddresses.fixtureNetwork.subnet), parseSubnet(networkAddresses.browserNetwork.subnet))) failInvalid();
}

function validateAddressNetwork(network, resourceKeys) {
  if (!isRecord(network) || !hasExactKeys(network, ["gateway", "subnet", ...resourceKeys]) ||
      typeof network.subnet !== "string" || !/^\d{1,3}(?:\.\d{1,3}){3}\/24$/u.test(network.subnet)) failInvalid();
  const [base, prefix] = network.subnet.split("/");
  const octets = parseIpv4(base);
  const subnet = parseSubnet(network.subnet);
  const allocatorRange = { start: ipv4Number("10.240.0.0"), end: ipv4Number("10.255.255.255") };
  if (Number(prefix) !== 24 || octets[3] !== 0 || subnet.start < allocatorRange.start || subnet.end > allocatorRange.end ||
      network.gateway !== `${base.slice(0, base.lastIndexOf("."))}.1`) failInvalid();
  const expectedOffsets = resourceKeys.includes("fixtureIp") ? { fixtureIp: 3, proxyIp: 2 } : { proxyIp: 2, executorIp: 3 };
  for (const [key, offset] of Object.entries(expectedOffsets)) {
    if (network[key] !== `${base.slice(0, base.lastIndexOf("."))}.${offset}`) failInvalid();
  }
}

function addressFor(role, networkName, plan, addressesByName) {
  const addressNetwork = addressesByName.get(networkName);
  if (!addressNetwork) failInvalid();
  if (role === "fixture" && networkName === plan.names.fixtureNetwork) return addressNetwork.fixtureIp;
  if (role === "public-audit-executor-v2" && networkName === plan.names.browserNetwork) return addressNetwork.executorIp;
  if (role === "proxy" && [plan.names.fixtureNetwork, plan.names.browserNetwork].includes(networkName)) return addressNetwork.proxyIp;
  failInvalid();
}

function parseIpv4(value) {
  if (typeof value !== "string") failInvalid();
  const octets = value.split(".");
  if (octets.length !== 4 || octets.some((octet) => !/^(?:0|[1-9][0-9]{0,2})$/u.test(octet) || Number(octet) > 255)) failInvalid();
  return octets.map(Number);
}

function parseSubnet(value) {
  if (typeof value !== "string") failInvalid();
  const [base, prefix] = value.split("/");
  if (prefix !== "24") failInvalid();
  const octets = parseIpv4(base);
  if (octets[3] !== 0) failInvalid();
  const start = ipv4Number(base);
  return { start, end: start + 255n };
}

function ipv4Number(value) {
  return parseIpv4(value).reduce((result, octet) => (result << 8n) | BigInt(octet), 0n);
}

function rangesOverlap(left, right) {
  return left.start <= right.end && right.start <= left.end;
}

function hasExactKeys(record, keys) {
  return isRecord(record) && isDeepStrictEqual(Object.keys(record).sort(), [...keys].sort());
}

function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) deepFreeze(nested);
  }
  return value;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function failInvalid() {
  throw new Error("lab_executor_v2_network_arguments_invalid");
}
