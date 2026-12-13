import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { URL } from "node:url";
import {
  createLabExecutorV2NetworkPlan,
  verifyLabExecutorV2NetworkInspection,
} from "./lab-executor-v2-network-plan.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";

function inspection(plan) {
  return {
    networks: plan.networks.map((network) => ({
      name: network.name,
      internal: network.internal,
      labels: { ...network.labels },
      peers: network.members.map(({ name, role, aliases }) => ({ name, role, aliases: [...aliases] })),
    })),
    containers: plan.containers.map((container) => ({
      name: container.name,
      role: container.role,
      labels: { ...container.labels },
      networks: container.networks.map(({ name, aliases }) => ({ name, aliases: [...aliases] })),
      publishedPorts: [],
    })),
  };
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

test("accepts only exact inspected network, container, peer, alias and port topology", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  assert.deepEqual(verifyLabExecutorV2NetworkInspection(plan, inspection(plan)), { valid: true });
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

test("rejects extra network, peer, network membership, aliases, host ports or altered run labels", () => {
  const plan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  const mutations = [
    (observed) => observed.networks.push({ name: "unexpected", internal: true, labels: {}, peers: [] }),
    (observed) => observed.networks[0].peers.push({ name: "foreign", role: "foreign", aliases: [] }),
    (observed) => observed.containers[0].networks.push({ name: "unexpected", aliases: [] }),
    (observed) => observed.containers[0].networks[0].aliases.push("extra-alias"),
    (observed) => observed.networks[1].internal = false,
    (observed) => observed.containers[0].publishedPorts.push("8443/tcp"),
    (observed) => observed.networks[0].labels["org.desarrolloseguro.lab.run"] = "other-run",
  ];
  for (const mutate of mutations) {
    const observed = inspection(plan);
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
  const observed = inspection(plan);
  plan.allowedTunnel.hostname = "other.example.net";
  assert.throws(() => verifyLabExecutorV2NetworkInspection(plan, observed), {
    message: "lab_executor_v2_network_inspection_invalid",
  });
});
