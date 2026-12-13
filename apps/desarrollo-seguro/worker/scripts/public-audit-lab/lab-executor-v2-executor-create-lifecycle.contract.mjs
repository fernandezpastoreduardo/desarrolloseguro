import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import { createLabExecutorV2LocalDockerClient } from "./lab-executor-v2-local-docker-client.mjs";
import { rawFixtureProxyRuntimeInspection } from "./lab-executor-v2-support-run-fixtures.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2ExecutorCreateLifecycle } from "./lab-executor-v2-executor-create-lifecycle.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const NETWORK_ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const IDS = { fixture: "1".repeat(64), proxy: "2".repeat(64), fixtureNetwork: "a".repeat(64), browserNetwork: "b".repeat(64), sentinel: "f".repeat(64), executor: "3".repeat(64) };
const CERTIFICATE_DIRECTORY = `/private/tmp/public-audit-v2-${RUN_ID}/certificates`;
const FIXTURE_IDENTITY = { uid: 501, gid: 20 };
const PRIVATE_OUTPUT = "synthetic private docker output";

test("creates executor only after fresh proxy-ready inspection and verifies the returned container", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  const result = await createLabExecutorV2ExecutorCreateLifecycle(inputFor(state, dockerClient, events));

  assert.equal(result.status, "executor-created", JSON.stringify({ result, events }));
  assert.equal(result.receipt.valid, true);
  assert.equal(result.receipt.phase, "executor-created");
  assert.deepEqual(events.filter((event) => !event.startsWith("docker:version")), ["inspect:before", "docker:create", "inspect:after"]);
  assert.equal(events.some((event) => event.startsWith("docker:start")), false);
  assert.equal(result.receipt.container.id, IDS.executor);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
  assert.deepEqual(await result.handle.close(), { closed: true });
});

test("rejects stale predecessor before create and closes the predecessor handle", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  state.fixtureProxyStage.receipt.containers[1].id = "9".repeat(64);
  const result = await createLabExecutorV2ExecutorCreateLifecycle(inputFor(state, dockerClient, events));

  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_create_preflight_invalid");
  assert.equal(events.includes("docker:create"), false);
  assert.equal(state.fixtureProxyCloseCalls, 1);
});

test("does not return a receipt when create output is ambiguous", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events, `${IDS.executor}\nwarning`);
  const result = await createLabExecutorV2ExecutorCreateLifecycle(inputFor(state, dockerClient, events));

  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_create_identity_invalid");
  assert.equal("receipt" in result, false);
  assert.equal(result.cleanupComplete, true);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
});

test("aborted lifecycle stops before inspection and create", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  const controller = new globalThis.AbortController();
  controller.abort();
  const input = inputFor(state, dockerClient, events);
  input.signal = controller.signal;
  const result = await createLabExecutorV2ExecutorCreateLifecycle(input);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_create_aborted");
  assert.equal(events.some((event) => event.startsWith("inspect:") || event === "docker:create"), false);
  assert.equal(state.fixtureProxyCloseCalls, 1);
});

test("expired monotonic deadline stops before inspection and create", async () => {
  const state = makeState();
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  const input = inputFor(state, dockerClient, events);
  let tick = 0;
  input.monotonicNow = () => { tick += 1; return tick === 1 ? 0 : 2_001; };
  const result = await createLabExecutorV2ExecutorCreateLifecycle(input);

  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_create_timeout");
  assert.equal(events.some((event) => event.startsWith("inspect:") || event === "docker:create"), false);
});

test("post-create topology drift blocks receipt and passes only run-owned resources to cleanup", async () => {
  const state = makeState();
  state.after.rawInspections.executor[0].HostConfig.Privileged = true;
  state.cleanupQueue = [
    { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: true },
    { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false },
  ];
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  const result = await createLabExecutorV2ExecutorCreateLifecycle(inputFor(state, dockerClient, events));

  assert.equal(result.status, "failed");
  assert.equal(result.code, "executor_create_inspection_invalid");
  assert.equal("receipt" in result, false);
  assert.equal(result.sentinelPreserved, true);
  assert.equal(typeof result.handle?.close, "function");
  assert.deepEqual(await result.handle.close(), { closed: true });
  assert.deepEqual(state.cleanupInputs[0].resources.containers.map(({ role, id }) => ({ role, id })), [
    { role: "fixture", id: IDS.fixture }, { role: "proxy", id: IDS.proxy },
    { role: "public-audit-executor-v2", id: IDS.executor },
  ]);
  assert.equal(state.cleanupInputs[0].resources.sentinel.id, IDS.sentinel);
  assert.equal(state.cleanupInputs.length, 2);
});

test("cleanup handle retries ownership-checked cleanup after uncertain first result", async () => {
  const state = makeState();
  state.cleanupQueue = [
    { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: true },
    { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false },
  ];
  const events = [];
  const dockerClient = await createValidatedDockerClient(events);
  const result = await createLabExecutorV2ExecutorCreateLifecycle(inputFor(state, dockerClient, events));

  assert.equal(result.status, "executor-created");
  assert.deepEqual(await result.handle.close(), { closed: false, code: "executor_create_cleanup_failed" });
  assert.deepEqual(await result.handle.close(), { closed: true });
  assert.equal(state.cleanupInputs.length, 2);
  for (const cleanupInput of state.cleanupInputs) {
    assert.equal(cleanupInput.runId, RUN_ID);
    assert.equal(cleanupInput.preserveSentinel, false);
    assert.equal(cleanupInput.resources.containers.some(({ id }) => id === IDS.executor), true);
  }
});

function inputFor(state, dockerClient, events) {
  return {
    runId: RUN_ID,
    plan: PLAN,
    networkAddresses: NETWORK_ADDRESSES,
    imageIds: { fixture: IMAGE_ID, proxy: IMAGE_ID, executor: IMAGE_ID },
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    certificatePath: `${CERTIFICATE_DIRECTORY}/fixture-ca.pem`,
    image: `desarrolloseguro-public-audit-executor-v2:${RUN_ID}`,
    hostname: `scan-${RUN_ID}.example.net`,
    fixtureProxyStage: state.fixtureProxyStage,
    resources: state.resources,
    dockerClient,
    signal: undefined,
    dependencies: {
      read: {
        inspectFixtureProxyReady: async () => { events.push("inspect:before"); return state.before; },
        inspectPreStart: async () => { events.push("inspect:after"); return state.after; },
      },
      cleanupOwnedResources: async (cleanupInput) => {
        state.cleanupInputs.push(cleanupInput);
        return state.cleanupQueue?.shift() ?? state.cleanupResult;
      },
    },
    monotonicNow: () => 10,
    timeoutMs: 2_000,
  };
}

function makeState() {
  const fixtureProxyStage = {
    status: "fixture-proxy-ready",
    receipt: { valid: true, phase: "fixture-proxy-ready", runId: RUN_ID, containers: [
      { role: "fixture", id: IDS.fixture }, { role: "proxy", id: IDS.proxy },
    ], networks: [
      { name: PLAN.names.fixtureNetwork, id: IDS.fixtureNetwork }, { name: PLAN.names.browserNetwork, id: IDS.browserNetwork },
    ] },
    handle: { runId: RUN_ID, close: async () => { state.fixtureProxyCloseCalls += 1; return { closed: true }; } },
  };
  const state = {
    before: rawFixtureProxyRuntimeInspection({ proxyState: "running" }),
    after: undefined,
    fixtureProxyStage,
    resources: {
      containers: [
        { id: IDS.fixture, name: PLAN.names.fixture, runId: RUN_ID, role: "fixture" },
        { id: IDS.proxy, name: PLAN.names.proxy, runId: RUN_ID, role: "proxy" },
      ],
      networks: [
        { id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, runId: RUN_ID, role: "fixture-network" },
        { id: IDS.browserNetwork, name: PLAN.names.browserNetwork, runId: RUN_ID, role: "browser-network" },
      ],
      sentinel: { id: IDS.sentinel, name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, runId: RUN_ID, role: "sentinel" },
    },
    cleanupResult: { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false },
    fixtureProxyCloseCalls: 0,
    cleanupInputs: [],
    cleanupQueue: undefined,
  };
  state.fixtureProxyStage.handle.close = async () => { state.fixtureProxyCloseCalls += 1; return { closed: true }; };
  state.after = makeAfterSnapshot();
  return state;
}

function makeAfterSnapshot() {
  const snapshot = rawFixtureProxyRuntimeInspection({ proxyState: "running" });
  const executor = createdExecutorSnapshot();
  snapshot.rawInspections.executor = [executor];
  return snapshot;
}

function createdExecutorSnapshot() {
  const executorId = IDS.executor;
  const name = PLAN.names.executor;
  const ip = NETWORK_ADDRESSES.browserNetwork.executorIp;
  return {
    Id: executorId,
    Name: `/${name}`,
    Image: IMAGE_ID,
    State: { Status: "created", Running: false, Paused: false, Restarting: false, OOMKilled: false, Dead: false, ExitCode: 0, Error: "" },
    Config: {
      User: "1001:1001",
      Entrypoint: ["node", "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs"],
      Cmd: ["apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js"],
      Labels: {
        "org.opencontainers.image.source": "https://github.com/microsoft/playwright",
        "org.opencontainers.image.version": "1.65.0",
        "org.desarrolloseguro.lab.run": RUN_ID,
        "org.desarrolloseguro.lab.role": "public-audit-executor-v2",
      },
      Env: [
        "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        "LANG=C.UTF-8", "LC_ALL=C.UTF-8", "PLAYWRIGHT_BROWSERS_PATH=/ms-playwright",
        "DS_LAB_RUN_ID=" + RUN_ID, "DS_LAB_CAPTURE_HOSTNAME=scan-" + RUN_ID + ".example.net",
      ],
      Volumes: null,
    },
    HostConfig: {
      PortBindings: null, ReadonlyRootfs: true, Privileged: false, CapDrop: ["ALL"], CapAdd: null,
      SecurityOpt: ["no-new-privileges:true"], NetworkMode: PLAN.names.browserNetwork, PidMode: "", IpcMode: "private",
      UTSMode: "", UsernsMode: "", Devices: null, DeviceRequests: null, LogConfig: { Type: "none", Config: {} },
      Binds: null, VolumesFrom: null, Memory: 1_073_741_824, MemorySwap: 1_073_741_824, NanoCpus: 1_000_000_000,
      PidsLimit: 128, ShmSize: 134_217_728,
      Tmpfs: { "/tmp": "rw,noexec,nosuid,nodev,size=67108864,uid=1001,gid=1001,mode=700" },
      Mounts: [{ Type: "bind", Source: `${CERTIFICATE_DIRECTORY}/fixture-ca.pem`, Target: "/run/public-audit-lab/fixture-ca.pem", ReadOnly: true }],
    },
    Mounts: [{ Type: "bind", Source: `${CERTIFICATE_DIRECTORY}/fixture-ca.pem`, Destination: "/run/public-audit-lab/fixture-ca.pem", Mode: "", RW: false, Propagation: "rprivate" }],
    NetworkSettings: { Networks: {
      [PLAN.names.browserNetwork]: {
        IPAMConfig: { IPv4Address: ip }, Links: null, Aliases: null, DriverOpts: null, GwPriority: 0,
        NetworkID: "", EndpointID: "", Gateway: "", IPAddress: "", MacAddress: "", IPPrefixLen: 0,
        IPv6Gateway: "", GlobalIPv6Address: "", GlobalIPv6PrefixLen: 0, DNSNames: null,
      },
    }, Ports: {} },
  };
}

async function createValidatedDockerClient(events, createOutput = `${IDS.executor}\n`) {
  return createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin", DOCKER_HOST: "unix:///var/run/docker.sock" },
    execFile(_command, args, _options, callback) {
      if (args[0] === "version") { events.push("docker:version"); callback(null, JSON.stringify({ ApiVersion: "1.56" }), ""); }
      else if (args[0] === "create") { events.push("docker:create"); callback(null, createOutput, ""); }
      else callback(new Error(PRIVATE_OUTPUT), "", PRIVATE_OUTPUT);
    },
    spawn() { throw new Error(PRIVATE_OUTPUT); },
  });
}
