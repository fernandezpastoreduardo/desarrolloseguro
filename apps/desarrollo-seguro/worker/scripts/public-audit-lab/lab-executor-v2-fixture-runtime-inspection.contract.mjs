import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import {
  verifyLabExecutorV2FixtureProxyReadyInspection,
  verifyLabExecutorV2FixtureRuntimeInspection,
} from "./lab-executor-v2-container-inspection.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const CERTIFICATE_DIRECTORY = `/private/tmp/public-audit-v2-${RUN_ID}/certificates`;
const FIXTURE_IDENTITY = { uid: 501, gid: 20 };
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const FIXTURE_ID = "1".repeat(64);
const PROXY_ID = "2".repeat(64);
const NETWORK_ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const NETWORK_IDS = { fixture: "a".repeat(64), browser: "b".repeat(64) };
const ENDPOINT_IDS = { fixture: "c".repeat(64), proxyFixture: "d".repeat(64), proxyBrowser: "e".repeat(64) };
const MACS = { fixture: "02:42:ac:1e:00:02", proxyFixture: "02:42:ac:1e:00:03", proxyBrowser: "02:42:ac:1f:00:03" };
const INVALID = { message: "lab_executor_v2_fixture_runtime_inspection_invalid" };
const PROXY_READY_INVALID = { message: "lab_executor_v2_fixture_proxy_ready_inspection_invalid" };
const LABELS = {
  "org.opencontainers.image.source": "https://github.com/microsoft/playwright",
  "org.opencontainers.image.version": "1.65.0",
  "org.desarrolloseguro.lab.run": RUN_ID,
};

function container(role) {
  const isFixture = role === "fixture";
  const id = isFixture ? FIXTURE_ID : PROXY_ID;
  const name = PLAN.names[role];
  const fixtureNetwork = PLAN.names.fixtureNetwork;
  const browserNetwork = PLAN.names.browserNetwork;
  const environment = [
    "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
    "LANG=C.UTF-8",
    "LC_ALL=C.UTF-8",
    "PLAYWRIGHT_BROWSERS_PATH=/ms-playwright",
    "HOME=/tmp/public-audit-lab-v2",
    `DS_LAB_RUN_ID=${RUN_ID}`,
    `DS_LAB_HOSTNAME=scan-${RUN_ID}.example.net`,
    ...(isFixture
      ? ["DS_LAB_CERTIFICATE_PATH=/run/public-audit-lab/leaf.pem", "DS_LAB_PRIVATE_KEY_PATH=/run/public-audit-lab/leaf.key"]
      : [`DS_LAB_PROXY_HOST=${NETWORK_ADDRESSES.browserNetwork.proxyIp}`]),
  ];
  const mounts = isFixture ? [
    { Type: "bind", Source: `${CERTIFICATE_DIRECTORY}/leaf.pem`, Target: "/run/public-audit-lab/leaf.pem", ReadOnly: true },
    { Type: "bind", Source: `${CERTIFICATE_DIRECTORY}/leaf.key`, Target: "/run/public-audit-lab/leaf.key", ReadOnly: true },
  ] : null;
  const endpoint = (networkName, endpointId, macAddress, ipAddress, aliases) => ({
    NetworkID: networkName === fixtureNetwork ? NETWORK_IDS.fixture : NETWORK_IDS.browser,
    EndpointID: endpointId,
    Gateway: networkName === fixtureNetwork ? NETWORK_ADDRESSES.fixtureNetwork.gateway : NETWORK_ADDRESSES.browserNetwork.gateway,
    IPAddress: ipAddress,
    IPPrefixLen: 24,
    IPv6Gateway: "",
    GlobalIPv6Address: "",
    GlobalIPv6PrefixLen: 0,
    MacAddress: macAddress,
    IPAMConfig: {},
    Links: null,
    DriverOpts: {},
    GwPriority: 0,
    Aliases: aliases,
    DNSNames: [name, id.slice(0, 12), ...(aliases ?? [])],
  });
  const networkRows = isFixture
    ? { [fixtureNetwork]: endpoint(fixtureNetwork, ENDPOINT_IDS.fixture, MACS.fixture, NETWORK_ADDRESSES.fixtureNetwork.fixtureIp, ["public-audit-v2-fixture"]) }
    : {
      [fixtureNetwork]: endpoint(fixtureNetwork, ENDPOINT_IDS.proxyFixture, MACS.proxyFixture, NETWORK_ADDRESSES.fixtureNetwork.proxyIp, null),
      [browserNetwork]: endpoint(browserNetwork, ENDPOINT_IDS.proxyBrowser, MACS.proxyBrowser, NETWORK_ADDRESSES.browserNetwork.proxyIp, ["public-capture-proxy"]),
    };
  return {
    Id: id,
    Name: `/${name}`,
    Image: IMAGE_ID,
    State: { Status: isFixture ? "running" : "created", Running: isFixture, Paused: false, Restarting: false, OOMKilled: false, Dead: false, ExitCode: 0, Error: "" },
    Config: {
      User: isFixture ? `${FIXTURE_IDENTITY.uid}:${FIXTURE_IDENTITY.gid}` : "10001:10001",
      Entrypoint: ["node"],
      Cmd: [`scripts/public-audit-lab/lab-executor-v2-${role}-entrypoint.mjs`],
      Labels: { ...LABELS, "org.desarrolloseguro.lab.role": role },
      Env: environment,
      Volumes: null,
    },
    HostConfig: {
      PortBindings: null,
      ReadonlyRootfs: true,
      Privileged: false,
      CapDrop: ["ALL"],
      CapAdd: null,
      SecurityOpt: ["no-new-privileges:true"],
      NetworkMode: fixtureNetwork,
      PidMode: "",
      IpcMode: "private",
      UTSMode: "",
      UsernsMode: "",
      Devices: null,
      DeviceRequests: null,
      LogConfig: { Type: "none", Config: {} },
      Binds: null,
      VolumesFrom: null,
      Memory: 134_217_728,
      MemorySwap: 134_217_728,
      NanoCpus: 500_000_000,
      PidsLimit: 64,
      ShmSize: 67_108_864,
      Tmpfs: { "/tmp": "rw,noexec,nosuid,nodev,size=16777216,mode=1777" },
      Mounts: mounts,
    },
    Mounts: mounts ? mounts.map(({ Type, Source, Target }) => ({ Type, Source, Destination: Target, Mode: "", RW: false, Propagation: "rprivate" })) : [],
    NetworkSettings: { Networks: networkRows, Ports: isFixture ? { "8443/tcp": null } : { "3128/tcp": null } },
  };
}

function rawNetworks() {
  const endpoint = (containerId, endpointId, name, ip, mac) => ({
    Name: name,
    EndpointID: endpointId,
    IPv4Address: `${ip}/24`,
    IPv6Address: "",
    MacAddress: mac,
  });
  const network = ({ role, name, id, subnet, gateway, peers }) => ({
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
    Containers: Object.fromEntries(peers.map(({ containerId, ...peer }) => [containerId, endpoint(containerId, peer.endpointId, peer.name, peer.ip, peer.mac)])),
    Options: { "com.docker.network.enable_ipv4": "true", "com.docker.network.enable_ipv6": "false" },
    Labels: { "org.desarrolloseguro.lab.run": RUN_ID, "org.desarrolloseguro.lab.role": role },
  });
  const fixtureName = PLAN.names.fixture;
  const proxyName = PLAN.names.proxy;
  return [
    network({
      role: "fixture-network", name: PLAN.names.fixtureNetwork, id: NETWORK_IDS.fixture,
      subnet: NETWORK_ADDRESSES.fixtureNetwork.subnet, gateway: NETWORK_ADDRESSES.fixtureNetwork.gateway,
      peers: [
        { name: fixtureName, containerId: FIXTURE_ID, endpointId: ENDPOINT_IDS.fixture, ip: NETWORK_ADDRESSES.fixtureNetwork.fixtureIp, mac: MACS.fixture },
        { name: proxyName, containerId: PROXY_ID, endpointId: ENDPOINT_IDS.proxyFixture, ip: NETWORK_ADDRESSES.fixtureNetwork.proxyIp, mac: MACS.proxyFixture },
      ],
    }),
    network({
      role: "browser-network", name: PLAN.names.browserNetwork, id: NETWORK_IDS.browser,
      subnet: NETWORK_ADDRESSES.browserNetwork.subnet, gateway: NETWORK_ADDRESSES.browserNetwork.gateway,
      peers: [{ name: proxyName, containerId: PROXY_ID, endpointId: ENDPOINT_IDS.proxyBrowser, ip: NETWORK_ADDRESSES.browserNetwork.proxyIp, mac: MACS.proxyBrowser }],
    }),
  ];
}

function verify(input = {}) {
  return verifyLabExecutorV2FixtureRuntimeInspection({
    plan: PLAN,
    imageIds: { fixture: IMAGE_ID, proxy: IMAGE_ID },
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    networkAddresses: NETWORK_ADDRESSES,
    rawNetworks: rawNetworks(),
    rawInspections: { fixture: [container("fixture")], proxy: [container("proxy")] },
    ...input,
  });
}

function verifyProxyReady(input = {}) {
  const inspections = input.rawInspections ?? { fixture: [container("fixture")], proxy: [container("proxy")] };
  if (!input.rawInspections) {
    inspections.proxy[0].State.Status = "running";
    inspections.proxy[0].State.Running = true;
  }
  return verifyLabExecutorV2FixtureProxyReadyInspection({
    plan: PLAN,
    imageIds: { fixture: IMAGE_ID, proxy: IMAGE_ID },
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    networkAddresses: NETWORK_ADDRESSES,
    rawNetworks: rawNetworks(),
    rawInspections: inspections,
    ...input,
  });
}

test("accepts running fixture and created connected proxy against raw Docker network snapshots", () => {
  const receipt = verify();
  assert.deepEqual(Object.keys(receipt).sort(), ["containers", "networkAddresses", "networks", "phase", "runId", "valid"]);
  assert.deepEqual(Object.keys(receipt.networks[0]).sort(), ["gateway", "id", "name", "peers", "subnet"]);
  assert.deepEqual(Object.keys(receipt.networks[0].peers[0]).sort(), ["containerId", "endpointId", "ipv4Address", "macAddress", "name"]);
  assert.deepEqual(Object.keys(receipt.containers[0]).sort(), [
    "commandVerified", "environmentVerified", "hardeningVerified", "id", "imageId", "mountsVerified", "name", "networks", "publishedPorts", "role", "state",
  ]);
  assert.deepEqual(Object.keys(receipt.containers[1].networks[1]).sort(), ["aliases", "endpointId", "ipAddress", "macAddress", "name", "networkId"]);
  assert.equal(receipt.valid, true);
  assert.equal(receipt.phase, "fixture-running-proxy-connected");
  assert.equal(receipt.runId, RUN_ID);
  assert.deepEqual(receipt.containers.map(({ role, state }) => ({ role, state })), [
    { role: "fixture", state: "running" },
    { role: "proxy", state: "created" },
  ]);
  assert.deepEqual(receipt.networks.map(({ name, peers }) => ({ name, peers: peers.map(({ name }) => name) })), [
    { name: PLAN.names.fixtureNetwork, peers: [PLAN.names.fixture, PLAN.names.proxy] },
    { name: PLAN.names.browserNetwork, peers: [PLAN.names.proxy] },
  ]);
  assert.deepEqual(receipt.containers[0].networks.map(({ name, aliases }) => ({ name, aliases })), [
    { name: PLAN.names.fixtureNetwork, aliases: ["public-audit-v2-fixture"] },
  ]);
  assert.deepEqual(receipt.containers[1].networks.map(({ name, aliases }) => ({ name, aliases })), [
    { name: PLAN.names.fixtureNetwork, aliases: [] },
    { name: PLAN.names.browserNetwork, aliases: ["public-capture-proxy"] },
  ]);
  assert.equal(receipt.containers.every((role) => role.publishedPorts === false && role.commandVerified && role.hardeningVerified && role.mountsVerified && role.environmentVerified), true);
  assert.equal(JSON.stringify(receipt).includes(CERTIFICATE_DIRECTORY), false);
  assert.equal(JSON.stringify(receipt).includes("DS_LAB_RUN_ID="), false);
  assert.equal(JSON.stringify(receipt).includes("/ms-playwright"), false);
  assert.equal(JSON.stringify(receipt).includes("fixture.pem"), false);
  assert.equal(Object.isFrozen(receipt), true);
  assert.equal(Object.isFrozen(receipt.containers[1].networks[1].aliases), true);
  assert.equal(Object.isFrozen(receipt.networks[0].peers[0]), true);
});

test("accepts both fixture and proxy running with the exact connected topology", () => {
  const receipt = verifyProxyReady();
  assert.deepEqual(Object.keys(receipt).sort(), ["containers", "networkAddresses", "networks", "phase", "runId", "valid"]);
  assert.equal(receipt.valid, true);
  assert.equal(receipt.phase, "fixture-proxy-ready");
  assert.equal(receipt.runId, RUN_ID);
  assert.deepEqual(receipt.containers.map(({ role, state }) => ({ role, state })), [
    { role: "fixture", state: "running" },
    { role: "proxy", state: "running" },
  ]);
  assert.deepEqual(receipt.networks.map(({ name, peers }) => ({ name, peers: peers.map(({ name }) => name) })), [
    { name: PLAN.names.fixtureNetwork, peers: [PLAN.names.fixture, PLAN.names.proxy] },
    { name: PLAN.names.browserNetwork, peers: [PLAN.names.proxy] },
  ]);
  assert.equal(Object.isFrozen(receipt), true);
  assert.equal(JSON.stringify(receipt).includes(CERTIFICATE_DIRECTORY), false);
});

test("proxy-ready inspection rejects created, paused, drifted, or extra-peer snapshots", () => {
  for (const [name, mutate] of [
    ["created", (raw) => { raw.State.Status = "created"; raw.State.Running = false; }],
    ["paused", (raw) => { raw.State.Paused = true; }],
    ["label", (raw) => { raw.Config.Labels["org.desarrolloseguro.lab.run"] = "foreign"; }],
    ["hardening", (raw) => { raw.HostConfig.Privileged = true; }],
    ["alias", (raw) => { raw.NetworkSettings.Networks[PLAN.names.browserNetwork].Aliases = ["foreign-alias"]; }],
  ]) {
    const inspections = { fixture: [container("fixture")], proxy: [container("proxy")] };
    inspections.proxy[0].State.Status = "running";
    inspections.proxy[0].State.Running = true;
    mutate(inspections.proxy[0]);
    assert.throws(() => verifyProxyReady({ rawInspections: inspections }), PROXY_READY_INVALID, name);
  }
  const networks = rawNetworks();
  networks[1].Containers["9".repeat(64)] = { ...networks[1].Containers[PROXY_ID], Name: "foreign-container" };
  assert.throws(() => verifyProxyReady({ rawNetworks: networks }), PROXY_READY_INVALID);
});

test("rejects malformed or extra input envelope and noncanonical identity", () => {
  assert.throws(() => verify({ unexpected: true }), INVALID);
  assert.throws(() => verify({ plan: { ...PLAN, runId: "../other" } }), INVALID);
  assert.throws(() => verify({ imageIds: { fixture: IMAGE_ID, proxy: `sha256:${"b".repeat(64)}` } }), INVALID);
  assert.throws(() => verify({ imageIds: { fixture: IMAGE_ID, proxy: IMAGE_ID, extra: IMAGE_ID } }), INVALID);
  assert.throws(() => verify({ fixtureIdentity: { ...FIXTURE_IDENTITY, root: true } }), INVALID);
  assert.throws(() => verify({ rawInspections: { fixture: [container("fixture")], proxy: [container("proxy")], executor: [] } }), INVALID);
  assert.throws(() => verify({ rawNetworks: { valid: true } }), INVALID);
});

test("requires fixture running and proxy created with consistent Docker state flags", () => {
  for (const [role, mutate] of [
    ["fixture", (raw) => { raw.State.Status = "created"; raw.State.Running = false; }],
    ["fixture", (raw) => { raw.State.Paused = true; }],
    ["fixture", (raw) => { raw.State.Error = "private error"; }],
    ["proxy", (raw) => { raw.State.Status = "running"; raw.State.Running = true; }],
    ["proxy", (raw) => { raw.State.Restarting = true; }],
    ["proxy", (raw) => { raw.State.OOMKilled = true; }],
  ]) {
    const rawInspections = { fixture: [container("fixture")], proxy: [container("proxy")] };
    mutate(rawInspections[role][0]);
    assert.throws(() => verify({ rawInspections }), INVALID, `${role} state`);
  }
});

test("rejects container identity, labels, image, ports, configuration and security drift", () => {
  const mutations = [
    (raw) => { raw.Id = "bad"; },
    (raw) => { raw.Name = "/wrong"; },
    (raw) => { raw.Image = "image:latest"; },
    (raw) => { raw.Config.Labels["org.desarrolloseguro.lab.role"] = "wrong"; },
    (raw) => { raw.Config.Labels.extra = "private"; },
    (raw) => { raw.Config.Entrypoint = ["sh"]; },
    (raw) => { raw.Config.Cmd = ["unexpected"]; },
    (raw) => { raw.Config.Env.push("OPENAI_API_KEY=secret-value"); },
    (raw) => { raw.HostConfig.PortBindings = { "8443/tcp": [{ HostPort: "8443" }] }; },
    (raw) => { raw.HostConfig.ReadonlyRootfs = false; },
    (raw) => { raw.HostConfig.Privileged = true; },
    (raw) => { raw.HostConfig.CapDrop = []; },
    (raw) => { raw.HostConfig.NetworkMode = "host"; },
    (raw) => { raw.HostConfig.Memory = 1; },
    (raw) => { raw.HostConfig.LogConfig.Type = "json-file"; },
    (raw) => { raw.HostConfig.Tmpfs["/tmp"] = "rw,size=1"; },
  ];
  for (const role of ["fixture", "proxy"]) {
    for (const mutate of mutations) {
      const rawInspections = { fixture: [container("fixture")], proxy: [container("proxy")] };
      mutate(rawInspections[role][0]);
      assert.throws(() => verify({ rawInspections }), INVALID, `${role} config drift`);
    }
  }
  for (const mutate of [
    (raw) => { raw.HostConfig.Mounts[0].ReadOnly = false; },
    (raw) => { raw.Mounts[0].RW = true; },
  ]) {
    const rawInspections = { fixture: [container("fixture")], proxy: [container("proxy")] };
    mutate(rawInspections.fixture[0]);
    assert.throws(() => verify({ rawInspections }), INVALID, "fixture mount drift");
  }
});

test("rejects endpoint and raw network topology drift including executor peers", () => {
  const containerMutations = [
    (raw) => { raw.NetworkSettings.Networks.unplanned = {}; },
    (raw) => { raw.NetworkSettings.Networks[PLAN.names.fixtureNetwork].EndpointID = "9".repeat(64); },
    (raw) => { raw.NetworkSettings.Networks[PLAN.names.fixtureNetwork].NetworkID = "9".repeat(64); },
    (raw) => { raw.NetworkSettings.Networks[PLAN.names.fixtureNetwork].IPAddress = "10.240.0.200"; },
    (raw) => { raw.NetworkSettings.Networks[PLAN.names.fixtureNetwork].Aliases = ["other"]; },
    (raw) => { raw.NetworkSettings.Networks[PLAN.names.fixtureNetwork].MacAddress = "02:42:ac:1e:00:09"; },
    (raw) => { raw.NetworkSettings.Networks[PLAN.names.fixtureNetwork].Unexpected = true; },
  ];
  for (const role of ["fixture", "proxy"]) {
    for (const mutate of containerMutations) {
      const rawInspections = { fixture: [container("fixture")], proxy: [container("proxy")] };
      mutate(rawInspections[role][0]);
      assert.throws(() => verify({ rawInspections }), INVALID, `${role} endpoint drift`);
    }
  }
  const networkMutations = [
    (networks) => { networks[0].IPAM.Config[0].Subnet = NETWORK_ADDRESSES.browserNetwork.subnet; },
    (networks) => { networks[0].IPAM.Config[0].Gateway = "10.240.0.1"; },
    (networks) => { networks[0].Internal = false; },
    (networks) => { networks[0].Labels["org.desarrolloseguro.lab.run"] = "other"; },
    (networks) => { networks[0].Containers["3".repeat(64)] = {}; },
    (networks) => { networks[1].Containers["3".repeat(64)] = {}; },
    (networks) => { networks[0].Containers[FIXTURE_ID].EndpointID = "9".repeat(64); },
    (networks) => { networks[0].Containers[FIXTURE_ID].IPv4Address = "10.240.0.99/24"; },
    (networks) => { networks[1].Containers[PROXY_ID].MacAddress = "02:42:ac:1f:00:09"; },
    (networks) => { networks[0].Containers[FIXTURE_ID].Name = "unexpected"; },
    (networks) => {
      const peer = networks[0].Containers[FIXTURE_ID];
      delete networks[0].Containers[FIXTURE_ID];
      networks[0].Containers["3".repeat(64)] = peer;
    },
    (networks) => { networks.push({ ...networks[0] }); },
  ];
  for (const mutate of networkMutations) {
    const observed = rawNetworks();
    mutate(observed);
    assert.throws(() => verify({ rawNetworks: observed }), INVALID, "network drift");
  }
});

test("does not return partial receipts or leak raw Docker metadata and errors", () => {
  const rawInspections = { fixture: [container("fixture")], proxy: [container("proxy")] };
  for (const raw of [rawInspections.fixture[0], rawInspections.proxy[0]]) {
    raw.Args = ["private argument"];
    raw.GraphDriver = { Data: { private: "secret metadata" } };
  }
  const receipt = verify({ rawInspections });
  const serialized = JSON.stringify(receipt);
  assert.equal(serialized.includes("private argument"), false);
  assert.equal(serialized.includes("secret metadata"), false);
  assert.throws(() => verify({ rawInspections: { fixture: [], proxy: [container("proxy")] } }), INVALID);
});
