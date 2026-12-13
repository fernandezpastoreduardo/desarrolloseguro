import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import { createLabExecutorV2SupportRunCoordinator } from "./lab-executor-v2-support-run-coordinator.mjs";
import { createdSupportSnapshot, rawCreatedSupportNetworkInspection } from "./lab-executor-v2-support-run-fixtures.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });
const SENTINEL_NAME = `public-audit-v2-cleanup-sentinel-${RUN_ID}`;

function rawSentinel() {
  return { Id: "c".repeat(64), Name: SENTINEL_NAME, Driver: "bridge", Scope: "local", Internal: true, Containers: {}, Labels: { "org.desarrolloseguro.lab.sentinel": "preserve-until-verified" } };
}

function invalidSentinel() {
  return { ...rawSentinel(), Labels: { "org.desarrolloseguro.lab.sentinel": "other" } };
}

function rawFixtureNetwork({ wrongLabel = false } = {}) {
  return {
    Name: PLAN.names.fixtureNetwork,
    Id: "a".repeat(64),
    Created: "2026-12-13T02:00:00.000000000Z",
    Scope: "local",
    Driver: "bridge",
    EnableIPv4: true,
    EnableIPv6: false,
    IPAM: { Driver: "default", Options: null, Config: [{ Subnet: ADDRESSES.fixtureNetwork.subnet, Gateway: ADDRESSES.fixtureNetwork.gateway }] },
    Internal: true,
    Attachable: false,
    Ingress: false,
    ConfigFrom: { Network: "" },
    ConfigOnly: false,
    Containers: {},
    Options: { "com.docker.network.enable_ipv4": "true", "com.docker.network.enable_ipv6": "false" },
    Labels: { "org.desarrolloseguro.lab.run": wrongLabel ? "00000000-0000-4000-8000-000000000000" : RUN_ID, "org.desarrolloseguro.lab.role": "fixture-network" },
  };
}

function baseOperations(overrides = {}) {
  const calls = [];
  const operations = {
    calls,
    preflight: async (input) => { calls.push(["preflight", input]); return { valid: true }; },
    listRunInventory: async (input) => { calls.push(["inventory", input]); return { containers: [], networks: [] }; },
    inspectCanonicalResource: async (input) => { calls.push(["canonical", input]); return { absent: true }; },
    inspectResource: async (input) => { calls.push(["inspect", input]); return { absent: true }; },
    inspectImage: async (input) => { calls.push(["image", input]); return { present: true, id: input.imageId }; },
    listNetworkIpam: async (input) => { calls.push(["ipam", input]); return []; },
    prepareCertificates: async (input) => {
      calls.push(["certificates", input]);
      return { certificateDirectory: `/private/tmp/public-audit-v2-${RUN_ID}/certificates`, fixtureIdentity: { uid: 501, gid: 20 } };
    },
    removeCertificates: async (input) => { calls.push(["remove-certificates", input]); },
    discardPreparedCertificates: async (input) => { calls.push(["discard-certificates", input]); },
    createSentinel: async (input) => { calls.push(["sentinel-create", input]); throw new Error("lost response"); },
    createNetwork: async (input) => { calls.push(["network-create", input]); return "a".repeat(64); },
    createContainer: async (input) => { calls.push(["container-create", input]); return "1".repeat(64); },
    cleanup: async (input) => { calls.push(["cleanup", input]); return { cleanupComplete: true, sentinelPreserved: false, inventoryEmpty: true }; },
    ...overrides,
  };
  return operations;
}

test("preflights the sentinel exact name and all canonical names before any filesystem or Docker mutation", async () => {
  const operations = baseOperations({
    inspectCanonicalResource: async (input) => {
      operations.calls.push(["canonical", input]);
      return input.name === `public-audit-v2-cleanup-sentinel-${RUN_ID}`
        ? { Id: "c".repeat(64), Name: input.name, Driver: "bridge", Scope: "local", Internal: true, Containers: {}, Labels: { "org.desarrolloseguro.lab.sentinel": "preserve-until-verified" } }
        : { absent: true };
    },
  });
  const result = await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations });
  assert.equal(result.status, "failed");
  assert.equal(result.runId, RUN_ID);
  assert.equal(result.failureCode, "support_run_canonical_name_occupied");
  assert.equal(operations.calls.some(([name]) => name === "certificates" || name === "sentinel-create"), false);
  const exactNames = operations.calls.filter(([name]) => name === "canonical").map(([, input]) => input.name);
  assert.deepEqual(exactNames, [
    `public-audit-v2-cleanup-sentinel-${RUN_ID}`,
    PLAN.names.fixtureNetwork,
    PLAN.names.browserNetwork,
    PLAN.names.fixture,
    PLAN.names.proxy,
  ]);
});

test("bounds operation timeouts and never passes cancellation to read-only inspections or cleanup", async () => {
  const controller = new globalThis.AbortController();
  const operations = baseOperations({
    createSentinel: async (input) => { operations.calls.push(["sentinel-create", input]); throw new Error("unavailable"); },
  });
  await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations, signal: controller.signal });
  for (const [name, input] of operations.calls) {
    if (["preflight", "inventory", "canonical", "image", "ipam", "inspect", "cleanup", "remove-certificates", "discard-certificates"].includes(name)) {
      assert.equal(input.timeoutMs, 15000, `${name} timeout`);
      assert.equal(Object.hasOwn(input, "signal"), false, `${name} signal`);
    }
    if (["sentinel-create", "network-create", "container-create", "certificates"].includes(name)) assert.equal(input.signal, controller.signal);
  }
});

test("malformed certificate envelope uses scoped discard port without trusting identity", async () => {
  const operations = baseOperations({
    prepareCertificates: async () => ({ certificateDirectory: `/private/tmp/public-audit-v2-${RUN_ID}/certificates`, fixtureIdentity: { uid: 0, gid: 0 }, privateKey: "never returned" }),
  });
  const result = await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations });
  assert.equal(result.failureCode, "support_run_certificate_failed");
  assert.ok(operations.calls.some(([name, input]) => name === "discard-certificates" && input.candidateDirectory.endsWith(`/public-audit-v2-${RUN_ID}/certificates`)));
  assert.equal(operations.calls.some(([name]) => name === "remove-certificates" || name === "sentinel-create"), false);
  assert.equal(JSON.stringify(result).includes("never returned"), false);
});

test("reconciles an applied sentinel after a lost response and retries cleanup idempotently", async () => {
  let cleanupCalls = 0;
  let sentinelApplied = false;
  const operations = baseOperations({
    createSentinel: async (input) => { operations.calls.push(["sentinel-create", input]); sentinelApplied = true; throw new Error("lost output after apply"); },
    inspectCanonicalResource: async (input) => {
      operations.calls.push(["canonical", input]);
      return input.name === SENTINEL_NAME && sentinelApplied ? rawSentinel() : { absent: true };
    },
    inspectResource: async (input) => { operations.calls.push(["inspect", input]); return rawSentinel(); },
    cleanup: async (input) => {
      operations.calls.push(["cleanup", input]);
      cleanupCalls += 1;
      return cleanupCalls === 1
        ? { cleanupComplete: false, sentinelPreserved: true, inventoryEmpty: false }
        : { cleanupComplete: true, sentinelPreserved: false, inventoryEmpty: true };
    },
  });
  const result = await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations });
  assert.equal(result.status, "failed");
  assert.equal(result.runId, RUN_ID);
  assert.equal(result.sentinelPreserved, true);
  assert.equal(result.cleanupComplete, false);
  assert.equal(operations.calls.some(([name]) => name === "remove-certificates"), false);
  assert.equal(result.handle !== undefined, true);

  const [first, second] = await Promise.all([result.handle.close(), result.handle.close()]);
  assert.deepEqual(first, second);
  assert.equal(first.cleanupComplete, true);
  assert.equal(cleanupCalls, 2);
  assert.equal(operations.calls.filter(([name]) => name === "remove-certificates").length, 1);
  assert.equal((await result.handle.close()).cleanupComplete, true);
});

test("an unowned sentinel name collision remains untouched and retains certificates", async () => {
  let sentinelApplied = false;
  const operations = baseOperations({
    createSentinel: async (input) => { operations.calls.push(["sentinel-create", input]); sentinelApplied = true; return "c".repeat(64); },
    inspectResource: async (input) => { operations.calls.push(["inspect", input]); return invalidSentinel(); },
    inspectCanonicalResource: async (input) => {
      operations.calls.push(["canonical", input]);
      return input.name === SENTINEL_NAME && sentinelApplied ? invalidSentinel() : { absent: true };
    },
  });
  const result = await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations });
  assert.equal(result.failureCode, "support_run_sentinel_invalid");
  assert.equal(result.sentinelPreserved, true);
  assert.equal(operations.calls.some(([name]) => name === "cleanup" || name === "remove-certificates"), false);
  assert.equal(result.resources.networks.length, 0);
});

test("cancellation after certificate preparation cleans the safe temporary directory without creating sentinel", async () => {
  const controller = new globalThis.AbortController();
  const operations = baseOperations({
    prepareCertificates: async (input) => {
      operations.calls.push(["certificates", input]);
      controller.abort();
      return { certificateDirectory: `/private/tmp/public-audit-v2-${RUN_ID}/certificates`, fixtureIdentity: { uid: 501, gid: 20 } };
    },
  });
  const result = await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations, signal: controller.signal });
  assert.equal(result.failureCode, "support_run_aborted");
  assert.equal(result.cleanupComplete, false);
  assert.equal(operations.calls.some(([name]) => name === "sentinel-create"), false);
  assert.equal(operations.calls.some(([name]) => name === "remove-certificates"), true);
});

test("recovers an ambiguous network create only after run inventory and strict per-resource validation", async () => {
  let sentinelApplied = false;
  let networkApplied = false;
  let cleanupManifest;
  const operations = baseOperations({
    createSentinel: async (input) => { operations.calls.push(["sentinel-create", input]); sentinelApplied = true; return "c".repeat(64); },
    createNetwork: async (input) => { operations.calls.push(["network-create", input]); networkApplied = true; throw new Error("lost create response"); },
    listRunInventory: async (input) => {
      operations.calls.push(["inventory", input]);
      return networkApplied
        ? { containers: [], networks: [{ id: "a".repeat(64), name: PLAN.names.fixtureNetwork, role: "fixture-network" }] }
        : { containers: [], networks: [] };
    },
    inspectCanonicalResource: async (input) => {
      operations.calls.push(["canonical", input]);
      if (input.name === SENTINEL_NAME && sentinelApplied) return rawSentinel();
      if (input.name === PLAN.names.fixtureNetwork && networkApplied) return rawFixtureNetwork();
      return { absent: true };
    },
    inspectResource: async (input) => {
      operations.calls.push(["inspect", input]);
      if (input.id === "c".repeat(64)) return rawSentinel();
      if (input.id === "a".repeat(64)) return rawFixtureNetwork();
      return { absent: true };
    },
    cleanup: async (input) => {
      operations.calls.push(["cleanup", input]);
      cleanupManifest = input.resources;
      return { cleanupComplete: false, sentinelPreserved: true, inventoryEmpty: false };
    },
  });
  const result = await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations });
  assert.equal(result.status, "failed");
  assert.equal(result.failureCode, "support_run_network_create_failed");
  assert.deepEqual(cleanupManifest.networks.map(({ role }) => role), ["fixture-network"]);
  assert.equal(cleanupManifest.sentinel.id, "c".repeat(64));
  assert.equal(result.sentinelPreserved, true);
  assert.equal(operations.calls.some(([name]) => name === "container-create"), false);
  assert.equal(JSON.stringify(result).includes("lost create response"), false);
});

test("a canonical name with a mismatched run label is never adopted or added to cleanup", async () => {
  let sentinelApplied = false;
  let networkApplied = false;
  let cleanupManifest;
  const operations = baseOperations({
    createSentinel: async (input) => { operations.calls.push(["sentinel-create", input]); sentinelApplied = true; return "c".repeat(64); },
    createNetwork: async (input) => { operations.calls.push(["network-create", input]); networkApplied = true; throw new Error("lost output"); },
    listRunInventory: async (input) => {
      operations.calls.push(["inventory", input]);
      return networkApplied ? { containers: [], networks: [{ id: "a".repeat(64), name: PLAN.names.fixtureNetwork, role: "fixture-network" }] } : { containers: [], networks: [] };
    },
    inspectCanonicalResource: async (input) => {
      operations.calls.push(["canonical", input]);
      if (input.name === SENTINEL_NAME && sentinelApplied) return rawSentinel();
      if (input.name === PLAN.names.fixtureNetwork && networkApplied) return rawFixtureNetwork({ wrongLabel: true });
      return { absent: true };
    },
    inspectResource: async (input) => input.id === "c".repeat(64) ? rawSentinel() : rawFixtureNetwork({ wrongLabel: true }),
    cleanup: async (input) => {
      operations.calls.push(["cleanup", input]);
      cleanupManifest = input.resources;
      return { cleanupComplete: true, sentinelPreserved: false, inventoryEmpty: true };
    },
  });
  const result = await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations });
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.equal(operations.calls.find(([name]) => name === "cleanup")[1].preserveSentinel, true);
  assert.equal(operations.calls.some(([name]) => name === "remove-certificates"), false);
  assert.deepEqual(cleanupManifest.networks, []);
  assert.equal(cleanupManifest.containers.length, 0);
  assert.equal(JSON.stringify(result).includes("wrongLabel"), false);
});

test("creates the complete support-created receipt in order without starting or connecting containers", async () => {
  const rawNetworks = rawCreatedSupportNetworkInspection();
  const rawContainers = { fixture: createdSupportSnapshot("fixture"), proxy: createdSupportSnapshot("proxy") };
  const operations = baseOperations({
    createSentinel: async (input) => { operations.calls.push(["sentinel-create", input]); return "c".repeat(64); },
    createNetwork: async (input) => {
      operations.calls.push(["network-create", input]);
      return input.name === PLAN.names.fixtureNetwork ? "a".repeat(64) : "b".repeat(64);
    },
    createContainer: async (input) => { operations.calls.push(["container-create", input]); return input.role === "fixture" ? "1".repeat(64) : "2".repeat(64); },
    inspectResource: async (input) => {
      operations.calls.push(["inspect", input]);
      if (input.kind === "network" && input.id === "c".repeat(64)) return rawSentinel();
      if (input.kind === "network") return rawNetworks.find(({ Id }) => Id === input.id);
      return rawContainers[input.id === "1".repeat(64) ? "fixture" : "proxy"];
    },
  });
  const result = await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations });
  assert.equal(result.status, "support-created", JSON.stringify(result));
  assert.equal(result.handle.runId, RUN_ID);
  assert.ok(result.receipt.valid);
  assert.deepEqual(result.resources.networks.map(({ role }) => role), ["fixture-network", "browser-network"]);
  assert.deepEqual(result.resources.containers.map(({ role }) => role), ["fixture", "proxy"]);
  const mutationOrder = operations.calls.map(([name]) => name).filter((name) => ["sentinel-create", "network-create", "container-create"].includes(name));
  assert.deepEqual(mutationOrder, ["sentinel-create", "network-create", "network-create", "container-create", "container-create"]);
  assert.equal(operations.calls.some(([name]) => name === "start" || name === "connect"), false);
  assert.deepEqual(await result.handle.close(), {
    cleanupComplete: true,
    sentinelPreserved: false,
    inventoryEmpty: true,
  });
});

test("recovers a fixture create applied before the response was lost and completes the receipt", async () => {
  const rawNetworks = rawCreatedSupportNetworkInspection();
  const rawContainers = { fixture: createdSupportSnapshot("fixture"), proxy: createdSupportSnapshot("proxy") };
  let sentinelApplied = false;
  let fixtureApplied = false;
  const operations = baseOperations({
    createSentinel: async (input) => { operations.calls.push(["sentinel-create", input]); sentinelApplied = true; return "c".repeat(64); },
    createNetwork: async (input) => {
      operations.calls.push(["network-create", input]);
      return input.name === PLAN.names.fixtureNetwork ? "a".repeat(64) : "b".repeat(64);
    },
    createContainer: async (input) => {
      operations.calls.push(["container-create", input]);
      if (input.role === "fixture") { fixtureApplied = true; throw new Error("lost fixture create response"); }
      return "2".repeat(64);
    },
    listRunInventory: async (input) => {
      operations.calls.push(["inventory", input]);
      return fixtureApplied ? { containers: [{ id: "1".repeat(64), name: PLAN.names.fixture, role: "fixture" }], networks: [] } : { containers: [], networks: [] };
    },
    inspectCanonicalResource: async (input) => {
      operations.calls.push(["canonical", input]);
      if (input.name === SENTINEL_NAME && sentinelApplied) return rawSentinel();
      if (input.kind === "container" && input.name === PLAN.names.fixture && fixtureApplied) return rawContainers.fixture;
      return { absent: true };
    },
    inspectResource: async (input) => {
      operations.calls.push(["inspect", input]);
      if (input.kind === "network" && input.id === "c".repeat(64)) return rawSentinel();
      if (input.kind === "network") return rawNetworks.find(({ Id }) => Id === input.id);
      return rawContainers[input.id === "1".repeat(64) ? "fixture" : "proxy"];
    },
  });
  const result = await createLabExecutorV2SupportRunCoordinator({ runId: RUN_ID, imageId: IMAGE_ID, operations });
  assert.equal(result.status, "support-created", JSON.stringify(result));
  assert.deepEqual(result.resources.containers.map(({ role }) => role), ["fixture", "proxy"]);
  assert.equal(operations.calls.filter(([name, input]) => name === "container-create" && input.role === "fixture").length, 1);
  assert.equal(operations.calls.some(([name]) => name === "start" || name === "connect"), false);
});
