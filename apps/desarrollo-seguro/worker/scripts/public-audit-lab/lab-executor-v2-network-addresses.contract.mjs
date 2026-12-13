import assert from "node:assert/strict";
import test from "node:test";
import { createChromiumSmokeNetworkAddresses } from "./chromium-smoke-v2/network-addresses.mjs";
import {
  createLabExecutorV2NetworkAddressPlan,
  validateLabExecutorV2NetworkAddressPlan,
} from "./lab-executor-v2-network-addresses.mjs";

const RUN_ID = "c1d9a019-74f9-4bf8-9dd2-2f46e4fb2810";
const INVENTORY = [
  { id: "1".repeat(64), name: "bridge", subnets: ["172.18.0.0/16", "192.168.10.0/24"] },
  { id: "2".repeat(64), name: "host", subnets: [] },
];

function existingAllocatorInput(inventory) {
  return inventory.map(({ subnets }) => ({ IPAM: { Config: subnets.map((Subnet) => ({ Subnet })) } }));
}

function overlap(left, right) {
  const [leftAddress, leftPrefix] = left.split("/");
  const [rightAddress, rightPrefix] = right.split("/");
  const toNumber = (address) => address.split(".").reduce((value, part) => (value * 256) + Number(part), 0);
  const range = (address, prefix) => {
    const size = 2 ** (32 - Number(prefix));
    const start = Math.floor(toNumber(address) / size) * size;
    return [start, start + size - 1];
  };
  const [leftStart, leftEnd] = range(leftAddress, leftPrefix);
  const [rightStart, rightEnd] = range(rightAddress, rightPrefix);
  return leftStart <= rightEnd && rightStart <= leftEnd;
}

test("maps the established allocator to exact fixture/proxy/executor static addresses", () => {
  const plan = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: INVENTORY });
  const allocated = createChromiumSmokeNetworkAddresses(existingAllocatorInput(INVENTORY), RUN_ID);

  assert.deepEqual(plan, {
    runId: RUN_ID,
    fixtureNetwork: {
      subnet: allocated.fixture.subnet,
      gateway: allocated.fixture.gateway,
      fixtureIp: allocated.fixture.fixtureAddress,
      proxyIp: allocated.fixture.proxy,
    },
    browserNetwork: {
      subnet: allocated.browser.subnet,
      gateway: allocated.browser.gateway,
      proxyIp: allocated.browser.proxy,
      executorIp: allocated.browser.browserAddress,
    },
  });
  assert.equal(Object.isFrozen(plan), true);
  assert.equal(Object.isFrozen(plan.fixtureNetwork), true);
  assert.equal(Object.isFrozen(plan.browserNetwork), true);
});

test("allocation is deterministic, uses distinct /24s and excludes all existing Docker subnets", () => {
  const first = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: INVENTORY });
  const second = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: INVENTORY });
  assert.deepEqual(second, first);
  assert.notEqual(first.fixtureNetwork.subnet, first.browserNetwork.subnet);
  assert.equal(first.fixtureNetwork.subnet.endsWith("/24"), true);
  assert.equal(first.browserNetwork.subnet.endsWith("/24"), true);

  const existing = INVENTORY.flatMap(({ subnets }) => subnets);
  for (const network of [first.fixtureNetwork, first.browserNetwork]) {
    for (const subnet of existing) assert.equal(overlap(network.subnet, subnet), false, `${network.subnet} overlaps ${subnet}`);
  }
});

test("skips previously selected candidate blocks without changing the shared allocation algorithm", () => {
  const baseline = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });
  const occupiedCandidate = baseline.fixtureNetwork.subnet;
  const plan = createLabExecutorV2NetworkAddressPlan({
    runId: RUN_ID,
    dockerNetworkInventory: [{ id: "3".repeat(64), name: "candidate-block", subnets: [occupiedCandidate] }],
  });

  assert.notEqual(plan.fixtureNetwork.subnet, occupiedCandidate);
  assert.notEqual(plan.browserNetwork.subnet, occupiedCandidate);
  assert.notEqual(plan.fixtureNetwork.subnet, plan.browserNetwork.subnet);
});

test("rejects malformed run IDs, inventory envelopes and duplicate Docker identities", () => {
  const invalidCases = [
    { runId: "../other", dockerNetworkInventory: INVENTORY },
    { runId: RUN_ID.toUpperCase(), dockerNetworkInventory: INVENTORY },
    { runId: RUN_ID, dockerNetworkInventory: null },
    { runId: RUN_ID, dockerNetworkInventory: {} },
    { runId: RUN_ID, dockerNetworkInventory: INVENTORY.map((network) => ({ ...network, extra: true })) },
    { runId: RUN_ID, dockerNetworkInventory: [INVENTORY[0], { ...INVENTORY[1], id: INVENTORY[0].id }] },
    { runId: RUN_ID, dockerNetworkInventory: [INVENTORY[0], { ...INVENTORY[1], name: INVENTORY[0].name }] },
  ];
  for (const input of invalidCases) {
    assert.throws(() => createLabExecutorV2NetworkAddressPlan(input), { message: "lab_executor_v2_network_addresses_invalid" });
  }
});

test("rejects malformed inventory CIDRs and over-limit inventory before allocating", () => {
  const invalid = [
    [{ id: "4".repeat(64), name: "broken", subnets: ["10.240.1.1/24"] }],
    [{ id: "4".repeat(64), name: "broken", subnets: ["10.240.1.0/33"] }],
    [{ id: "4".repeat(64), name: "broken", subnets: ["10.240.1.0/24", "bad"] }],
    [{ id: "4".repeat(64), name: "broken", subnets: "10.240.1.0/24" }],
  ];
  for (const dockerNetworkInventory of invalid) {
    assert.throws(() => createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory }), {
      message: "lab_executor_v2_network_addresses_invalid",
    });
  }

  const overLimit = Array.from({ length: 513 }, (_, index) => ({
    id: index.toString(16).padStart(64, "0"), name: `network-${index}`, subnets: [],
  }));
  assert.throws(() => createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: overLimit }), {
    message: "lab_executor_v2_network_addresses_invalid",
  });
});

test("maps the allocator's reserved-range exhaustion to a stable code", () => {
  const dockerNetworkInventory = [{
    id: "5".repeat(64), name: "reserved-lab-pool", subnets: ["10.240.0.0/12"],
  }];
  assert.throws(() => createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory }), {
    message: "lab_executor_v2_network_address_space_exhausted",
  });
});

test("validates the exact same-run static address plan shape consumed by Docker gates", () => {
  const networkAddresses = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: INVENTORY });
  assert.equal(validateLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, networkAddresses }), true);
  const invalid = [
    { ...networkAddresses, runId: "4b30ce5b-1c5a-4ba5-937f-72a7d8f8e131" },
    { ...networkAddresses, extra: true },
    { ...networkAddresses, fixtureNetwork: { ...networkAddresses.fixtureNetwork, subnet: "172.30.0.0/24" } },
    { ...networkAddresses, browserNetwork: { ...networkAddresses.browserNetwork, executorIp: "10.250.1.9" } },
  ];
  for (const candidate of invalid) {
    assert.throws(() => validateLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, networkAddresses: candidate }), {
      message: "lab_executor_v2_network_addresses_invalid",
    });
  }
});
