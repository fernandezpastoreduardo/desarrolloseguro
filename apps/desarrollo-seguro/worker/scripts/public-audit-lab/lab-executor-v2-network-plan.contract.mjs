import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { URL } from "node:url";
import {
  createLabExecutorV2NetworkPlan,
  verifyLabExecutorV2NetworkInspection,
  verifyLabExecutorV2PreStartNetworkInspection,
  verifyLabExecutorV2FixtureReadyNetworkInspection,
  verifyLabExecutorV2SupportNetworkResourceInspection,
} from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const NETWORK_ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });

function rawNetworkInspection() {
  const fixtureNetwork = `public-audit-v2-fixture-${RUN_ID}`;
  const browserNetwork = `public-audit-v2-browser-${RUN_ID}`;
  const fixtureName = `public-audit-v2-fixture-${RUN_ID}`;
  const executorName = `public-audit-executor-v2-${RUN_ID}`;
  const proxyName = `public-audit-v2-proxy-${RUN_ID}`;
  const network = ({ id, name, role, subnet, gateway, endpoints }) => ({
    Name: name,
    Id: id,
    Created: "2026-12-13T02:00:00.000000000Z",
    Scope: "local",
    Driver: "bridge",
    EnableIPv4: true,
    EnableIPv6: false,
    IPAM: { Driver: "default", Options: null, Config: [{ Subnet: subnet, Gateway: gateway }] },
    Internal: true,
    Attachable: false,
    Ingress: false,
    ConfigFrom: { Network: "" },
    ConfigOnly: false,
    Containers: endpoints,
    Options: { "com.docker.network.enable_ipv4": "true", "com.docker.network.enable_ipv6": "false" },
    Labels: { "org.desarrolloseguro.lab.run": RUN_ID, "org.desarrolloseguro.lab.role": role },
  });
  const endpoint = ({ name, endpointId, mac, ipv4 }) => ({
    Name: name,
    EndpointID: endpointId,
    MacAddress: mac,
    IPv4Address: ipv4,
    IPv6Address: "",
  });
  const fixtureContainer = endpoint({
    name: fixtureName, endpointId: "a".repeat(64), mac: "02:42:ac:1e:00:02", ipv4: `${NETWORK_ADDRESSES.fixtureNetwork.fixtureIp}/24`,
  });
  const executorContainer = endpoint({
    name: executorName, endpointId: "b".repeat(64), mac: "02:42:ac:1f:00:02", ipv4: `${NETWORK_ADDRESSES.browserNetwork.executorIp}/24`,
  });
  const proxyFixtureEndpoint = endpoint({
    name: proxyName, endpointId: "c".repeat(64), mac: "02:42:ac:1e:00:03", ipv4: `${NETWORK_ADDRESSES.fixtureNetwork.proxyIp}/24`,
  });
  const proxyBrowserEndpoint = endpoint({
    name: proxyName, endpointId: "d".repeat(64), mac: "02:42:ac:1f:00:03", ipv4: `${NETWORK_ADDRESSES.browserNetwork.proxyIp}/24`,
  });
  return [
    network({
      id: "a".repeat(64), name: fixtureNetwork, role: "fixture-network", subnet: NETWORK_ADDRESSES.fixtureNetwork.subnet, gateway: NETWORK_ADDRESSES.fixtureNetwork.gateway,
      endpoints: { ["1".repeat(64)]: fixtureContainer, ["3".repeat(64)]: proxyFixtureEndpoint },
    }),
    network({
      id: "b".repeat(64), name: browserNetwork, role: "browser-network", subnet: NETWORK_ADDRESSES.browserNetwork.subnet, gateway: NETWORK_ADDRESSES.browserNetwork.gateway,
      endpoints: { ["2".repeat(64)]: executorContainer, ["3".repeat(64)]: proxyBrowserEndpoint },
    }),
  ];
}

function rawPreStartNetworkInspection() {
  const networks = rawNetworkInspection();
  delete networks[1].Containers["2".repeat(64)];
  return networks;
}

function rawFixtureReadyNetworkInspection() {
  const networks = rawNetworkInspection();
  networks[1].Containers = {};
  return networks;
}

test("validates one empty run-owned support network for partial create recovery", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const raw = rawNetworkInspection()[0];
  raw.Containers = {};
  const projection = verifyLabExecutorV2SupportNetworkResourceInspection({
    plan,
    networkAddresses: NETWORK_ADDRESSES,
    role: "fixture-network",
    rawInspection: raw,
  });
  assert.deepEqual(projection, {
    valid: true,
    runId: RUN_ID,
    resourceType: "network",
    role: "fixture-network",
    id: "a".repeat(64),
    name: plan.names.fixtureNetwork,
    driver: "bridge",
    scope: "local",
    internal: true,
    enableIPv6: false,
    subnet: NETWORK_ADDRESSES.fixtureNetwork.subnet,
    gateway: NETWORK_ADDRESSES.fixtureNetwork.gateway,
    containerIds: [],
    status: null,
  });
  assert.equal(Object.isFrozen(projection.containerIds), true);
});

test("partial network recovery rejects identity drift, peers, and mismatched plans", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const mutations = [
    (raw) => { raw.Labels["org.desarrolloseguro.lab.run"] = "0".repeat(36); },
    (raw) => { raw.Labels["org.desarrolloseguro.lab.role"] = "browser-network"; },
    (raw) => { raw.Containers = { ["1".repeat(64)]: {} }; },
    (raw) => { raw.Internal = false; },
    (raw) => { raw.IPAM.Config[0].Subnet = NETWORK_ADDRESSES.browserNetwork.subnet; },
  ];
  for (const mutate of mutations) {
    const raw = rawNetworkInspection()[0];
    raw.Containers = {};
    mutate(raw);
    assert.throws(() => verifyLabExecutorV2SupportNetworkResourceInspection({
      plan, networkAddresses: NETWORK_ADDRESSES, role: "fixture-network", rawInspection: raw,
    }), { message: "lab_executor_v2_network_resource_inspection_invalid" });
  }
  const mismatchedPlan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  mismatchedPlan.networks[0].internal = false;
  assert.throws(() => verifyLabExecutorV2SupportNetworkResourceInspection({
    plan: mismatchedPlan,
    networkAddresses: NETWORK_ADDRESSES,
    role: "fixture-network",
    rawInspection: rawNetworkInspection()[0],
  }), { message: "lab_executor_v2_network_resource_inspection_invalid" });
  assert.throws(() => verifyLabExecutorV2SupportNetworkResourceInspection({
    plan,
    networkAddresses: NETWORK_ADDRESSES,
    role: "fixture-network",
    rawInspection: rawNetworkInspection()[0],
    unexpected: "ignored fields must not enter the contract",
  }), { message: "lab_executor_v2_network_resource_inspection_invalid" });
});

test("V2 plan creates two run-owned internal networks and only proxy is their common peer", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  assert.deepEqual(plan.networks.map(({ name, internal, labels }) => ({ name, internal, labels })), [
    {
      name: `public-audit-v2-fixture-${RUN_ID}`,
      internal: true,
      labels: { "org.desarrolloseguro.lab.run": RUN_ID, "org.desarrolloseguro.lab.role": "fixture-network" },
    },
    {
      name: `public-audit-v2-browser-${RUN_ID}`,
      internal: true,
      labels: { "org.desarrolloseguro.lab.run": RUN_ID, "org.desarrolloseguro.lab.role": "browser-network" },
    },
  ]);
  assert.deepEqual(plan.containers.map(({ name, role, networks }) => ({ name, role, networks })), [
    { name: `public-audit-v2-fixture-${RUN_ID}`, role: "fixture", networks: [{ name: plan.networks[0].name, aliases: ["public-audit-v2-fixture"] }] },
    { name: `public-audit-executor-v2-${RUN_ID}`, role: "public-audit-executor-v2", networks: [{ name: plan.networks[1].name, aliases: [] }] },
    { name: `public-audit-v2-proxy-${RUN_ID}`, role: "proxy", networks: [{ name: plan.networks[0].name, aliases: [] }, { name: plan.networks[1].name, aliases: ["public-capture-proxy"] }] },
  ]);
  assert.deepEqual(plan.allowedTunnel, {
    hostname: `scan-${RUN_ID}.example.net`,
    scheme: "https",
    port: 443,
    fixtureAlias: "public-audit-v2-fixture",
    fixturePort: 8443,
  });
});

test("normalizes real network inspect output and confirms exact peers with valid IPv4", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const normalized = verifyLabExecutorV2NetworkInspection(plan, rawNetworkInspection(), NETWORK_ADDRESSES);
  assert.equal(normalized.valid, true);
  assert.deepEqual(normalized.networks.map(({ name, subnet, gateway, peers }) => ({ name, subnet, gateway, peers: peers.map(({ name: peerName, ipv4Address }) => ({ name: peerName, ipv4Address })) })), [
    {
      name: plan.names.fixtureNetwork,
      subnet: NETWORK_ADDRESSES.fixtureNetwork.subnet,
      gateway: NETWORK_ADDRESSES.fixtureNetwork.gateway,
      peers: [
        { name: plan.names.fixture, ipv4Address: NETWORK_ADDRESSES.fixtureNetwork.fixtureIp },
        { name: plan.names.proxy, ipv4Address: NETWORK_ADDRESSES.fixtureNetwork.proxyIp },
      ],
    },
    {
      name: plan.names.browserNetwork,
      subnet: NETWORK_ADDRESSES.browserNetwork.subnet,
      gateway: NETWORK_ADDRESSES.browserNetwork.gateway,
      peers: [
        { name: plan.names.executor, ipv4Address: NETWORK_ADDRESSES.browserNetwork.executorIp },
        { name: plan.names.proxy, ipv4Address: NETWORK_ADDRESSES.browserNetwork.proxyIp },
      ],
    },
  ]);
  assert.equal(Object.hasOwn(normalized.networks[0].peers[0], "aliases"), false);
});

test("rejects subnet, gateway and per-role IP drift from the allocated V2 addresses", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const mutations = [
    (observed) => { observed[0].IPAM.Config[0].Subnet = "10.250.1.0/24"; observed[0].IPAM.Config[0].Gateway = "10.250.1.1"; },
    (observed) => { observed[0].IPAM.Config[0].Gateway = "10.240.0.4"; },
    (observed) => { observed[0].Containers["1".repeat(64)].IPv4Address = `${NETWORK_ADDRESSES.fixtureNetwork.subnet.replace(/\.0\/24$/u, ".4")}/24`; },
    (observed) => { observed[0].Containers["3".repeat(64)].IPv4Address = `${NETWORK_ADDRESSES.fixtureNetwork.subnet.replace(/\.0\/24$/u, ".5")}/24`; },
    (observed) => { observed[1].IPAM.Config[0].Subnet = "10.250.2.0/24"; observed[1].IPAM.Config[0].Gateway = "10.250.2.1"; },
    (observed) => { observed[1].Containers["3".repeat(64)].IPv4Address = `${NETWORK_ADDRESSES.browserNetwork.subnet.replace(/\.0\/24$/u, ".4")}/24`; },
    (observed) => { observed[1].Containers["2".repeat(64)].IPv4Address = `${NETWORK_ADDRESSES.browserNetwork.subnet.replace(/\.0\/24$/u, ".5")}/24`; },
  ];
  for (const mutate of mutations) {
    const observed = rawNetworkInspection();
    mutate(observed);
    assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed, NETWORK_ADDRESSES), {
      message: "lab_executor_v2_network_inspection_invalid",
    });
  }
  assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, rawNetworkInspection()), {
    message: "lab_executor_v2_network_inspection_invalid",
  });
  assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, rawNetworkInspection(), { ...NETWORK_ADDRESSES, runId: "4b30ce5b-1c5a-4ba5-937f-72a7d8f8e131" }), {
    message: "lab_executor_v2_network_inspection_invalid",
  });
});

test("accepts Engine-generated locally administered unicast MACs", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const observed = rawNetworkInspection();
  observed[0].Containers["1".repeat(64)].MacAddress = "b6:01:7f:9b:be:ee";
  observed[1].Containers["2".repeat(64)].MacAddress = "a2:22:95:77:96:b4";
  const result = verifyLabExecutorV2NetworkInspection(plan, observed, NETWORK_ADDRESSES);
  assert.equal(result.networks[0].peers.find(({ name }) => name === plan.names.fixture).macAddress, "b6:01:7f:9b:be:ee");
});

test("pre-start network inspection requires fixture and proxy only on fixture-net and proxy only on browser-net", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const result = verifyLabExecutorV2PreStartNetworkInspection(plan, rawPreStartNetworkInspection(), NETWORK_ADDRESSES);
  assert.equal(result.valid, true);
  assert.deepEqual(result.networks.map(({ name, peers }) => ({ name, peers: peers.map(({ name: peerName }) => peerName) })), [
    { name: plan.names.fixtureNetwork, peers: [plan.names.fixture, plan.names.proxy] },
    { name: plan.names.browserNetwork, peers: [plan.names.proxy] },
  ]);
  const withExecutor = rawPreStartNetworkInspection();
  withExecutor[1].Containers["2".repeat(64)] = rawNetworkInspection()[1].Containers["2".repeat(64)];
  assert.throws(() => verifyLabExecutorV2PreStartNetworkInspection(plan, withExecutor, NETWORK_ADDRESSES), {
    message: "lab_executor_v2_network_inspection_invalid",
  });
});

test("fixture-ready network inspection requires fixture and proxy on fixture-net and an empty browser network", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const result = verifyLabExecutorV2FixtureReadyNetworkInspection(plan, rawFixtureReadyNetworkInspection(), NETWORK_ADDRESSES);
  assert.deepEqual(result.networks.map(({ name, peers }) => ({ name, peers: peers.map(({ name: peerName }) => peerName) })), [
    { name: plan.names.fixtureNetwork, peers: [plan.names.fixture, plan.names.proxy] },
    { name: plan.names.browserNetwork, peers: [] },
  ]);
  assert.deepEqual(Object.keys(result).sort(), ["valid", "networks"].sort());

  const proxyAlreadyConnected = rawFixtureReadyNetworkInspection();
  proxyAlreadyConnected[1].Containers["3".repeat(64)] = rawNetworkInspection()[1].Containers["3".repeat(64)];
  assert.throws(() => verifyLabExecutorV2FixtureReadyNetworkInspection(plan, proxyAlreadyConnected, NETWORK_ADDRESSES), {
    message: "lab_executor_v2_network_inspection_invalid",
  });

  const executorPresent = rawFixtureReadyNetworkInspection();
  executorPresent[1].Containers["2".repeat(64)] = rawNetworkInspection()[1].Containers["2".repeat(64)];
  assert.throws(() => verifyLabExecutorV2FixtureReadyNetworkInspection(plan, executorPresent, NETWORK_ADDRESSES), {
    message: "lab_executor_v2_network_inspection_invalid",
  });
});

test("accepts and normalizes the current Engine IPAM Status schema", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const observed = rawNetworkInspection();
  for (const network of observed) {
    network.Status = {
      IPAM: {
        Subnets: {
            [network.IPAM.Config[0].Subnet]: { IPsInUse: 5, DynamicIPsAvailable: 251 },
        },
      },
    };
  }
  const normalized = verifyLabExecutorV2NetworkInspection(plan, observed, NETWORK_ADDRESSES);
  assert.deepEqual(normalized.networks.map(({ status }) => status), [
    { ipsInUse: 5, dynamicIpsAvailable: 251 },
    { ipsInUse: 5, dynamicIpsAvailable: 251 },
  ]);
});

test("accepts older Engine output with Status omitted and rejects IPv4 or Status drift", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  assert.equal(verifyLabExecutorV2NetworkInspection(plan, rawNetworkInspection(), NETWORK_ADDRESSES).valid, true);
  const olderOptions = rawNetworkInspection();
  for (const network of olderOptions) network.Options = null;
  assert.equal(verifyLabExecutorV2NetworkInspection(plan, olderOptions, NETWORK_ADDRESSES).valid, true);
  const mutations = [
    (observed) => observed[0].EnableIPv4 = false,
    (observed) => { observed[0].Status = { IPAM: { Subnets: { [NETWORK_ADDRESSES.fixtureNetwork.subnet]: { IPsInUse: 5, DynamicIPsAvailable: 251 } } }, Unexpected: true }; },
    (observed) => { observed[0].Status = { IPAM: { Subnets: { [NETWORK_ADDRESSES.fixtureNetwork.subnet]: { IPsInUse: 4, DynamicIPsAvailable: 250 } } } }; },
    (observed) => { observed[0].Status = { IPAM: { Subnets: { "10.240.0.0/23": { IPsInUse: 5, DynamicIPsAvailable: 251 } } } }; },
  ];
  for (const mutate of mutations) {
    const observed = rawNetworkInspection();
    mutate(observed);
    assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed, NETWORK_ADDRESSES), {
      message: "lab_executor_v2_network_inspection_invalid",
    });
  }
});

test("browser network proxy alias matches the compiled executor proxy URL", async () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const proxyAliases = plan.containers.find(({ role }) => role === "proxy")
    .networks.find(({ name }) => name === plan.names.browserNetwork).aliases;
  const executor = await readFile(new URL("../../dist/public-audit-capture-session-executor-entrypoint-v2.js", import.meta.url), "utf8");
  const proxyUrl = executor.match(/const PROXY_URL = "([^"]+)";/u)?.[1];
  assert.deepEqual(proxyAliases, ["public-capture-proxy"]);
  assert.equal(proxyUrl, `http://${proxyAliases[0]}:3128`);
});

test("rejects extra networks, peers, altered labels, wrong internal flags and unknown fields", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const mutations = [
    (observed) => observed.push(rawNetworkInspection()[0]),
    (observed) => observed[0].Containers["4".repeat(64)] = { ...observed[0].Containers["3".repeat(64)], Name: "unexpected" },
    (observed) => observed[0].Labels["org.desarrolloseguro.lab.run"] = "other-run",
    (observed) => observed[1].Internal = false,
    (observed) => observed[0].Unexpected = true,
    (observed) => observed[0].Scope = "global",
    (observed) => { observed[0].Options["com.docker.network.enable_ipv6"] = "true"; },
    (observed) => { observed[0].Options.unexpected = "value"; },
  ];
  for (const mutate of mutations) {
    const observed = rawNetworkInspection();
    mutate(observed);
    assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed, NETWORK_ADDRESSES), {
      message: "lab_executor_v2_network_inspection_invalid",
    });
  }
});

test("rejects IPv6, invalid IPv4 endpoints, invalid gateways and overlapping subnets", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const mutations = [
    (observed) => observed[0].EnableIPv6 = true,
    (observed) => observed[0].Containers["1".repeat(64)].IPv6Address = "fd00::2/64",
    (observed) => observed[0].Containers["1".repeat(64)].IPv4Address = "10.240.0.255/24",
    (observed) => observed[0].IPAM.Config[0].Gateway = NETWORK_ADDRESSES.fixtureNetwork.subnet.replace(/\.0\/24$/u, ".0"),
    (observed) => observed[1].IPAM.Config[0].Subnet = NETWORK_ADDRESSES.fixtureNetwork.subnet,
    (observed) => observed[0].Containers["1".repeat(64)].MacAddress = "b7:01:7f:9b:be:ee",
    (observed) => observed[0].Containers["1".repeat(64)].MacAddress = "a4:01:7f:9b:be:ee",
    (observed) => observed[0].Containers["1".repeat(64)].MacAddress = "02:42:ac:1e:00:gg",
  ];
  for (const mutate of mutations) {
    const observed = rawNetworkInspection();
    mutate(observed);
    assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed, NETWORK_ADDRESSES), {
      message: "lab_executor_v2_network_inspection_invalid",
    });
  }
});

test("rejects non-bridge options, attachable networks, invalid endpoint IDs and inconsistent proxy identity", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const mutations = [
    (observed) => observed[0].Driver = "host",
    (observed) => observed[0].Attachable = true,
    (observed) => observed[0].Options = { "com.docker.network.bridge.enable_icc": "true" },
    (observed) => observed[0].IPAM.Options = { "some.option": "enabled" },
    (observed) => observed[0].Containers["1".repeat(64)].EndpointID = "bad-id",
    (observed) => {
      const proxy = observed[1].Containers["3".repeat(64)];
      delete observed[1].Containers["3".repeat(64)];
      observed[1].Containers["4".repeat(64)] = proxy;
    },
  ];
  for (const mutate of mutations) {
    const observed = rawNetworkInspection();
    mutate(observed);
    assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed, NETWORK_ADDRESSES), {
      message: "lab_executor_v2_network_inspection_invalid",
    });
  }
});

test("rejects malformed run IDs and mismatched plans before inspection can authorize process start", () => {
  assert.throws(() => createLabExecutorV2NetworkPlan({ runId: "../other" }), {
    message: "lab_executor_v2_network_plan_invalid",
  });
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const observed = rawNetworkInspection();
  plan.allowedTunnel.hostname = "other.example.net";
  assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed, NETWORK_ADDRESSES), {
    message: "lab_executor_v2_network_inspection_invalid",
  });
});
