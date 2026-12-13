import assert from "node:assert/strict";
import test from "node:test";
import { isValidatedLabExecutorV2LocalDockerClient } from "./lab-executor-v2-local-docker-client.mjs";
import { cleanupLabExecutorV2Support } from "./lab-executor-v2-support-cleanup.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2SupportRunComposition } from "./lab-executor-v2-support-run-composition.mjs";
import {
  CERTIFICATE_DIRECTORY,
  CONTAINER_IDS,
  FIXTURE_IDENTITY,
  IMAGE_IDS,
  RUN_ID,
  createdSupportSnapshot,
  rawCreatedSupportNetworkInspection,
} from "./lab-executor-v2-support-run-fixtures.mjs";

const IMAGE_ID = IMAGE_IDS.fixture;
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const SENTINEL_NAME = `public-audit-v2-cleanup-sentinel-${RUN_ID}`;

function rawSentinel() {
  return {
    Id: "c".repeat(64),
    Name: SENTINEL_NAME,
    Driver: "bridge",
    Scope: "local",
    Internal: true,
    Containers: {},
    Labels: { "org.desarrolloseguro.lab.sentinel": "preserve-until-verified" },
  };
}

function successfulResourcePorts(events) {
  const rawNetworks = rawCreatedSupportNetworkInspection();
  const rawContainers = { fixture: createdSupportSnapshot("fixture"), proxy: createdSupportSnapshot("proxy") };
  const calls = [];
  const inventory = { containers: [], networks: [] };
  return {
    calls,
    inventory,
    operations: {
    preflight: async (input) => { calls.push(["preflight", input]); events.push("preflight"); return { valid: true }; },
    listRunInventory: async (input) => { calls.push(["inventory", input]); return { containers: [...inventory.containers], networks: [...inventory.networks] }; },
    inspectCanonicalResource: async (input) => { calls.push(["canonical", input]); return { absent: true }; },
    inspectResource: async (input) => {
      calls.push(["inspect", input]);
      if (input.kind === "network" && input.id === "c".repeat(64)) return rawSentinel();
      if (input.kind === "network") return rawNetworks.find(({ Id }) => Id === input.id);
      return rawContainers[input.id === CONTAINER_IDS.fixture ? "fixture" : "proxy"];
    },
    inspectImage: async (input) => { calls.push(["image", input]); events.push("image"); return { present: true, id: input.imageId }; },
    listNetworkIpam: async (input) => { calls.push(["ipam", input]); events.push("ipam"); return []; },
    createSentinel: async (input) => { calls.push(["sentinel-create", input]); return "c".repeat(64); },
    createNetwork: async (input) => {
      calls.push(["network-create", input]);
      const fixtureNetwork = input.name === PLAN.names.fixtureNetwork;
      const descriptor = { id: fixtureNetwork ? "a".repeat(64) : "b".repeat(64), name: input.name,
        role: fixtureNetwork ? "fixture-network" : "browser-network" };
      inventory.networks.push(descriptor);
      return descriptor.id;
    },
    createContainer: async (input) => {
      calls.push(["container-create", input]);
      const descriptor = { id: input.role === "fixture" ? CONTAINER_IDS.fixture : CONTAINER_IDS.proxy,
        name: PLAN.names[input.role], role: input.role };
      inventory.containers.push(descriptor);
      return descriptor.id;
    },
    },
  };
}

function cleanupPorts() {
  return {
    listRunInventory: async () => ({ containers: [], networks: [] }),
    inspectCanonicalNames: async () => ({
      containers: { fixture: { absent: true }, proxy: { absent: true }, executor: { absent: true } },
      networks: { "fixture-network": { absent: true }, "browser-network": { absent: true } },
    }),
    inspectContainer: async () => ({ absent: true }),
    stopContainer: async () => assert.fail("already absent containers cannot be stopped"),
    removeContainer: async () => assert.fail("already absent containers cannot be removed"),
    inspectNetwork: async () => ({ absent: true }),
    removeNetwork: async () => assert.fail("already absent networks cannot be removed"),
  };
}

function harness(overrides = {}) {
  const events = [];
  const resourceFixture = successfulResourcePorts(events);
  const resourceOperations = resourceFixture.operations;
  const cleanupOperations = cleanupPorts();
  const calls = { dockerExec: [], resourceAdapter: [], certificateAdapter: [], cleanupAdapter: [], cleanup: [] };
  let dockerClient;
  const dockerExecFile = (_binary, args, options, callback) => {
    calls.dockerExec.push({ args: [...args], options });
    events.push("docker-client");
    callback(null, JSON.stringify({ ApiVersion: "1.56" }), "");
  };
  const certificatePorts = {
    prepareCertificates: async (input) => {
      events.push("certificate-prepare");
      calls.certificateAdapter.push(["prepare", input]);
      return { certificateDirectory: CERTIFICATE_DIRECTORY, fixtureIdentity: FIXTURE_IDENTITY };
    },
    removeCertificates: async (input) => { calls.certificateAdapter.push(["remove", input]); },
    discardPreparedCertificates: async (input) => { calls.certificateAdapter.push(["discard", input]); },
  };
  const dependencies = {
    dockerEnvironment: { PATH: "/usr/bin", DOCKER_HOST: "unix:///var/run/docker.sock" },
    dockerExecFile,
    createResourceAdapter: (input) => {
      calls.resourceAdapter.push(input);
      dockerClient = input.dockerClient;
      events.push("resource-adapter");
      return { operations: resourceOperations, cleanupContext: { dockerClient: input.dockerClient } };
    },
    createCertificatesAdapter: async (input) => {
      calls.certificateAdapter.push(["factory", input]);
      events.push("certificate-adapter");
      return certificatePorts;
    },
    cleanupDockerAdapter: async (input) => {
      calls.cleanupAdapter.push(input);
      return cleanupOperations;
    },
    cleanupSupport: async (input) => {
      calls.cleanup.push(input);
      return cleanupLabExecutorV2Support(input);
    },
    ...overrides,
  };
  return { calls, dependencies, get dockerClient() { return dockerClient; }, events, resourceOperations, resourceCalls: resourceFixture.calls, inventory: resourceFixture.inventory };
}

test("wires one local Docker client, defers certificate preparation, returns support-created and cleans with same client", async () => {
  const state = harness();
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

  assert.equal(result.status, "support-created");
  assert.equal(result.receipt.valid, true);
  assert.deepEqual(Object.keys(result).sort(), ["handle", "receipt", "resources", "status"].sort());
  assert.deepEqual(Object.keys(result.handle).sort(), ["close", "receipt", "resources", "runId"].sort());
  assert.equal(state.calls.dockerExec.length, 1);
  assert.deepEqual(state.calls.dockerExec[0].args, ["version", "--format={{json .Server}}"]);
  assert.equal(state.calls.dockerExec[0].options.env.DOCKER_HOST, "unix:///var/run/docker.sock");
  assert.equal(state.calls.dockerExec.some(({ args }) => args[0] === "context"), false);
  assert.deepEqual(Object.keys(state.calls.resourceAdapter[0]).sort(), ["dockerClient", "imageId", "plan"]);
  assert.equal(state.calls.resourceAdapter[0].dockerClient, state.dockerClient);
  assert.equal(isValidatedLabExecutorV2LocalDockerClient(state.dockerClient), true);
  assert.equal(state.calls.certificateAdapter.filter(([kind]) => kind === "factory").length, 1);
  assert.ok(state.events.indexOf("certificate-adapter") < state.events.indexOf("preflight"));
  assert.ok(state.events.indexOf("certificate-adapter") < state.events.indexOf("certificate-prepare"));
  assert.ok(state.events.indexOf("preflight") < state.events.indexOf("image"));
  assert.ok(state.events.indexOf("image") < state.events.indexOf("ipam"));
  assert.ok(state.events.indexOf("ipam") < state.events.indexOf("certificate-prepare"));
  assert.deepEqual(state.resourceCalls.filter(([name]) => ["start", "connect", "build", "pull"].includes(name)), []);

  const cleanup = await result.handle.close();
  assert.equal(cleanup.cleanupComplete, true);
  assert.equal(cleanup.sentinelPreserved, false);
  assert.equal(state.calls.cleanupAdapter.length, 1);
  assert.equal(state.calls.cleanupAdapter[0].dockerClient, state.dockerClient);
  assert.equal(typeof state.calls.cleanup[0].operations.listRunInventory, "function");
  assert.equal(state.calls.cleanup[0].preserveSentinel, false);
  assert.deepEqual(state.calls.certificateAdapter.find(([kind]) => kind === "remove")[1], {
    runId: RUN_ID,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    timeoutMs: 15000,
  });
});

test("scoped continuation receives frozen same-run context only after the verified support receipt", async () => {
  let context;
  let callbackCalls = 0;
  const state = harness({
    withSupportCreatedContext: async (value) => {
      callbackCalls += 1;
      context = value;
      assert.equal(value.supportRun.status, "support-created");
      assert.equal(value.supportRun.receipt.valid, true);
      state.events.push("scoped-callback");
    },
  });
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

  assert.equal(result.status, "support-created");
  assert.equal(callbackCalls, 1);
  assert.deepEqual(Object.keys(context).sort(), [
    "certificateDirectory", "certificatePath", "cleanupOwnedResources", "dockerClient", "fixtureIdentity", "imageId",
    "imageIds", "inspectResource", "networkAddresses", "plan", "resources", "runId", "supportRun",
  ].sort());
  assert.equal(Object.isFrozen(context), true);
  assert.equal(Object.isFrozen(context.supportRun), true);
  assert.equal(Object.isFrozen(context.supportRun.receipt), true);
  assert.equal(Object.isFrozen(context.supportRun.resources), true);
  assert.equal(Object.isFrozen(context.supportRun.handle), true);
  assert.equal(Object.isFrozen(context.supportRun.handle.receipt), true);
  assert.equal(Object.isFrozen(context.supportRun.handle.resources), true);
  assert.equal(Object.isFrozen(context.imageIds), true);
  assert.equal(Object.isFrozen(context.resources), true);
  assert.equal(context.runId, RUN_ID);
  assert.deepEqual(context.imageIds, { fixture: IMAGE_ID, proxy: IMAGE_ID, executor: IMAGE_ID });
  assert.equal(context.certificateDirectory, CERTIFICATE_DIRECTORY);
  assert.equal(context.certificatePath, `${CERTIFICATE_DIRECTORY}/ca.pem`);
  assert.equal(context.dockerClient, state.dockerClient);
  assert.equal(isValidatedLabExecutorV2LocalDockerClient(context.dockerClient), true);
  assert.ok(state.events.indexOf("scoped-callback") > state.events.indexOf("preflight"));

  const raw = await context.inspectResource({ kind: "container", id: CONTAINER_IDS.fixture, timeoutMs: 15000 });
  assert.deepEqual(raw, createdSupportSnapshot("fixture"));
  await assert.rejects(context.inspectResource({ kind: "container", id: "9".repeat(64), timeoutMs: 15000 }),
    { message: "support_run_scoped_inspection_failed" });
  await assert.rejects(context.cleanupOwnedResources({
    runId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", plan: PLAN, resources: context.resources,
    reasonCode: "test_cleanup", timeoutMs: 15000, preserveSentinel: true,
  }), { message: "support_run_scoped_cleanup_invalid" });
  assert.equal(JSON.stringify(result).includes(CERTIFICATE_DIRECTORY), false);
  assert.equal(JSON.stringify(result).includes("fixtureIdentity"), false);
  await result.handle.close();
});

test("scoped continuation is skipped on support preflight failure", async () => {
  let callbackCalls = 0;
  const state = harness({ withSupportCreatedContext: async () => { callbackCalls += 1; } });
  state.resourceOperations.preflight = async () => ({ valid: false });
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(callbackCalls, 0);
  assert.equal(JSON.stringify(result).includes(CERTIFICATE_DIRECTORY), false);
});

test("scoped continuation is skipped when support receipt validation fails", async () => {
  let callbackCalls = 0;
  const state = harness({ withSupportCreatedContext: async () => { callbackCalls += 1; } });
  state.resourceOperations.inspectImage = async () => ({ present: false });
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(callbackCalls, 0);
});

test("scoped continuation is skipped when Docker or certificate setup fails", async () => {
  let callbackCalls = 0;
  const callback = async () => { callbackCalls += 1; };
  const dockerFailure = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, {
    withSupportCreatedContext: callback,
    dockerEnvironment: { PATH: "/usr/bin", DOCKER_HOST: "unix:///var/run/docker.sock" },
    dockerExecFile: (_binary, _args, _options, done) => done(Object.assign(new Error("private docker detail"), { code: 1 })),
  });
  assert.equal(dockerFailure.failureCode, "support_run_composition_docker_client_failed");

  const certificateFailure = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, {
    withSupportCreatedContext: callback,
    ...harness().dependencies,
    createCertificatesAdapter: async () => { throw new Error("private certificate detail"); },
  });
  assert.equal(certificateFailure.failureCode, "support_run_composition_certificates_adapter_failed");
  assert.equal(callbackCalls, 0);
});

test("scoped continuation exception is reduced and run-owned resources are cleaned", async () => {
  const state = harness({ withSupportCreatedContext: async () => { throw new Error("private callback detail"); } });
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);

  assert.equal(result.status, "failed");
  assert.equal(result.failureCode, "support_run_continuation_failed");
  assert.equal(result.cleanupComplete, true);
  assert.equal(result.sentinelPreserved, false);
  assert.equal(state.calls.cleanup.length, 1);
  assert.equal(JSON.stringify(result).includes("private callback detail"), false);
  assert.equal(JSON.stringify(result).includes(CERTIFICATE_DIRECTORY), false);
});

test("invalid input fails before opening Docker or preparing certificates", async () => {
  let factoryCalls = 0;
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: "latest" }, {
    dockerEnvironment: { PATH: "/usr/bin", DOCKER_HOST: "unix:///var/run/docker.sock" },
    dockerExecFile: () => { factoryCalls += 1; },
  });
  assert.deepEqual(result, { status: "failed", runId: RUN_ID, failureCode: "support_run_composition_input_invalid" });
  assert.equal(factoryCalls, 0);
});

test("rejects an arbitrary Docker client factory or object before accepting any run ports", async () => {
  let maliciousFactoryCalls = 0;
  const fakeClient = Object.freeze({ run: async () => ({ stdout: "unsafe", stderr: "" }) });
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, {
    createDockerClient: async () => { maliciousFactoryCalls += 1; return fakeClient; },
    dockerClient: fakeClient,
  });
  assert.equal(isValidatedLabExecutorV2LocalDockerClient(fakeClient), false);
  assert.equal(result.failureCode, "support_run_composition_input_invalid");
  assert.equal(maliciousFactoryCalls, 0);
  assert.equal(JSON.stringify(result).includes("unsafe"), false);
});

test("rejects a resource adapter that substitutes a fake client for cleanup", async () => {
  const state = harness({
    createResourceAdapter: () => ({
      operations: successfulResourcePorts([]).operations,
      cleanupContext: { dockerClient: { run: async () => ({ stdout: "unsafe", stderr: "" }) } },
    }),
  });
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies);
  assert.equal(result.failureCode, "support_run_composition_resource_adapter_failed");
  assert.equal(state.calls.certificateAdapter.some(([kind]) => kind === "prepare"), false);
  assert.equal(state.calls.cleanupAdapter.length, 0);
});

test("Docker client initialization failure is sanitized and causes no later initialization or mutation", async () => {
  let adapterCalls = 0;
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, {
    dockerEnvironment: { PATH: "/usr/bin", DOCKER_HOST: "unix:///var/run/docker.sock" },
    dockerExecFile: (_binary, _args, _options, callback) => callback(Object.assign(new Error("private endpoint secret"), { code: 1, stderr: "private endpoint secret" })),
    createResourceAdapter: () => { adapterCalls += 1; },
    createCertificatesAdapter: () => { adapterCalls += 1; },
  });
  assert.equal(result.failureCode, "support_run_composition_docker_client_failed");
  assert.equal(adapterCalls, 0);
  assert.equal(JSON.stringify(result).includes("private endpoint secret"), false);
});

test("resource adapter initialization failure cannot prepare certificates or invoke coordinator", async () => {
  let certificatesCreated = 0;
  let coordinatorCalled = false;
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, {
    dockerEnvironment: { PATH: "/usr/bin", DOCKER_HOST: "unix:///var/run/docker.sock" },
    dockerExecFile: (_binary, _args, _options, callback) => callback(null, JSON.stringify({ ApiVersion: "1.56" }), ""),
    createResourceAdapter: () => { throw new Error("raw adapter failure"); },
    createCertificatesAdapter: async () => { certificatesCreated += 1; return {}; },
    coordinate: async () => { coordinatorCalled = true; },
  });
  assert.equal(result.failureCode, "support_run_composition_resource_adapter_failed");
  assert.equal(certificatesCreated, 0);
  assert.equal(coordinatorCalled, false);
});

test("certificate adapter construction is lazy and a factory failure occurs before coordinator or Docker mutations", async () => {
  let coordinatorCalled = false;
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, {
    dockerEnvironment: { PATH: "/usr/bin", DOCKER_HOST: "unix:///var/run/docker.sock" },
    dockerExecFile: (_binary, _args, _options, callback) => callback(null, JSON.stringify({ ApiVersion: "1.56" }), ""),
    createResourceAdapter: (input) => ({
      operations: successfulResourcePorts([]).operations,
      cleanupContext: { dockerClient: input.dockerClient },
    }),
    createCertificatesAdapter: async () => { throw new Error("key-bearing path"); },
    coordinate: async () => { coordinatorCalled = true; },
  });
  assert.equal(result.failureCode, "support_run_composition_certificates_adapter_failed");
  assert.equal(coordinatorCalled, false);
  assert.equal(JSON.stringify(result).includes("key-bearing path"), false);
});

test("cleanup forwards the exact manifest, pinned client and preserveSentinel flag without leaking adapter errors", async () => {
  const state = harness();
  let observedOperations;
  const expectedCleanupResult = { status: "failed", runId: RUN_ID, failureCode: "support_run_network_create_failed" };
  const result = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, {
    ...state.dependencies,
    coordinate: async ({ operations }) => {
      const resources = { containers: [], networks: [], sentinel: rawSentinel() };
      observedOperations = operations;
      await operations.cleanup({
        plan: PLAN,
        resources,
        timeoutMs: 15000,
        reasonCode: "support_run_network_create_failed",
        preserveSentinel: true,
      });
      return expectedCleanupResult;
    },
    cleanupSupport: async (input) => {
      state.calls.cleanup.push(input);
      return { cleanupComplete: false, sentinelPreserved: true, inventoryEmpty: false };
    },
  });
  assert.equal(result, expectedCleanupResult, "coordinator result is passed through unchanged");
  assert.equal(typeof observedOperations.cleanup, "function");
  assert.equal(state.calls.cleanupAdapter[0].dockerClient, state.dockerClient);
  assert.equal(state.calls.cleanup[0].resources.sentinel.Id, "c".repeat(64));
  assert.equal(state.calls.cleanup[0].preserveSentinel, true);

  const broken = harness({
    coordinate: async ({ operations }) => {
      await assert.rejects(operations.cleanup({
        plan: PLAN,
        resources: { containers: [], networks: [], sentinel: rawSentinel() },
        timeoutMs: 15000,
        reasonCode: "support_run_cleanup_failed",
        preserveSentinel: true,
      }), { message: "support_run_cleanup_failed" });
      return expectedCleanupResult;
    },
    cleanupDockerAdapter: async () => { throw new Error("raw cleanup path"); },
  });
  const brokenResult = await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, broken.dependencies);
  assert.equal(brokenResult, expectedCleanupResult);
});

test("coordinator failure result is returned unchanged", async () => {
  const expected = Object.freeze({ status: "failed", runId: RUN_ID, failureCode: "support_run_image_invalid" });
  const state = harness({ coordinate: async () => expected });
  assert.equal(await createLabExecutorV2SupportRunComposition({ runId: RUN_ID, imageId: IMAGE_ID }, state.dependencies), expected);
});
