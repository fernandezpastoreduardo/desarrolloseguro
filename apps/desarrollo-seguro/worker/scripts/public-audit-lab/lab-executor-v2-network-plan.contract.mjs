import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { URL } from "node:url";
import {
  createLabExecutorV2NetworkPlan,
  verifyLabExecutorV2NetworkInspection,
  verifyLabExecutorV2PreStartNetworkInspection,
} from "./lab-executor-v2-network-plan.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";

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
    Options: null,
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
    name: fixtureName, endpointId: "a".repeat(64), mac: "02:42:ac:1e:00:02", ipv4: "172.30.0.2/29",
  });
  const executorContainer = endpoint({
    name: executorName, endpointId: "b".repeat(64), mac: "02:42:ac:1f:00:02", ipv4: "172.31.0.2/29",
  });
  const proxyFixtureEndpoint = endpoint({
    name: proxyName, endpointId: "c".repeat(64), mac: "02:42:ac:1e:00:03", ipv4: "172.30.0.3/29",
  });
  const proxyBrowserEndpoint = endpoint({
    name: proxyName, endpointId: "d".repeat(64), mac: "02:42:ac:1f:00:03", ipv4: "172.31.0.3/29",
  });
  return [
    network({
      id: "a".repeat(64), name: fixtureNetwork, role: "fixture-network", subnet: "172.30.0.0/29", gateway: "172.30.0.1",
      endpoints: { ["1".repeat(64)]: fixtureContainer, ["3".repeat(64)]: proxyFixtureEndpoint },
    }),
    network({
      id: "b".repeat(64), name: browserNetwork, role: "browser-network", subnet: "172.31.0.0/29", gateway: "172.31.0.1",
      endpoints: { ["2".repeat(64)]: executorContainer, ["3".repeat(64)]: proxyBrowserEndpoint },
    }),
  ];
}

function rawPreStartNetworkInspection() {
  const networks = rawNetworkInspection();
  delete networks[1].Containers["2".repeat(64)];
  return networks;
}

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
  const normalized = verifyLabExecutorV2NetworkInspection(plan, rawNetworkInspection());
  assert.equal(normalized.valid, true);
  assert.deepEqual(normalized.networks.map(({ name, subnet, gateway, peers }) => ({ name, subnet, gateway, peers: peers.map(({ name: peerName, ipv4Address }) => ({ name: peerName, ipv4Address })) })), [
    {
      name: plan.names.fixtureNetwork,
      subnet: "172.30.0.0/29",
      gateway: "172.30.0.1",
      peers: [
        { name: plan.names.fixture, ipv4Address: "172.30.0.2" },
        { name: plan.names.proxy, ipv4Address: "172.30.0.3" },
      ],
    },
    {
      name: plan.names.browserNetwork,
      subnet: "172.31.0.0/29",
      gateway: "172.31.0.1",
      peers: [
        { name: plan.names.executor, ipv4Address: "172.31.0.2" },
        { name: plan.names.proxy, ipv4Address: "172.31.0.3" },
      ],
    },
  ]);
  assert.equal(Object.hasOwn(normalized.networks[0].peers[0], "aliases"), false);
});

test("accepts Engine-generated locally administered unicast MACs", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const observed = rawNetworkInspection();
  observed[0].Containers["1".repeat(64)].MacAddress = "b6:01:7f:9b:be:ee";
  observed[1].Containers["2".repeat(64)].MacAddress = "a2:22:95:77:96:b4";
  const result = verifyLabExecutorV2NetworkInspection(plan, observed);
  assert.equal(result.networks[0].peers.find(({ name }) => name === plan.names.fixture).macAddress, "b6:01:7f:9b:be:ee");
});

test("pre-start network inspection requires fixture and proxy only on fixture-net and proxy only on browser-net", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const result = verifyLabExecutorV2PreStartNetworkInspection(plan, rawPreStartNetworkInspection());
  assert.equal(result.valid, true);
  assert.deepEqual(result.networks.map(({ name, peers }) => ({ name, peers: peers.map(({ name: peerName }) => peerName) })), [
    { name: plan.names.fixtureNetwork, peers: [plan.names.fixture, plan.names.proxy] },
    { name: plan.names.browserNetwork, peers: [plan.names.proxy] },
  ]);
  const withExecutor = rawPreStartNetworkInspection();
  withExecutor[1].Containers["2".repeat(64)] = rawNetworkInspection()[1].Containers["2".repeat(64)];
  assert.throws(() => verifyLabExecutorV2PreStartNetworkInspection(plan, withExecutor), {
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
          [network.IPAM.Config[0].Subnet]: { IPsInUse: 5, DynamicIPsAvailable: 3 },
        },
      },
    };
  }
  const normalized = verifyLabExecutorV2NetworkInspection(plan, observed);
  assert.deepEqual(normalized.networks.map(({ status }) => status), [
    { ipsInUse: 5, dynamicIpsAvailable: 3 },
    { ipsInUse: 5, dynamicIpsAvailable: 3 },
  ]);
});

test("accepts older Engine output with Status omitted and rejects IPv4 or Status drift", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  assert.equal(verifyLabExecutorV2NetworkInspection(plan, rawNetworkInspection()).valid, true);
  const mutations = [
    (observed) => observed[0].EnableIPv4 = false,
    (observed) => { observed[0].Status = { IPAM: { Subnets: { "172.30.0.0/29": { IPsInUse: 5, DynamicIPsAvailable: 3 } } }, Unexpected: true }; },
    (observed) => { observed[0].Status = { IPAM: { Subnets: { "172.30.0.0/29": { IPsInUse: 4, DynamicIPsAvailable: 3 } } } }; },
    (observed) => { observed[0].Status = { IPAM: { Subnets: { "172.30.0.0/28": { IPsInUse: 5, DynamicIPsAvailable: 3 } } } }; },
  ];
  for (const mutate of mutations) {
    const observed = rawNetworkInspection();
    mutate(observed);
    assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed), {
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
  ];
  for (const mutate of mutations) {
    const observed = rawNetworkInspection();
    mutate(observed);
    assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed), {
      message: "lab_executor_v2_network_inspection_invalid",
    });
  }
});

test("rejects IPv6, invalid IPv4 endpoints, invalid gateways and overlapping subnets", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const mutations = [
    (observed) => observed[0].EnableIPv6 = true,
    (observed) => observed[0].Containers["1".repeat(64)].IPv6Address = "fd00::2/64",
    (observed) => observed[0].Containers["1".repeat(64)].IPv4Address = "172.30.0.8/29",
    (observed) => observed[0].IPAM.Config[0].Gateway = "172.30.0.0",
    (observed) => observed[1].IPAM.Config[0].Subnet = "172.30.0.0/29",
    (observed) => observed[0].Containers["1".repeat(64)].MacAddress = "b7:01:7f:9b:be:ee",
    (observed) => observed[0].Containers["1".repeat(64)].MacAddress = "a4:01:7f:9b:be:ee",
    (observed) => observed[0].Containers["1".repeat(64)].MacAddress = "02:42:ac:1e:00:gg",
  ];
  for (const mutate of mutations) {
    const observed = rawNetworkInspection();
    mutate(observed);
    assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed), {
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
    assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed), {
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
  assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed), {
    message: "lab_executor_v2_network_inspection_invalid",
  });
});
