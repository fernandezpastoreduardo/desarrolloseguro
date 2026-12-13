import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { EventEmitter } from "node:events";
import test from "node:test";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import { createLabExecutorV2NetworkPlan, verifyLabExecutorV2FixtureReadyNetworkInspection } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2LocalDockerClient } from "./lab-executor-v2-local-docker-client.mjs";
import { startLabExecutorV2FixtureProxyAttachLifecycle } from "./lab-executor-v2-fixture-proxy-attach-lifecycle.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const CERTIFICATE_DIRECTORY = `/private/tmp/public-audit-v2-${RUN_ID}/certificates`;
const FIXTURE_IDENTITY = { uid: 501, gid: 20 };
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const IDS = { fixture: "1".repeat(64), proxy: "2".repeat(64), fixtureNetwork: "a".repeat(64), browserNetwork: "b".repeat(64) };
const ENDPOINT_IDS = { fixture: "c".repeat(64), proxyFixture: "d".repeat(64), proxyBrowser: "e".repeat(64) };
const MACS = { fixture: "02:42:ac:1e:00:02", proxyFixture: "02:42:ac:1e:00:03", proxyBrowser: "02:42:ac:1f:00:03" };
const NETWORK_ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const PRIVATE_OUTPUT = "synthetic private Docker output";

test("attaches only the verified fixture, validates pre-connect topology, connects proxy once, then issues final verifier receipt", async () => {
  const state = makeState();
  const readyNetworks = verifyLabExecutorV2FixtureReadyNetworkInspection(PLAN, state.fixtureReady.rawNetworks, NETWORK_ADDRESSES);
  assert.equal(readyNetworks.valid, true);
  assert.deepEqual(readyNetworks.networks.map(({ id, name }) => ({ id, name })), [
    { id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork }, { id: IDS.browserNetwork, name: PLAN.names.browserNetwork },
  ]);
  const events = [];
  const child = createAttachChild(state, events);
  const dockerClient = await createValidatedDockerClient(state, events, child);
  const result = await startLabExecutorV2FixtureProxyAttachLifecycle(inputFor(state, dockerClient, events));

  assert.equal(result.status, "fixture-running-proxy-connected", JSON.stringify({ result, events }));
  assert.equal(result.receipt.valid, true);
  assert.equal(result.receipt.phase, "fixture-running-proxy-connected");
  assert.equal(result.receipt.runId, RUN_ID);
  assert.deepEqual(events.filter((event) => !event.startsWith("docker:version")), [
    "read:support-created",
    `attach:${IDS.fixture}`,
    "read:fixture-ready",
    `connect:${IDS.browserNetwork}:${IDS.proxy}`,
    "read:fixture-runtime",
  ]);
  assert.equal(state.connectCalls.length, 1);
  assert.deepEqual(state.connectCalls[0].args, [
    "network", "connect", `--ip=${NETWORK_ADDRESSES.browserNetwork.proxyIp}`, "--network-alias=public-capture-proxy",
    IDS.browserNetwork, IDS.proxy,
  ]);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
  assert.equal(JSON.stringify(result).includes(CERTIFICATE_DIRECTORY), false);
  assert.equal("dockerClient" in result, false);

  assert.deepEqual(await result.handle.close(), { closed: true });
  assert.equal(state.cleanupCalls, 1);
  assert.deepEqual(child.killed, ["SIGTERM"]);
});

test("rejects an unbranded Docker-shaped object before reads or mutations", async () => {
  const state = makeState();
  const events = [];
  const input = inputFor(state, { run: async () => ({}), spawnAttached() { throw new Error(PRIVATE_OUTPUT); } }, events);
  const result = await startLabExecutorV2FixtureProxyAttachLifecycle(input);
  assert.deepEqual(result, { status: "failed", code: "fixture_proxy_attach_docker_client_invalid", cleanupComplete: false, sentinelPreserved: true });
  assert.deepEqual(events, []);
  assert.equal(state.connectCalls.length, 0);
});

test("refuses a pre-connect topology mismatch before network connect and cleans the owned run", async () => {
  const state = makeState();
  const events = [];
  const child = createAttachChild(state, events);
  const dockerClient = await createValidatedDockerClient(state, events, child);
  state.fixtureReady.rawNetworks[1].Containers[IDS.proxy] = networkEndpoint("proxy", ENDPOINT_IDS.proxyBrowser,
    NETWORK_ADDRESSES.browserNetwork.proxyIp);

  const result = await startLabExecutorV2FixtureProxyAttachLifecycle(inputFor(state, dockerClient, events));
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_proxy_attach_preconnect_network_invalid");
  assert.equal(result.cleanupComplete, true, JSON.stringify({ result, events, cleanupCalls: state.cleanupCalls }));
  assert.equal(state.connectCalls.length, 0);
  assert.equal(state.cleanupCalls, 1);
  assert.equal(state.cleanupRequests[0].preserveSentinel, false);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
});

test("reconciles an ambiguous network-connect failure through ownership cleanup without a receipt", async () => {
  const state = makeState();
  const events = [];
  const child = createAttachChild(state, events);
  state.connectFailure = new Error(PRIVATE_OUTPUT);
  const dockerClient = await createValidatedDockerClient(state, events, child);

  const result = await startLabExecutorV2FixtureProxyAttachLifecycle(inputFor(state, dockerClient, events));
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_proxy_attach_connect_failed");
  assert.equal(result.cleanupComplete, true, JSON.stringify({ result, events, cleanupCalls: state.cleanupCalls }));
  assert.equal(state.connectCalls.length, 1);
  assert.equal(state.cleanupCalls, 1);
  assert.equal(events.includes("read:fixture-runtime"), false);
  assert.equal("receipt" in result, false);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
});

test("rejects a post-connect identity mutation and never returns a receipt", async () => {
  const state = makeState();
  const events = [];
  const child = createAttachChild(state, events);
  const dockerClient = await createValidatedDockerClient(state, events, child);
  state.runtime.rawInspections.proxy[0].HostConfig.Privileged = true;

  const input = inputFor(state, dockerClient, events);
  const result = await startLabExecutorV2FixtureProxyAttachLifecycle(input);
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_proxy_attach_final_inspection_invalid");
  assert.equal(result.cleanupComplete, true, JSON.stringify({ result, events, cleanupCalls: state.cleanupCalls }));
  assert.equal("receipt" in result, false);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
  assert.equal(state.cleanupCalls, 1);
});

test("rejects caller-supplied final receipts before any read or mutation", async () => {
  const state = makeState();
  const events = [];
  const child = createAttachChild(state, events);
  const dockerClient = await createValidatedDockerClient(state, events, child);
  const input = inputFor(state, dockerClient, events);
  input.receipt = { valid: true, phase: "fixture-running-proxy-connected", runId: RUN_ID };
  const result = await startLabExecutorV2FixtureProxyAttachLifecycle(input);
  assert.equal(result.status, "failed");
  assert.equal(result.code, "fixture_proxy_attach_input_invalid");
  assert.deepEqual(events.filter((event) => !event.startsWith("docker:version")), []);
  assert.equal(state.connectCalls.length, 0);
});

test("preserves sentinel and withholds success when ownership cleanup is uncertain", async () => {
  const state = makeState();
  const events = [];
  const child = createAttachChild(state, events);
  const dockerClient = await createValidatedDockerClient(state, events, child);
  state.fixtureReady.rawNetworks[0].Labels["org.desarrolloseguro.lab.run"] = "foreign-run";
  state.cleanupResult = { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: true };

  const result = await startLabExecutorV2FixtureProxyAttachLifecycle(inputFor(state, dockerClient, events));
  assert.equal(result.status, "failed");
  assert.equal(result.cleanupComplete, false);
  assert.equal(result.sentinelPreserved, true);
  assert.equal(state.connectCalls.length, 0);
  assert.equal(state.cleanupCalls, 1);
  assert.equal(state.cleanupRequests[0].preserveSentinel, false);
  assert.equal(JSON.stringify(result).includes(PRIVATE_OUTPUT), false);
  assert.equal(typeof result.handle?.close, "function");
  state.cleanupResult = { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false };
  assert.deepEqual(await result.handle.close(), { closed: true });
  assert.equal(state.cleanupCalls, 2);
});

function inputFor(state, dockerClient, events) {
  return {
    runId: RUN_ID,
    plan: PLAN,
    networkAddresses: NETWORK_ADDRESSES,
    imageIds: { fixture: IMAGE_ID, proxy: IMAGE_ID },
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    supportRun: {
      status: "support-created",
      receipt: state.supportReceipt,
      resources: state.resources,
    },
    dockerClient,
    signal: undefined,
    dependencies: {
      read: {
        inspectSupportCreated: async () => { events.push("read:support-created"); return state.support; },
        inspectFixtureReady: async () => { events.push("read:fixture-ready"); return state.fixtureReady; },
        inspectFixtureRuntime: async () => { events.push("read:fixture-runtime"); return state.runtime; },
      },
      cleanupOwnedResources: async (request) => {
        state.cleanupCalls += 1;
        state.cleanupRequests.push(request);
        events.push("cleanup");
        return state.cleanupResult;
      },
    },
    monotonicNow: () => 10,
    timeoutMs: 2_000,
    startAttach: undefined,
  };
}

function makeState() {
  const supportRawNetworks = rawNetworks("support-created");
  const supportRawInspections = { fixture: [container("fixture", "created", "support-created")], proxy: [container("proxy", "created", "support-created")] };
  const supportReceipt = {
    valid: true, phase: "support-created", runId: RUN_ID,
    networkAddresses: globalThis.structuredClone(NETWORK_ADDRESSES),
    networks: [
      { id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, subnet: NETWORK_ADDRESSES.fixtureNetwork.subnet,
        gateway: NETWORK_ADDRESSES.fixtureNetwork.gateway, internal: true, enableIPv6: false, peers: [] },
      { id: IDS.browserNetwork, name: PLAN.names.browserNetwork, subnet: NETWORK_ADDRESSES.browserNetwork.subnet,
        gateway: NETWORK_ADDRESSES.browserNetwork.gateway, internal: true, enableIPv6: false, peers: [] },
    ],
    containers: [
      { role: "fixture", name: PLAN.names.fixture, id: IDS.fixture, imageId: IMAGE_ID, state: "created",
        primaryNetwork: PLAN.names.fixtureNetwork, reservedIp: NETWORK_ADDRESSES.fixtureNetwork.fixtureIp,
        endpointAttached: false, publishedPorts: false, commandVerified: true, hardeningVerified: true, mountsVerified: true, environmentVerified: true },
      { role: "proxy", name: PLAN.names.proxy, id: IDS.proxy, imageId: IMAGE_ID, state: "created",
        primaryNetwork: PLAN.names.fixtureNetwork, reservedIp: NETWORK_ADDRESSES.fixtureNetwork.proxyIp,
        endpointAttached: false, publishedPorts: false, commandVerified: true, hardeningVerified: true, mountsVerified: true, environmentVerified: true },
    ],
  };
  const resources = {
    containers: [
      { id: IDS.fixture, name: PLAN.names.fixture, runId: RUN_ID, role: "fixture", state: "created" },
      { id: IDS.proxy, name: PLAN.names.proxy, runId: RUN_ID, role: "proxy", state: "created" },
    ],
    networks: [
      { id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, runId: RUN_ID, role: "fixture-network", driver: "bridge", scope: "local", internal: true, containerIds: [] },
      { id: IDS.browserNetwork, name: PLAN.names.browserNetwork, runId: RUN_ID, role: "browser-network", driver: "bridge", scope: "local", internal: true, containerIds: [] },
    ],
    sentinel: { id: "f".repeat(64), name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, runId: RUN_ID, role: "sentinel", driver: "bridge", scope: "local", internal: true, containerIds: [], labelValue: "preserve-until-verified", hasRunLabel: false, hasRoleLabel: false },
  };
  return {
    resources, supportReceipt,
    support: { rawNetworks: supportRawNetworks, rawInspections: supportRawInspections },
    fixtureReady: { rawNetworks: rawNetworks("fixture-ready"), rawInspections: {
      fixture: [container("fixture", "running", "fixture-ready")], proxy: [container("proxy", "created", "fixture-ready")],
    } },
    runtime: { rawNetworks: rawNetworks("runtime"), rawInspections: {
      fixture: [container("fixture", "running", "runtime")], proxy: [container("proxy", "created", "runtime")],
    } },
    connectCalls: [], cleanupCalls: 0, cleanupRequests: [],
    cleanupResult: { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false },
  };
}

function rawNetworks(stage) {
  const fixturePeers = stage === "support-created" ? {} : {
    [IDS.fixture]: networkEndpoint("fixture", ENDPOINT_IDS.fixture, NETWORK_ADDRESSES.fixtureNetwork.fixtureIp),
    [IDS.proxy]: networkEndpoint("proxy", ENDPOINT_IDS.proxyFixture, NETWORK_ADDRESSES.fixtureNetwork.proxyIp),
  };
  const browserPeers = stage === "runtime"
    ? { [IDS.proxy]: networkEndpoint("proxy", ENDPOINT_IDS.proxyBrowser, NETWORK_ADDRESSES.browserNetwork.proxyIp) }
    : {};
  return [
    rawNetwork("fixture-network", IDS.fixtureNetwork, NETWORK_ADDRESSES.fixtureNetwork, fixturePeers),
    rawNetwork("browser-network", IDS.browserNetwork, NETWORK_ADDRESSES.browserNetwork, browserPeers),
  ];
}

function rawNetwork(role, id, address, peers) {
  return {
    Name: role === "fixture-network" ? PLAN.names.fixtureNetwork : PLAN.names.browserNetwork,
    Id: id,
    Created: "2026-12-13T02:00:00.000000000Z",
    Scope: "local", Driver: "bridge", EnableIPv4: true, EnableIPv6: false,
    IPAM: { Driver: "default", Options: null, Config: [{ Subnet: address.subnet, Gateway: address.gateway }] },
    Internal: true, Attachable: false, Ingress: false, ConfigFrom: { Network: "" }, ConfigOnly: false,
    Containers: peers,
    Options: { "com.docker.network.enable_ipv4": "true", "com.docker.network.enable_ipv6": "false" },
    Labels: { "org.desarrolloseguro.lab.run": RUN_ID, "org.desarrolloseguro.lab.role": role },
  };
}

function networkEndpoint(role, endpointId, ipAddress) {
  const fixtureNetwork = role === "fixture" || endpointId === ENDPOINT_IDS.proxyFixture;
  return {
    Name: PLAN.names[role], EndpointID: endpointId, MacAddress: role === "fixture" ? MACS.fixture : fixtureNetwork ? MACS.proxyFixture : MACS.proxyBrowser,
    IPv4Address: `${ipAddress}/24`, IPv6Address: "",
  };
}

function container(role, status, stage) {
  const isFixture = role === "fixture";
  const id = IDS[role];
  const fixtureEndpoint = isFixture
    ? containerEndpoint(role, stage, PLAN.names.fixtureNetwork, ENDPOINT_IDS.fixture, MACS.fixture,
      NETWORK_ADDRESSES.fixtureNetwork.fixtureIp, ["public-audit-v2-fixture"], IDS.fixtureNetwork)
    : containerEndpoint(role, stage, PLAN.names.fixtureNetwork, ENDPOINT_IDS.proxyFixture, MACS.proxyFixture,
      NETWORK_ADDRESSES.fixtureNetwork.proxyIp, null, IDS.fixtureNetwork);
  const networkRows = isFixture
    ? { [PLAN.names.fixtureNetwork]: fixtureEndpoint }
    : {
      [PLAN.names.fixtureNetwork]: fixtureEndpoint,
      ...(stage === "runtime" ? { [PLAN.names.browserNetwork]: containerEndpoint(role, stage, PLAN.names.browserNetwork,
        ENDPOINT_IDS.proxyBrowser, MACS.proxyBrowser, NETWORK_ADDRESSES.browserNetwork.proxyIp, ["public-capture-proxy"], IDS.browserNetwork) } : {}),
    };
  const env = [
    "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "LANG=C.UTF-8", "LC_ALL=C.UTF-8",
    "PLAYWRIGHT_BROWSERS_PATH=/ms-playwright", "HOME=/tmp/public-audit-lab-v2", `DS_LAB_RUN_ID=${RUN_ID}`,
    `DS_LAB_HOSTNAME=scan-${RUN_ID}.example.net`,
    ...(isFixture ? ["DS_LAB_CERTIFICATE_PATH=/run/public-audit-lab/leaf.pem", "DS_LAB_PRIVATE_KEY_PATH=/run/public-audit-lab/leaf.key"]
      : [`DS_LAB_PROXY_HOST=${NETWORK_ADDRESSES.browserNetwork.proxyIp}`]),
  ];
  const mounts = isFixture ? [
    { Type: "bind", Source: `${CERTIFICATE_DIRECTORY}/leaf.pem`, Target: "/run/public-audit-lab/leaf.pem", ReadOnly: true },
    { Type: "bind", Source: `${CERTIFICATE_DIRECTORY}/leaf.key`, Target: "/run/public-audit-lab/leaf.key", ReadOnly: true },
  ] : null;
  const expectedState = { Status: status, Running: status === "running", Paused: false, Restarting: false,
    OOMKilled: false, Dead: false, ExitCode: 0, Error: "" };
  const hostConfig = {
    PortBindings: null, ReadonlyRootfs: true, Privileged: false, CapDrop: ["ALL"], CapAdd: null,
    SecurityOpt: ["no-new-privileges:true"], NetworkMode: PLAN.names.fixtureNetwork, PidMode: "", IpcMode: "private",
    UTSMode: "", UsernsMode: "", Devices: null, DeviceRequests: null, LogConfig: { Type: "none", Config: {} },
    Binds: null, VolumesFrom: null, Memory: 134_217_728, MemorySwap: 134_217_728, NanoCpus: 500_000_000,
    PidsLimit: 64, ShmSize: 67_108_864, Tmpfs: { "/tmp": "rw,noexec,nosuid,nodev,size=16777216,mode=1777" },
    Mounts: mounts?.map(({ Type, Source, Target, ReadOnly }) => ({ Type, Source, Target, ReadOnly })) ?? null,
  };
  return {
    Id: id, Name: `/${PLAN.names[role]}`, Image: IMAGE_ID, State: expectedState,
    Config: {
      User: isFixture ? `${FIXTURE_IDENTITY.uid}:${FIXTURE_IDENTITY.gid}` : "10001:10001",
      Entrypoint: ["node"], Cmd: [`scripts/public-audit-lab/lab-executor-v2-${role}-entrypoint.mjs`],
      Labels: { "org.opencontainers.image.source": "https://github.com/microsoft/playwright", "org.opencontainers.image.version": "1.65.0",
        "org.desarrolloseguro.lab.run": RUN_ID, "org.desarrolloseguro.lab.role": role },
      Env: env, Volumes: null,
    },
    HostConfig: hostConfig,
    Mounts: mounts?.map(({ Type, Source, Target }) => ({ Type, Source, Destination: Target, Mode: "", RW: false, Propagation: "rprivate" })) ?? [],
    NetworkSettings: { Networks: networkRows, Ports: isFixture ? { "8443/tcp": null } : { "3128/tcp": null } },
  };
}

function endpoint(role, endpointId, macAddress, ipAddress, aliases, networkId, reserved) {
  return {
    NetworkID: networkId, EndpointID: endpointId, Gateway: networkId === IDS.fixtureNetwork ? NETWORK_ADDRESSES.fixtureNetwork.gateway : NETWORK_ADDRESSES.browserNetwork.gateway,
    IPAddress: ipAddress, IPPrefixLen: 24, IPv6Gateway: "", GlobalIPv6Address: "", GlobalIPv6PrefixLen: 0,
    MacAddress: macAddress, IPAMConfig: reserved ? { IPv4Address: ipAddress } : {}, Links: null, DriverOpts: {}, GwPriority: 0, Aliases: aliases,
    DNSNames: [PLAN.names[role], IDS[role].slice(0, 12), ...(aliases ?? [])],
  };
}

function containerEndpoint(role, stage, networkName, endpointId, macAddress, ipAddress, aliases, networkId) {
  const roleState = role === "fixture" ? stage === "support-created" ? "created" : "running" : "created";
  if (roleState === "created" && stage !== "runtime") {
    return {
      IPAMConfig: { IPv4Address: ipAddress }, Links: null, Aliases: aliases, DriverOpts: null, GwPriority: 0,
      NetworkID: "", EndpointID: "", Gateway: "", IPAddress: "", MacAddress: "", IPPrefixLen: 0,
      IPv6Gateway: "", GlobalIPv6Address: "", GlobalIPv6PrefixLen: 0, DNSNames: null,
    };
  }
  return endpoint(role, endpointId, macAddress, ipAddress, aliases, networkId, false);
}

function createAttachChild(state, events) {
  const child = new EventEmitter();
  child.stdin = new EventEmitter(); child.stdin.end = () => {};
  child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
  child.killed = [];
  child.kill = (signal) => { child.killed.push(signal); events.push(`local-kill:${signal}`); globalThis.queueMicrotask(() => child.emit("close", 0, signal)); return true; };
  state.attachChild = child;
  return child;
}

async function createValidatedDockerClient(state, events, child) {
  const client = await createLabExecutorV2LocalDockerClient({
    dockerEnvironment: { PATH: "/bin", DOCKER_HOST: "unix:///var/run/docker.sock" },
    execFile(_command, args, _options, callback) {
      if (args[0] === "version") {
        events.push("docker:version");
        callback(null, JSON.stringify({ ApiVersion: "1.56" }), "");
      } else if (args[0] === "network" && args[1] === "connect") {
        state.connectCalls.push({ args: [...args] });
        events.push(`connect:${args.at(-2)}:${args.at(-1)}`);
        if (state.connectFailure) callback(state.connectFailure, "", PRIVATE_OUTPUT);
        else callback(null, "", "");
      } else callback(new Error(PRIVATE_OUTPUT), "", PRIVATE_OUTPUT);
    },
    spawn(_command, args) {
      assert.deepEqual(args, ["start", "--attach", "--interactive", IDS.fixture]);
      events.push(`attach:${args.at(-1)}`);
      globalThis.queueMicrotask(() => {
        child.stderr.emit("end");
        child.stdout.emit("data", Buffer.from(`DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`));
      });
      return child;
    },
  });
  return client;
}
