import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2NetworkArguments } from "./lab-executor-v2-network-arguments.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";

function fixture() {
  return {
    networkPlan: createLabExecutorV2NetworkPlan({ runId: RUN_ID }),
    networkAddresses: {
      runId: RUN_ID,
      fixtureNetwork: { subnet: "10.240.0.0/24", gateway: "10.240.0.1", fixtureIp: "10.240.0.3", proxyIp: "10.240.0.2" },
      browserNetwork: { subnet: "10.240.1.0/24", gateway: "10.240.1.1", proxyIp: "10.240.1.2", executorIp: "10.240.1.3" },
    },
  };
}

test("plans exact internal network creation and primary/secondary attachments", () => {
  const { networkPlan, networkAddresses } = fixture();
  const result = createLabExecutorV2NetworkArguments({ networkPlan, networkAddresses });
  assert.deepEqual(result, {
    runId: RUN_ID,
    networks: [
      {
        name: networkPlan.names.fixtureNetwork,
        args: ["network", "create", "--driver=bridge", "--internal", "--subnet=10.240.0.0/24", "--gateway=10.240.0.1",
          `--label=org.desarrolloseguro.lab.run=${RUN_ID}`, "--label=org.desarrolloseguro.lab.role=fixture-network", networkPlan.names.fixtureNetwork],
      },
      {
        name: networkPlan.names.browserNetwork,
        args: ["network", "create", "--driver=bridge", "--internal", "--subnet=10.240.1.0/24", "--gateway=10.240.1.1",
          `--label=org.desarrolloseguro.lab.run=${RUN_ID}`, "--label=org.desarrolloseguro.lab.role=browser-network", networkPlan.names.browserNetwork],
      },
    ],
    containers: [
      {
        name: networkPlan.names.fixture,
        primaryNetwork: networkPlan.names.fixtureNetwork,
        primaryArgs: ["--network=public-audit-v2-fixture-7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1", "--ip=10.240.0.3", "--network-alias=public-audit-v2-fixture"],
        secondaryConnections: [],
      },
      {
        name: networkPlan.names.executor,
        primaryNetwork: networkPlan.names.browserNetwork,
        primaryArgs: ["--network=public-audit-v2-browser-7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1", "--ip=10.240.1.3"],
        secondaryConnections: [],
      },
      {
        name: networkPlan.names.proxy,
        primaryNetwork: networkPlan.names.fixtureNetwork,
        primaryArgs: ["--network=public-audit-v2-fixture-7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1", "--ip=10.240.0.2"],
        secondaryConnections: [{
          networkName: networkPlan.names.browserNetwork,
          args: ["network", "connect", "--ip=10.240.1.2", "--network-alias=public-capture-proxy", networkPlan.names.browserNetwork, networkPlan.names.proxy],
        }],
      },
    ],
  });
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.networks[0].args), true);
  assert.equal(Object.isFrozen(result.containers[2].secondaryConnections[0].args), true);
});

test("rejects network plan drift and mismatched run IDs", () => {
  const { networkPlan, networkAddresses } = fixture();
  const alteredPlan = JSON.parse(JSON.stringify(networkPlan));
  alteredPlan.networks[0].internal = false;
  assert.throws(() => createLabExecutorV2NetworkArguments({ networkPlan: alteredPlan, networkAddresses }), {
    message: "lab_executor_v2_network_arguments_invalid",
  });
  assert.throws(() => createLabExecutorV2NetworkArguments({ networkPlan, networkAddresses: { ...networkAddresses, runId: "4b30ce5b-1c5a-4ba5-937f-72a7d8f8e131" } }), {
    message: "lab_executor_v2_network_arguments_invalid",
  });
});

test("rejects malformed, out-of-subnet, duplicate and extra address fields", () => {
  const mutations = [
    (addresses) => { addresses.fixtureNetwork.gateway = "10.240.0.8"; },
    (addresses) => { addresses.fixtureNetwork.fixtureIp = "10.241.0.3"; },
    (addresses) => { addresses.browserNetwork.executorIp = addresses.browserNetwork.proxyIp; },
    (addresses) => { addresses.browserNetwork.unexpected = "10.240.1.9"; },
    (addresses) => { addresses.fixtureNetwork.subnet = "10.240.0.0/25"; },
    (addresses) => { addresses.fixtureNetwork.subnet = "10.239.255.0/24"; addresses.fixtureNetwork.gateway = "10.239.255.1"; addresses.fixtureNetwork.fixtureIp = "10.239.255.3"; addresses.fixtureNetwork.proxyIp = "10.239.255.2"; },
    (addresses) => { addresses.browserNetwork.subnet = "10.240.0.0/24"; addresses.browserNetwork.gateway = "10.240.0.1"; addresses.browserNetwork.proxyIp = "10.240.0.2"; addresses.browserNetwork.executorIp = "10.240.0.3"; },
  ];
  for (const mutate of mutations) {
    const { networkPlan, networkAddresses } = fixture();
    mutate(networkAddresses);
    assert.throws(() => createLabExecutorV2NetworkArguments({ networkPlan, networkAddresses }), {
      message: "lab_executor_v2_network_arguments_invalid",
    });
  }
});

test("rejects missing network members and malformed plans before producing CLI args", () => {
  const { networkPlan, networkAddresses } = fixture();
  const incompletePlan = JSON.parse(JSON.stringify(networkPlan));
  incompletePlan.containers.pop();
  assert.throws(() => createLabExecutorV2NetworkArguments({ networkPlan: incompletePlan, networkAddresses }), {
    message: "lab_executor_v2_network_arguments_invalid",
  });
  assert.throws(() => createLabExecutorV2NetworkArguments({ networkPlan, networkAddresses: null }), {
    message: "lab_executor_v2_network_arguments_invalid",
  });
});
