import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { cleanupLabExecutorV2Support } from "./lab-executor-v2-support-cleanup.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const IDS = { fixture: "1".repeat(64), proxy: "2".repeat(64), executor: "3".repeat(64), fixtureNetwork: "a".repeat(64), browserNetwork: "b".repeat(64), sentinel: "c".repeat(64) };

function resources(includeExecutor = false) {
  const containers = [
    { id: IDS.fixture, name: PLAN.names.fixture, runId: RUN_ID, role: "fixture", state: "created" },
    { id: IDS.proxy, name: PLAN.names.proxy, runId: RUN_ID, role: "proxy", state: "running" },
  ];
  if (includeExecutor) containers.push({ id: IDS.executor, name: PLAN.names.executor, runId: RUN_ID, role: "public-audit-executor-v2", state: "running" });
  return {
    containers,
    networks: [
      { id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, runId: RUN_ID, role: "fixture-network", driver: "bridge", scope: "local", internal: true, containerIds: [] },
      { id: IDS.browserNetwork, name: PLAN.names.browserNetwork, runId: RUN_ID, role: "browser-network", driver: "bridge", scope: "local", internal: true, containerIds: [] },
    ],
    sentinel: { id: IDS.sentinel, name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, type: "network", driver: "bridge", scope: "local", internal: true, containerIds: [], labelValue: "preserve-until-verified", hasRunLabel: false, hasRoleLabel: false },
  };
}

function containerProjection(resource) {
  return { id: resource.id, name: resource.name, runId: resource.runId, role: resource.role, state: resource.state };
}

function networkProjection(resource) {
  return { id: resource.id, name: resource.name, runId: resource.runId, role: resource.role, driver: resource.driver, scope: resource.scope, internal: resource.internal, containerIds: [...resource.containerIds] };
}

function sentinelProjection(resource) {
  return { id: resource.id, name: resource.name, type: resource.type, driver: resource.driver, scope: resource.scope, internal: resource.internal, containerIds: [...resource.containerIds], labelValue: resource.labelValue, hasRunLabel: resource.hasRunLabel, hasRoleLabel: resource.hasRoleLabel };
}

function operationsFor(manifest, overrides = {}) {
  const calls = [];
  const goneContainers = new Set();
  const goneNetworks = new Set();
  const containerMap = new Map(manifest.containers.map((item) => [item.id, item]));
  const networkMap = new Map(manifest.networks.map((item) => [item.id, item]));
  const inv = () => ({ containers: [...containerMap.values()].filter(({ id }) => !goneContainers.has(id)).map(({ id, name, role }) => ({ id, name, role })), networks: [...networkMap.values()].filter(({ id }) => !goneNetworks.has(id)).map(({ id, name, role }) => ({ id, name, role })) });
  const canonicalResource = (descriptor, gone, resourceType) => !descriptor || gone.has(descriptor.id)
    ? { absent: true }
    : { absent: false, id: descriptor.id, name: descriptor.name, resourceType,
      runLabelMatches: true, roleLabelMatches: true, sentinelLabelMatches: false };
  const ops = {
    calls,
    listRunInventory: async ({ runId, timeoutMs }) => { calls.push(["inventory", runId, timeoutMs]); return inv(); },
    inspectCanonicalNames: async ({ runId, timeoutMs }) => {
      calls.push(["canonical-names", runId, timeoutMs]);
      return {
        containers: {
          fixture: canonicalResource(containerMap.get(IDS.fixture), goneContainers, "container"),
          proxy: canonicalResource(containerMap.get(IDS.proxy), goneContainers, "container"),
          executor: canonicalResource(containerMap.get(IDS.executor), goneContainers, "container"),
        },
        networks: {
          "fixture-network": canonicalResource(networkMap.get(IDS.fixtureNetwork), goneNetworks, "network"),
          "browser-network": canonicalResource(networkMap.get(IDS.browserNetwork), goneNetworks, "network"),
        },
      };
    },
    inspectContainer: async ({ id, timeoutMs }) => { calls.push(["inspect-container", id, timeoutMs]); return goneContainers.has(id) ? { absent: true } : containerProjection(containerMap.get(id)); },
    stopContainer: async ({ id, stopSeconds, timeoutMs }) => { calls.push(["stop", id, stopSeconds, timeoutMs]); const item = containerMap.get(id); if (item) item.state = "exited"; },
    removeContainer: async ({ id, force, timeoutMs }) => { calls.push(["remove-container", id, force, timeoutMs]); goneContainers.add(id); },
    inspectNetwork: async ({ id, timeoutMs }) => { calls.push(["inspect-network", id, timeoutMs]); if (goneNetworks.has(id) || id === IDS.sentinel && ops.sentinelGone) return { absent: true }; if (id === IDS.sentinel) return sentinelProjection(manifest.sentinel); return networkProjection(networkMap.get(id)); },
    removeNetwork: async ({ id, timeoutMs }) => { calls.push(["remove-network", id, timeoutMs]); if (id === IDS.sentinel) ops.sentinelGone = true; else goneNetworks.add(id); },
    ...overrides,
  };
  return ops;
}

test("cleanup stops/removes by exact ID in reverse creation order, verifies inventories, then removes sentinel", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest);
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, true);
  assert.equal(result.sentinelPreserved, false);
  assert.deepEqual(result.removedContainers, [{ id: IDS.proxy, role: "proxy" }, { id: IDS.fixture, role: "fixture" }]);
  assert.deepEqual(result.removedNetworks, [{ id: IDS.browserNetwork, role: "browser-network" }, { id: IDS.fixtureNetwork, role: "fixture-network" }]);
  assert.equal(result.inventoryEmpty, true);
  const names = operations.calls.map(([name]) => name);
  assert.deepEqual(names.slice(0, 2), ["inventory", "canonical-names"]);
  assert.ok(names.indexOf("stop") < names.indexOf("remove-container"));
  assert.ok(names.lastIndexOf("inventory") < names.indexOf("inspect-network", names.lastIndexOf("remove-network") + 1));
  assert.ok(names.indexOf("canonical-names") < names.indexOf("stop"));
  assert.ok(names.lastIndexOf("canonical-names") > names.lastIndexOf("inventory"));
  assert.ok(names.lastIndexOf("canonical-names") < names.lastIndexOf("inspect-network"));
  for (const call of operations.calls) {
    if (["inventory", "inspect-container", "remove-container", "inspect-network", "remove-network"].includes(call[0])) assert.equal(call.at(-1), 15000);
  }
  assert.ok(operations.calls.some((call) => call[0] === "stop" && call[1] === IDS.proxy && call[2] === 3));
  assert.ok(operations.calls.filter((call) => call[0] === "remove-container" || call[0] === "remove-network").every((call) => call[1] !== "--filter" && /^[a-f0-9]{64}$/u.test(call[1])));
});

test("executor cleanup runs before proxy and fixture and removes sentinel only after all run resources are absent", async () => {
  const manifest = resources(true);
  const operations = operationsFor(manifest);
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, true);
  assert.deepEqual(result.removedContainers, [
    { id: IDS.executor, role: "public-audit-executor-v2" },
    { id: IDS.proxy, role: "proxy" },
    { id: IDS.fixture, role: "fixture" },
  ]);
  const removals = operations.calls.filter(([name]) => name === "remove-container").map(([, id]) => id);
  assert.deepEqual(removals, [IDS.executor, IDS.proxy, IDS.fixture]);
  const sentinelRemoval = operations.calls.findIndex(([name, id]) => name === "remove-network" && id === IDS.sentinel);
  assert.ok(sentinelRemoval > operations.calls.findLastIndex(([name]) => name === "remove-network" && name !== "remove-network"));
  assert.ok(sentinelRemoval > operations.calls.findLastIndex(([name, id]) => name === "remove-network" && id !== IDS.sentinel));
  assert.ok(operations.calls.slice(sentinelRemoval + 1).some(([name, id]) => name === "inspect-network" && id === IDS.sentinel));
});

test("run inventory executor without an ownership manifest blocks all cleanup and preserves sentinel", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest, {
    listRunInventory: async () => ({ containers: [{ id: IDS.executor, name: PLAN.names.executor, role: "public-audit-executor-v2" }], networks: [] }),
  });
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.ok(result.failures.includes("inventory_unregistered_resource"));
  assert.equal(operations.calls.some(([name]) => ["stop", "remove-container", "remove-network"].includes(name)), false);
});

test("malformed manifest blocks every mutation even when inventory omits the malformed descriptor", async () => {
  const manifest = resources();
  manifest.containers.push({ ...manifest.containers[0], id: "d".repeat(64), name: "malformed-duplicate-role" });
  const operations = operationsFor(manifest, {
    listRunInventory: async () => ({
      containers: [{ id: IDS.proxy, name: PLAN.names.proxy, role: "proxy" }],
      networks: manifest.networks.map(({ id, name, role }) => ({ id, name, role })),
    }),
  });
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.ok(result.failures.includes("manifest_invalid"));
  assert.equal(operations.calls.some(([name]) => ["stop", "remove-container", "remove-network"].includes(name)), false);
});

test("foreign canonical name fails preflight before any cleanup mutation", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest, {
    inspectCanonicalNames: async ({ runId, timeoutMs }) => {
      operations.calls.push(["canonical-names", runId, timeoutMs]);
      return {
        containers: {
          fixture: { absent: false, id: "d".repeat(64), name: PLAN.names.fixture, resourceType: "container", runLabelMatches: false, roleLabelMatches: false, sentinelLabelMatches: false },
          proxy: { absent: false, id: IDS.proxy, name: PLAN.names.proxy, resourceType: "container", runLabelMatches: true, roleLabelMatches: true, sentinelLabelMatches: false },
          executor: { absent: true },
        },
        networks: {
          "fixture-network": { absent: false, id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, resourceType: "network", runLabelMatches: true, roleLabelMatches: true, sentinelLabelMatches: false },
          "browser-network": { absent: false, id: IDS.browserNetwork, name: PLAN.names.browserNetwork, resourceType: "network", runLabelMatches: true, roleLabelMatches: true, sentinelLabelMatches: false },
        },
      };
    },
  });
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.ok(result.failures.includes("canonical_name_present"));
  assert.equal(operations.calls.some(([name]) => ["stop", "remove-container", "remove-network"].includes(name)), false);
});

test("cleanup is idempotent when registered resources are already absent", async () => {
  const manifest = resources();
  let sentinelGone = false;
  const operations = operationsFor(manifest, {
    inspectCanonicalNames: async ({ runId, timeoutMs }) => {
      operations.calls.push(["canonical-names", runId, timeoutMs]);
      return { containers: { fixture: { absent: true }, proxy: { absent: true }, executor: { absent: true } },
        networks: { "fixture-network": { absent: true }, "browser-network": { absent: true } } };
    },
    inspectContainer: async () => ({ absent: true }),
    inspectNetwork: async ({ id }) => id === IDS.sentinel ? sentinelGone ? { absent: true } : sentinelProjection(manifest.sentinel) : ({ absent: true }),
    listRunInventory: async () => ({ containers: [], networks: [] }),
  });
  operations.removeNetwork = async ({ id, timeoutMs }) => { operations.calls.push(["remove-network", id, timeoutMs]); if (id === IDS.sentinel) sentinelGone = true; };
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, true);
  assert.equal(result.sentinelPreserved, false);
  assert.deepEqual(result.removedContainers, []);
  assert.deepEqual(result.removedNetworks, []);
  assert.equal(result.inventoryEmpty, true);
});

test("preserveSentinel removes validated support resources but always keeps the sentinel", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest);
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations, preserveSentinel: true });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.equal(result.inventoryEmpty, true);
  assert.deepEqual(result.removedContainers.map(({ role }) => role), ["proxy", "fixture"]);
  assert.deepEqual(result.removedNetworks.map(({ role }) => role), ["browser-network", "fixture-network"]);
  assert.ok(result.failures.includes("sentinel_preserved_by_request"));
  assert.ok(!operations.calls.some((call) => call[0] === "remove-network" && call[1] === IDS.sentinel));
});

test("invalid preserveSentinel flag fails closed before touching resources", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest);
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations, preserveSentinel: "yes" });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.ok(operations.calls.length === 0);
});

test("unregistered run resources are never deleted and preserve the sentinel", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest, {
    listRunInventory: async () => ({ containers: [{ id: "d".repeat(64), name: "unexpected", role: "proxy" }], networks: [] }),
  });
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.ok(result.failures.includes("inventory_unregistered_resource"));
  assert.ok(!operations.calls.some((call) => call[0] === "remove-container" && [IDS.fixture, IDS.proxy].includes(call[1])));
  assert.ok(!operations.calls.some((call) => call[0] === "remove-container" && call[1] === "d".repeat(64)));
  assert.ok(!operations.calls.some((call) => call[0] === "remove-network" && call[1] === IDS.sentinel));
});

test("ownership mismatch prevents mutation of that container but permits safe peers and keeps sentinel", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest, {
    inspectContainer: async ({ id }) => id === IDS.proxy ? { ...containerProjection(manifest.containers[1]), role: "other" } : containerProjection(manifest.containers[0]),
  });
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.ok(!operations.calls.some((call) => call[0] === "stop" && call[1] === IDS.proxy));
  assert.ok(operations.calls.some((call) => call[0] === "remove-container" && call[1] === IDS.fixture));
  assert.ok(!operations.calls.some((call) => call[0] === "remove-network"));
});

test("container stop failure allows other safe containers but skips networks and sentinel", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest, { stopContainer: async () => { throw new Error("secret stderr"); } });
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.ok(result.failures.includes("container_stop_failed"));
  assert.ok(!JSON.stringify(result).includes("secret stderr"));
  assert.ok(!operations.calls.some((call) => call[0] === "remove-container" && call[1] === IDS.proxy));
  assert.ok(operations.calls.some((call) => call[0] === "remove-container" && call[1] === IDS.fixture));
  assert.ok(!operations.calls.some((call) => call[0] === "remove-network"));
});

test("stop timeout reinspects before removal and removes only after a terminal state is confirmed", async (t) => {
  await t.test("timeout but inspection confirms exited", async () => {
    const manifest = resources();
    const operations = operationsFor(manifest, {
      stopContainer: async ({ id }) => { operations.calls.push(["stop-timeout", id]); manifest.containers[1].state = "exited"; throw new Error("timeout with noisy output"); },
    });
    const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
    const names = operations.calls.map(([name]) => name);
    const stopIndex = names.indexOf("stop-timeout");
    assert.ok(names.indexOf("inspect-container", stopIndex + 1) < names.indexOf("remove-container", stopIndex + 1));
    assert.ok(operations.calls.some((call) => call[0] === "remove-container" && call[1] === IDS.proxy));
    assert.equal(result.cleanupComplete, false);
    assert.equal(result.sentinelPreserved, true);
    assert.ok(result.failures.includes("container_stop_failed"));
    assert.ok(!JSON.stringify(result).includes("timeout with noisy output"));
  });

  await t.test("timeout and inspection still shows running", async () => {
    const manifest = resources();
    const operations = operationsFor(manifest, {
      stopContainer: async ({ id }) => { operations.calls.push(["stop-timeout", id]); throw new Error("uncertain"); },
      inspectContainer: async ({ id }) => id === IDS.proxy
        ? containerProjection(manifest.containers[1])
        : containerProjection(manifest.containers[0]),
    });
    const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
    assert.ok(!operations.calls.some((call) => call[0] === "remove-container" && call[1] === IDS.proxy));
    assert.ok(operations.calls.some((call) => call[0] === "remove-container" && call[1] === IDS.fixture));
    assert.equal(result.sentinelPreserved, true);
  });
});

test("network with endpoints is never removed", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest, {
    inspectNetwork: async ({ id }) => id === IDS.browserNetwork ? { ...networkProjection(manifest.networks[1]), containerIds: [IDS.proxy] } : id === IDS.sentinel ? sentinelProjection(manifest.sentinel) : networkProjection(manifest.networks[0]),
  });
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.ok(!operations.calls.some((call) => call[0] === "remove-network" && call[1] === IDS.browserNetwork));
});

test("network and sentinel identity mutations prevent their removal", async (t) => {
  const networkMutations = [
    ["id", (value) => ({ ...value, id: "d".repeat(64) })],
    ["name", (value) => ({ ...value, name: "unexpected-network" })],
    ["runId", (value) => ({ ...value, runId: "00000000-0000-4000-8000-000000000000" })],
    ["role", (value) => ({ ...value, role: "unexpected-role" })],
    ["driver", (value) => ({ ...value, driver: "overlay" })],
    ["scope", (value) => ({ ...value, scope: "swarm" })],
    ["internal", (value) => ({ ...value, internal: false })],
  ];
  for (const [field, mutate] of networkMutations) {
    await t.test(`network ${field}`, async () => {
      const manifest = resources();
      const operations = operationsFor(manifest, {
        inspectNetwork: async ({ id }) => id === IDS.browserNetwork
          ? mutate(networkProjection(manifest.networks[1]))
          : id === IDS.sentinel ? sentinelProjection(manifest.sentinel) : networkProjection(manifest.networks[0]),
      });
      const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
      assert.equal(result.sentinelPreserved, true);
      assert.ok(!operations.calls.some((call) => call[0] === "remove-network" && call[1] === IDS.browserNetwork));
      assert.ok(!operations.calls.some((call) => call[0] === "remove-network" && call[1] === IDS.sentinel));
    });
  }

  const sentinelMutations = [
    ["type", (value) => ({ ...value, type: "container" })],
    ["id", (value) => ({ ...value, id: "d".repeat(64) })],
    ["name", (value) => ({ ...value, name: "unexpected-sentinel" })],
    ["driver", (value) => ({ ...value, driver: "overlay" })],
    ["scope", (value) => ({ ...value, scope: "swarm" })],
    ["internal", (value) => ({ ...value, internal: false })],
    ["containerIds", (value) => ({ ...value, containerIds: [IDS.fixture] })],
    ["labelValue", (value) => ({ ...value, labelValue: "other" })],
    ["hasRunLabel", (value) => ({ ...value, hasRunLabel: true })],
    ["hasRoleLabel", (value) => ({ ...value, hasRoleLabel: true })],
  ];
  for (const [field, mutate] of sentinelMutations) {
    await t.test(`sentinel ${field}`, async () => {
      const manifest = resources();
      const operations = operationsFor(manifest, {
        inspectNetwork: async ({ id }) => id === IDS.sentinel
          ? mutate(sentinelProjection(manifest.sentinel))
          : networkProjection(manifest.networks.find(({ id: networkId }) => networkId === id)),
      });
      const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
      assert.equal(result.sentinelPreserved, true);
      assert.ok(!operations.calls.some((call) => call[0] === "remove-network" && call[1] === IDS.sentinel));
    });
  }
});

test("failed final inventory or sentinel verification preserves sentinel without leaking errors", async (t) => {
  for (const failureStage of ["inventory", "sentinel"]) {
    await t.test(failureStage, async () => {
      const manifest = resources();
      let inventoryCalls = 0;
      const operations = operationsFor(manifest, {
        listRunInventory: async () => {
          inventoryCalls += 1;
          if (failureStage === "inventory" && inventoryCalls > 1) throw new Error("credential-like raw error");
          return { containers: [], networks: [] };
        },
        inspectNetwork: async ({ id }) => {
          if (id === IDS.sentinel && failureStage === "sentinel") return { ...sentinelProjection(manifest.sentinel), hasRoleLabel: true };
          if (id === IDS.sentinel && operationsSentinelGone) return { absent: true };
          return { absent: true };
        },
      });
      let operationsSentinelGone = false;
      operations.removeNetwork = async ({ id }) => { operations.calls.push(["remove-network", id, 15000]); if (id === IDS.sentinel) operationsSentinelGone = true; };
      const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
      assert.equal(result.cleanupComplete, false);
      assert.equal(result.sentinelPreserved, true);
      assert.ok(!JSON.stringify(result).includes("credential-like raw error"));
      assert.ok(!operations.calls.some((call) => call[0] === "remove-network" && call[1] === IDS.sentinel));
    });
  }
});

test("canonical names must be confirmed absent immediately before sentinel removal", async (t) => {
  for (const [name, result] of [
    ["canonical resource with wrong/missing ownership labels", { containers: { fixture: { absent: false }, proxy: { absent: true } }, networks: { "fixture-network": { absent: true }, "browser-network": { absent: true } } }],
    ["canonical name inspection with missing role", { containers: { fixture: { absent: true } }, networks: { "fixture-network": { absent: true }, "browser-network": { absent: true } } }],
  ]) {
    await t.test(name, async () => {
      const manifest = resources();
      const operations = operationsFor(manifest, { inspectCanonicalNames: async ({ runId, timeoutMs }) => {
        operations.calls.push(["canonical-names", runId, timeoutMs]);
        return result;
      } });
      const cleaned = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
      assert.equal(cleaned.cleanupComplete, false);
      assert.equal(cleaned.sentinelPreserved, true);
      assert.ok(cleaned.failures.includes("canonical_name_present"));
      assert.ok(!operations.calls.some((call) => call[0] === "remove-network" && call[1] === IDS.sentinel));
    });
  }

  await t.test("canonical absence inspection error", async () => {
    const manifest = resources();
    const operations = operationsFor(manifest, { inspectCanonicalNames: async () => { throw new Error("raw inspection failure"); } });
    const cleaned = await cleanupLabExecutorV2Support({ plan: PLAN, resources: manifest, operations });
    assert.equal(cleaned.cleanupComplete, false);
    assert.equal(cleaned.sentinelPreserved, true);
    assert.ok(cleaned.failures.includes("canonical_name_inspection_failed"));
    assert.ok(!JSON.stringify(cleaned).includes("raw inspection failure"));
    assert.ok(!operations.calls.some((call) => call[0] === "remove-network" && call[1] === IDS.sentinel));
  });
});

test("invalid plan fails closed, while an invalid manifest identity is never mutated", async () => {
  const manifest = resources();
  const operations = operationsFor(manifest);
  const invalidPlan = await cleanupLabExecutorV2Support({ plan: { ...PLAN, runId: "bad" }, resources: manifest, operations });
  assert.equal(invalidPlan.cleanupComplete, false);
  assert.ok(!operations.calls.some((call) => call[0] === "stop" || call[0].startsWith("remove-")));

  const malformed = { ...manifest, containers: manifest.containers.map((item) => ({ ...item })) };
  malformed.containers[0].id = "short-id";
  const result = await cleanupLabExecutorV2Support({ plan: PLAN, resources: malformed, operations });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.ok(!operations.calls.some((call) => (call[0] === "stop" || call[0] === "remove-container") && call[1] === "short-id"));
  assert.ok(!operations.calls.some((call) => call[0] === "remove-container"));
});
