import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import {
  verifyLabExecutorV2ContainerInspections,
  verifyLabExecutorV2ExecutorPreStartInspection,
  verifyLabExecutorV2PreStartInspections,
  verifyLabExecutorV2SupportContainerResourceInspection,
  verifyLabExecutorV2SupportPreStartInspection,
} from "./lab-executor-v2-container-inspection.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const CERTIFICATE_DIRECTORY = `/private/tmp/public-audit-v2-${RUN_ID}/certificates`;
const FIXTURE_IDENTITY = { uid: 501, gid: 20 };
const IMAGE_IDS = {
  fixture: `sha256:${"a".repeat(64)}`,
  proxy: `sha256:${"b".repeat(64)}`,
  executor: `sha256:${"c".repeat(64)}`,
};
const INHERITED_IMAGE_LABELS = {
  "org.opencontainers.image.source": "https://github.com/microsoft/playwright",
  "org.opencontainers.image.version": "1.65.0",
};
const CONTAINER_IDS = { fixture: "1".repeat(64), proxy: "2".repeat(64), executor: "3".repeat(64) };
const NETWORK_ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });
const FIXTURE_IP = NETWORK_ADDRESSES.fixtureNetwork.fixtureIp;
const PROXY_FIXTURE_IP = NETWORK_ADDRESSES.fixtureNetwork.proxyIp;
const EXECUTOR_IP = NETWORK_ADDRESSES.browserNetwork.executorIp;
const PROXY_BROWSER_IP = NETWORK_ADDRESSES.browserNetwork.proxyIp;

const RUN_PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });

function commonContainer(role) {
  const executor = role === "executor";
  const expectedRole = executor ? "public-audit-executor-v2" : role;
  const name = RUN_PLAN.names[role];
  const id = CONTAINER_IDS[role];
  const user = role === "fixture" ? `${FIXTURE_IDENTITY.uid}:${FIXTURE_IDENTITY.gid}` : role === "proxy" ? "10001:10001" : "1001:1001";
  const expectedMemory = executor ? 1_073_741_824 : 134_217_728;
  const expectedCpu = executor ? 1_000_000_000 : 500_000_000;
  const expectedPids = executor ? 128 : 64;
  const expectedShm = executor ? 134_217_728 : 67_108_864;
  const tmpfsOptions = executor
    ? "rw,noexec,nosuid,nodev,size=67108864,uid=1001,gid=1001,mode=700"
    : "rw,noexec,nosuid,nodev,size=16777216,mode=1777";
  const networks = role === "fixture"
    ? { [RUN_PLAN.names.fixtureNetwork]: endpoint(role, id, RUN_PLAN.names.fixtureNetwork, FIXTURE_IP, ["public-audit-v2-fixture"]) }
    : role === "proxy"
      ? {
        [RUN_PLAN.names.fixtureNetwork]: endpoint(role, id, RUN_PLAN.names.fixtureNetwork, PROXY_FIXTURE_IP, []),
        [RUN_PLAN.names.browserNetwork]: endpoint(role, id, RUN_PLAN.names.browserNetwork, PROXY_BROWSER_IP, ["public-capture-proxy"]),
      }
      : { [RUN_PLAN.names.browserNetwork]: endpoint(role, id, RUN_PLAN.names.browserNetwork, EXECUTOR_IP, []) };
  const mounts = expectedBindMounts(role);
  const environment = expectedEnvironment(role);
  return {
    Id: id,
    Name: `/${name}`,
    Image: IMAGE_IDS[role],
    State: { Status: "running", Running: true, Paused: false, Restarting: false, OOMKilled: false, Dead: false, ExitCode: 0, Error: "" },
    Config: {
      User: user,
      Entrypoint: executor ? ["node", "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs"] : ["node"],
      Cmd: executor
        ? ["apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js"]
        : [`scripts/public-audit-lab/lab-executor-v2-${role}-entrypoint.mjs`],
      Labels: { ...INHERITED_IMAGE_LABELS, "org.desarrolloseguro.lab.run": RUN_ID, "org.desarrolloseguro.lab.role": expectedRole },
      Env: environment.map(([key, value]) => `${key}=${value}`),
      Volumes: null,
    },
    HostConfig: {
      PortBindings: null,
      ReadonlyRootfs: true,
      Privileged: false,
      CapDrop: ["ALL"],
      CapAdd: null,
      SecurityOpt: ["no-new-privileges:true"],
      NetworkMode: role === "proxy" || role === "fixture" ? RUN_PLAN.names.fixtureNetwork : RUN_PLAN.names.browserNetwork,
      PidMode: "",
      IpcMode: "private",
      UTSMode: "",
      UsernsMode: "",
      Devices: null,
      DeviceRequests: null,
      LogConfig: { Type: "none", Config: {} },
      Binds: null,
      VolumesFrom: null,
      Memory: expectedMemory,
      MemorySwap: expectedMemory,
      NanoCpus: expectedCpu,
      PidsLimit: expectedPids,
      ShmSize: expectedShm,
      Tmpfs: { "/tmp": tmpfsOptions },
      Mounts: mounts.length ? mounts.map(({ Type, Source, Target, ReadOnly }) => ({ Type, Source, Target, ReadOnly })) : null,
    },
    Mounts: mounts.map(({ Type, Source, Target }) => ({ Type, Source, Destination: Target, Mode: "", RW: false, Propagation: "rprivate" })),
    NetworkSettings: { Networks: networks, Ports: role === "fixture" ? { "8443/tcp": null } : role === "proxy" ? { "3128/tcp": null } : {} },
  };
}

function endpoint(role, id, networkName, ipAddress, aliases) {
  const suffix = networkName.includes("fixture") ? "a" : "b";
  const containerPart = role === "fixture" ? "1" : role === "proxy" ? "2" : "3";
  const networkPart = networkName.includes("fixture") ? "a" : "b";
  return {
    NetworkID: networkPart.repeat(64),
    EndpointID: `${containerPart}${suffix}`.repeat(32),
    Gateway: networkName.includes("fixture") ? NETWORK_ADDRESSES.fixtureNetwork.gateway : NETWORK_ADDRESSES.browserNetwork.gateway,
    IPAddress: ipAddress,
    IPPrefixLen: 24,
    IPv6Gateway: "",
    GlobalIPv6Address: "",
    GlobalIPv6PrefixLen: 0,
    MacAddress: role === "fixture" ? "02:42:ac:1e:00:02" : role === "proxy" ? networkName.includes("fixture") ? "02:42:ac:1e:00:03" : "02:42:ac:1f:00:03" : "02:42:ac:1f:00:02",
    IPAMConfig: {},
    Links: null,
    DriverOpts: {},
    GwPriority: 0,
    Aliases: aliases.length ? aliases : null,
    DNSNames: [RUN_PLAN.names[role], id.slice(0, 12), ...aliases],
  };
}

function expectedBindMounts(role) {
  const bind = (sourceName, target) => ({
    Type: "bind",
    Source: `${CERTIFICATE_DIRECTORY}/${sourceName}`,
    Target: target,
    ReadOnly: true,
  });
  if (role === "fixture") return [
    bind("leaf.pem", "/run/public-audit-lab/leaf.pem"),
    bind("leaf.key", "/run/public-audit-lab/leaf.key"),
  ];
  if (role === "executor") return [bind("fixture-ca.pem", "/run/public-audit-lab/fixture-ca.pem")];
  return [];
}

function expectedEnvironment(role) {
  const imageBase = [
    ["PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"],
    ["LANG", "C.UTF-8"],
    ["LC_ALL", "C.UTF-8"],
    ["PLAYWRIGHT_BROWSERS_PATH", "/ms-playwright"],
  ];
  if (role === "fixture") return [
    ...imageBase,
    ["HOME", "/tmp/public-audit-lab-v2"],
    ["DS_LAB_RUN_ID", RUN_ID],
    ["DS_LAB_HOSTNAME", `scan-${RUN_ID}.example.net`],
    ["DS_LAB_CERTIFICATE_PATH", "/run/public-audit-lab/leaf.pem"],
    ["DS_LAB_PRIVATE_KEY_PATH", "/run/public-audit-lab/leaf.key"],
  ];
  if (role === "proxy") return [
    ...imageBase,
    ["HOME", "/tmp/public-audit-lab-v2"],
    ["DS_LAB_RUN_ID", RUN_ID],
    ["DS_LAB_HOSTNAME", `scan-${RUN_ID}.example.net`],
    ["DS_LAB_PROXY_HOST", PROXY_BROWSER_IP],
  ];
  return [
    ...imageBase,
    ["DS_LAB_RUN_ID", RUN_ID],
    ["DS_LAB_CAPTURE_HOSTNAME", `scan-${RUN_ID}.example.net`],
  ];
}

function rawInspections() {
  return {
    fixture: [commonContainer("fixture")],
    proxy: [commonContainer("proxy")],
    executor: [commonContainer("executor")],
  };
}

function createdExecutorSnapshot() {
  const raw = commonContainer("executor");
  raw.State = { ...raw.State, Status: "created", Running: false };
  raw.NetworkSettings.Networks[RUN_PLAN.names.browserNetwork] = {
    IPAMConfig: { IPv4Address: NETWORK_ADDRESSES.browserNetwork.executorIp },
    Links: null,
    Aliases: null,
    DriverOpts: null,
    GwPriority: 0,
    NetworkID: "",
    EndpointID: "",
    Gateway: "",
    IPAddress: "",
    MacAddress: "",
    IPPrefixLen: 0,
    IPv6Gateway: "",
    GlobalIPv6Address: "",
    GlobalIPv6PrefixLen: 0,
    DNSNames: null,
  };
  return raw;
}

function createdSupportSnapshot(role) {
  const raw = commonContainer(role);
  raw.Image = IMAGE_IDS.fixture;
  const reservedIp = role === "fixture" ? FIXTURE_IP : PROXY_FIXTURE_IP;
  raw.State = { ...raw.State, Status: "created", Running: false };
  raw.NetworkSettings.Networks = {
    [RUN_PLAN.names.fixtureNetwork]: {
      IPAMConfig: { IPv4Address: reservedIp },
      Links: null,
      Aliases: role === "fixture" ? ["public-audit-v2-fixture"] : null,
      DriverOpts: null,
      GwPriority: 0,
      NetworkID: "",
      EndpointID: "",
      Gateway: "",
      IPAddress: "",
      MacAddress: "",
      IPPrefixLen: 0,
      IPv6Gateway: "",
      GlobalIPv6Address: "",
      GlobalIPv6PrefixLen: 0,
      DNSNames: null,
    },
  };
  return raw;
}

function rawCreatedSupportNetworkInspection() {
  const network = ({ id, name, role, subnet, gateway }) => ({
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
    Containers: {},
    Options: { "com.docker.network.enable_ipv4": "true", "com.docker.network.enable_ipv6": "false" },
    Labels: { "org.desarrolloseguro.lab.run": RUN_ID, "org.desarrolloseguro.lab.role": role },
  });
  return [
    network({ id: "a".repeat(64), name: RUN_PLAN.names.fixtureNetwork, role: "fixture-network", subnet: NETWORK_ADDRESSES.fixtureNetwork.subnet, gateway: NETWORK_ADDRESSES.fixtureNetwork.gateway }),
    network({ id: "b".repeat(64), name: RUN_PLAN.names.browserNetwork, role: "browser-network", subnet: NETWORK_ADDRESSES.browserNetwork.subnet, gateway: NETWORK_ADDRESSES.browserNetwork.gateway }),
  ];
}

function verifySupportCreated(rawInspections = { fixture: [createdSupportSnapshot("fixture")], proxy: [createdSupportSnapshot("proxy")] }, overrides = {}) {
  return verifyLabExecutorV2SupportPreStartInspection({
    plan: RUN_PLAN,
    imageIds: { fixture: IMAGE_IDS.fixture, proxy: IMAGE_IDS.fixture },
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    networkAddresses: NETWORK_ADDRESSES,
    rawNetworks: rawCreatedSupportNetworkInspection(),
    rawInspections,
    ...overrides,
  });
}

test("validates individual created fixture and proxy resources for partial recovery", () => {
  for (const role of ["fixture", "proxy"]) {
    const projection = verifyLabExecutorV2SupportContainerResourceInspection({
      plan: RUN_PLAN,
      imageId: IMAGE_IDS.fixture,
      fixtureIdentity: FIXTURE_IDENTITY,
      certificateDirectory: CERTIFICATE_DIRECTORY,
      networkAddresses: NETWORK_ADDRESSES,
      role,
      rawInspection: [createdSupportSnapshot(role)],
    });
    assert.deepEqual(projection, {
      valid: true,
      runId: RUN_ID,
      resourceType: "container",
      role,
      name: RUN_PLAN.names[role],
      id: CONTAINER_IDS[role],
      imageId: IMAGE_IDS.fixture,
      state: "created",
      primaryNetwork: RUN_PLAN.names.fixtureNetwork,
      reservedIp: role === "fixture" ? FIXTURE_IP : PROXY_FIXTURE_IP,
      endpointAttached: false,
      publishedPorts: false,
      commandVerified: true,
      hardeningVerified: true,
      mountsVerified: true,
      environmentVerified: true,
    });
    assert.equal(Object.isFrozen(projection), true);
    assert.equal(JSON.stringify(projection).includes(CERTIFICATE_DIRECTORY), false);
  }
});

test("partial container recovery rejects identity and consumed configuration drift", () => {
  const mutations = [
    (raw) => { raw.Name = "/foreign"; },
    (raw) => { raw.Config.Labels["org.desarrolloseguro.lab.run"] = "0".repeat(36); },
    (raw) => { raw.Config.Labels["org.desarrolloseguro.lab.role"] = "proxy"; },
    (raw) => { raw.Image = IMAGE_IDS.proxy; },
    (raw) => { raw.State.Status = "running"; raw.State.Running = true; },
    (raw) => { raw.HostConfig.Privileged = true; },
    (raw) => { raw.Config.Env.push("UNEXPECTED=value"); },
    (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].IPAMConfig.IPv4Address = "10.240.1.9"; },
    (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].EndpointID = "9".repeat(64); },
  ];
  for (const mutate of mutations) {
    const raw = createdSupportSnapshot("fixture");
    mutate(raw);
    assert.throws(() => verifyLabExecutorV2SupportContainerResourceInspection({
      plan: RUN_PLAN,
      imageId: IMAGE_IDS.fixture,
      fixtureIdentity: FIXTURE_IDENTITY,
      certificateDirectory: CERTIFICATE_DIRECTORY,
      networkAddresses: NETWORK_ADDRESSES,
      role: "fixture",
      rawInspection: [raw],
    }), { message: "lab_executor_v2_support_container_resource_inspection_invalid" });
  }
  assert.throws(() => verifyLabExecutorV2SupportContainerResourceInspection({
    plan: RUN_PLAN,
    imageId: IMAGE_IDS.fixture,
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    networkAddresses: NETWORK_ADDRESSES,
    role: "executor",
    rawInspection: [createdSupportSnapshot("fixture")],
  }), { message: "lab_executor_v2_support_container_resource_inspection_invalid" });
});

function normalizedNetworkInspection() {
  const peer = (role, networkName, ipAddress) => {
    const containerName = role === "fixture" ? RUN_PLAN.names.fixture : role === "proxy" ? RUN_PLAN.names.proxy : RUN_PLAN.names.executor;
    const containerId = CONTAINER_IDS[role];
    const endpointRow = endpoint(role, containerId, networkName, ipAddress, []);
    return {
      name: containerName,
      containerId,
      endpointId: endpointRow.EndpointID,
      macAddress: endpointRow.MacAddress,
      ipv4Address: ipAddress,
    };
  };
  return {
    valid: true,
    networks: [
      {
        id: "a".repeat(64), name: RUN_PLAN.names.fixtureNetwork, driver: "bridge", internal: true, enableIPv6: false,
        subnet: NETWORK_ADDRESSES.fixtureNetwork.subnet, gateway: NETWORK_ADDRESSES.fixtureNetwork.gateway,
        peers: [peer("fixture", RUN_PLAN.names.fixtureNetwork, FIXTURE_IP), peer("proxy", RUN_PLAN.names.fixtureNetwork, PROXY_FIXTURE_IP)], status: null,
      },
      {
        id: "b".repeat(64), name: RUN_PLAN.names.browserNetwork, driver: "bridge", internal: true, enableIPv6: false,
        subnet: NETWORK_ADDRESSES.browserNetwork.subnet, gateway: NETWORK_ADDRESSES.browserNetwork.gateway,
        peers: [peer("proxy", RUN_PLAN.names.browserNetwork, PROXY_BROWSER_IP), peer("executor", RUN_PLAN.names.browserNetwork, EXECUTOR_IP)], status: null,
      },
    ],
  };
}

function normalizedPreStartNetworkInspection() {
  const inspection = normalizedNetworkInspection();
  inspection.networks[1].peers = inspection.networks[1].peers.filter(({ name }) => name !== RUN_PLAN.names.executor);
  return inspection;
}

function verify(raw = rawInspections(), overrides = {}) {
  return verifyLabExecutorV2ContainerInspections({
    plan: RUN_PLAN,
    imageIds: IMAGE_IDS,
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    networkInspection: normalizedNetworkInspection(),
    networkAddresses: NETWORK_ADDRESSES,
    rawInspections: raw,
    ...overrides,
  });
}

function verifyPreStart(raw = { fixture: [commonContainer("fixture")], proxy: [commonContainer("proxy")], executor: [createdExecutorSnapshot()] }, overrides = {}) {
  return verifyLabExecutorV2PreStartInspections({
    plan: RUN_PLAN,
    imageIds: IMAGE_IDS,
    fixtureIdentity: FIXTURE_IDENTITY,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    networkInspection: normalizedPreStartNetworkInspection(),
    networkAddresses: NETWORK_ADDRESSES,
    rawInspections: raw,
    ...overrides,
  });
}

test("normalizes fixture, proxy and running executor without disclosing environment or mount sources", () => {
  const normalized = verify();
  assert.equal(normalized.valid, true);
  assert.equal(normalized.runId, RUN_ID);
  assert.deepEqual(normalized.containers.map(({ role, state }) => ({ role, state })), [
    { role: "fixture", state: "running" },
    { role: "proxy", state: "running" },
    { role: "public-audit-executor-v2", state: "running" },
  ]);
  const serialized = JSON.stringify(normalized);
  assert.equal(serialized.includes(CERTIFICATE_DIRECTORY), false);
  assert.equal(serialized.includes("DS_LAB_RUN_ID="), false);
  assert.equal(serialized.includes("/ms-playwright"), false);
  assert.equal(normalized.containers[1].networks.find(({ name }) => name === RUN_PLAN.names.browserNetwork).aliases.includes("public-capture-proxy"), true);
  assert.equal(normalized.containers[2].commandVerified, true);
  assert.deepEqual(normalized.containers[2].networks[0].aliases, []);
});

test("rejects malformed or mismatched run plan, IDs, and raw snapshot envelope", () => {
  assert.throws(() => verify(rawInspections(), { plan: { ...RUN_PLAN, runId: "../other" } }), { message: "lab_executor_v2_container_inspection_invalid" });
  assert.throws(() => verify(rawInspections(), { imageIds: { ...IMAGE_IDS, executor: "tag:latest" } }), { message: "lab_executor_v2_container_inspection_invalid" });
  assert.throws(() => verify({ ...rawInspections(), fixture: [] }), { message: "lab_executor_v2_container_inspection_invalid" });
  assert.throws(() => verify({ ...rawInspections(), proxy: [commonContainer("proxy"), commonContainer("proxy")] }), { message: "lab_executor_v2_container_inspection_invalid" });
});

test("rejects raw container drift independently for every role and critical field", () => {
  const cases = [
    ["id", (raw) => { raw.Id = "bad"; }],
    ["name", (raw) => { raw.Name = "/wrong"; }],
    ["image", (raw) => { raw.Image = `sha256:${"d".repeat(64)}`; }],
    ["run label", (raw) => { raw.Config.Labels["org.desarrolloseguro.lab.run"] = "other"; }],
    ["role label", (raw) => { raw.Config.Labels["org.desarrolloseguro.lab.role"] = "other"; }],
    ["state", (raw, role) => { raw.State.Status = role === "executor" ? "created" : "exited"; raw.State.Running = false; }],
    ["host port", (raw) => { raw.HostConfig.PortBindings = { "443/tcp": [{ HostPort: "443" }] }; }],
    ["network membership", (raw) => { raw.NetworkSettings.Networks.unplanned = endpoint("proxy", CONTAINER_IDS.proxy, "unplanned", PROXY_BROWSER_IP, ["extra"]); }],
    ["extra alias", (raw) => { Object.values(raw.NetworkSettings.Networks)[0].Aliases = ["unexpected"]; }],
    ["extra DNS name", (raw) => { Object.values(raw.NetworkSettings.Networks)[0].DNSNames.push("unexpected"); }],
    ["malformed network options", (raw) => { Object.values(raw.NetworkSettings.Networks)[0].IPAMConfig = { Subnet: "0.0.0.0/0" }; }],
    ["user", (raw) => { raw.Config.User = "0:0"; }],
    ["writable root", (raw) => { raw.HostConfig.ReadonlyRootfs = false; }],
    ["privileged", (raw) => { raw.HostConfig.Privileged = true; }],
    ["capabilities dropped", (raw) => { raw.HostConfig.CapDrop = []; }],
    ["capability added", (raw) => { raw.HostConfig.CapAdd = ["NET_ADMIN"]; }],
    ["no new privileges", (raw) => { raw.HostConfig.SecurityOpt = []; }],
    ["host device", (raw) => { raw.HostConfig.Devices = [{ PathOnHost: "/dev/null", PathInContainer: "/dev/null", CgroupPermissions: "rwm" }]; }],
    ["device request", (raw) => { raw.HostConfig.DeviceRequests = [{ Driver: "nvidia" }]; }],
    ["logging driver", (raw) => { raw.HostConfig.LogConfig.Type = "json-file"; }],
    ["logging options", (raw) => { raw.HostConfig.LogConfig.Config["max-size"] = "1m"; }],
    ["host network namespace", (raw) => { raw.HostConfig.NetworkMode = "host"; }],
    ["host pid namespace", (raw) => { raw.HostConfig.PidMode = "host"; }],
    ["shared ipc namespace", (raw) => { raw.HostConfig.IpcMode = "host"; }],
    ["host uts namespace", (raw) => { raw.HostConfig.UTSMode = "host"; }],
    ["host user namespace", (raw) => { raw.HostConfig.UsernsMode = "host"; }],
    ["memory", (raw) => { raw.HostConfig.Memory = 1; }],
    ["swap", (raw) => { raw.HostConfig.MemorySwap = 1; }],
    ["cpu", (raw) => { raw.HostConfig.NanoCpus = 1; }],
    ["pids", (raw) => { raw.HostConfig.PidsLimit = 1; }],
    ["shm", (raw) => { raw.HostConfig.ShmSize = 1; }],
    ["tmpfs", (raw) => { raw.HostConfig.Tmpfs["/tmp"] = "rw,size=1"; }],
    ["bind mount", (raw) => { if (raw.Mounts.length) raw.Mounts[0].RW = true; else raw.Mounts.push({ Type: "bind", RW: true }); }],
    ["bind propagation", (raw) => { if (raw.Mounts.length) raw.Mounts[0].Propagation = "rshared"; else raw.Mounts.push({ Type: "bind", Source: "/unexpected", Destination: "/extra", Mode: "ro", RW: false, Propagation: "rshared" }); }],
    ["tmpfs reported as actual Mount", (raw) => { raw.Mounts.push({ Type: "tmpfs", Destination: "/tmp", Mode: "rw", RW: true, Propagation: "" }); }],
    ["secret environment", (raw) => { raw.Config.Env.push("OPENAI_API_KEY=secret-value"); }],
  ];
  for (const role of ["fixture", "proxy", "executor"]) {
    for (const [field, mutate] of cases) {
      const observed = rawInspections();
      mutate(observed[role][0], role);
      assert.throws(() => verify(observed), { message: "lab_executor_v2_container_inspection_invalid" }, `${role}: ${field}`);
    }
  }
});

test("runtime gate rejects executor entrypoint and command drift independently", () => {
  for (const [field, mutate] of [
    ["entrypoint", (raw) => { raw.Config.Entrypoint = ["node", "unexpected.mjs"]; }],
    ["command", (raw) => { raw.Config.Cmd = ["unexpected.js"]; }],
  ]) {
    const observed = rawInspections();
    mutate(observed.executor[0]);
    assert.throws(() => verify(observed), { message: "lab_executor_v2_container_inspection_invalid" }, field);
  }
});

test("runtime gate rejects fixture and proxy entrypoint and command drift independently", () => {
  for (const role of ["fixture", "proxy"]) {
    for (const [field, mutate] of [
      ["entrypoint", (raw) => { raw.Config.Entrypoint = ["node", "unexpected.mjs"]; }],
      ["command", (raw) => { raw.Config.Cmd = ["unexpected.mjs"]; }],
    ]) {
      const observed = rawInspections();
      mutate(observed[role][0]);
      assert.throws(() => verify(observed), { message: "lab_executor_v2_container_inspection_invalid" }, `${role}: ${field}`);
    }
  }
});

test("proxy environment rejects legacy or additional configuration keys", () => {
  const legacyKeys = ["DS_LAB_ALLOWED_HOSTS", "DS_LAB_FIXTURE_ALIAS", "DS_LAB_FIXTURE_PORT", "DS_LAB_PROXY_PORT"];
  for (const key of legacyKeys) {
    const observed = rawInspections();
    observed.proxy[0].Config.Env.push(`${key}=unexpected`);
    assert.throws(() => verify(observed), { message: "lab_executor_v2_container_inspection_invalid" }, key);
  }
});

test("rejects incorrect explicit aliases and required environment values", () => {
  const badFixtureAlias = rawInspections();
  badFixtureAlias.fixture[0].NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].Aliases = ["unexpected"];
  assert.throws(() => verify(badFixtureAlias), { message: "lab_executor_v2_container_inspection_invalid" });

  const badProxyAlias = rawInspections();
  badProxyAlias.proxy[0].NetworkSettings.Networks[RUN_PLAN.names.browserNetwork].Aliases = ["public-capture-proxy", "unexpected"];
  assert.throws(() => verify(badProxyAlias), { message: "lab_executor_v2_container_inspection_invalid" });

  const badHostname = rawInspections();
  badHostname.executor[0].Config.Env.push("DS_LAB_CAPTURE_HOSTNAME=attacker.invalid");
  assert.throws(() => verify(badHostname), { message: "lab_executor_v2_container_inspection_invalid" });
});

test("cross-correlates every inspected network endpoint against the normalized network inventory", () => {
  const mutations = [
    (result) => { result.networks[0].peers[0].containerId = "9".repeat(64); },
    (result) => { result.networks[0].peers[0].endpointId = "9".repeat(64); },
    (result) => { result.networks[1].peers[0].ipv4Address = "172.31.0.4"; },
    (result) => { result.networks[1].id = "9".repeat(64); },
    (result) => { result.networks[1].peers.pop(); },
  ];
  for (const mutate of mutations) {
    const network = normalizedNetworkInspection();
    mutate(network);
    assert.throws(() => verify(rawInspections(), { networkInspection: network }), { message: "lab_executor_v2_container_inspection_invalid" });
  }
});

test("rejects address-plan and container-inspect drift even when network snapshots agree with each other", () => {
  const raw = rawInspections();
  const networkInspection = normalizedNetworkInspection();
  const alteredIp = NETWORK_ADDRESSES.fixtureNetwork.subnet.replace(/\.0\/24$/u, ".4");
  raw.fixture[0].NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].IPAddress = alteredIp;
  networkInspection.networks[0].peers.find(({ name }) => name === RUN_PLAN.names.fixture).ipv4Address = alteredIp;
  assert.throws(() => verify(raw, { networkInspection }), { message: "lab_executor_v2_container_inspection_invalid" });

  assert.throws(() => verify(rawInspections(), { networkAddresses: undefined }), {
    message: "lab_executor_v2_container_inspection_invalid",
  });
  assert.throws(() => verify(rawInspections(), { networkAddresses: { ...NETWORK_ADDRESSES, runId: "4b30ce5b-1c5a-4ba5-937f-72a7d8f8e131" } }), {
    message: "lab_executor_v2_container_inspection_invalid",
  });
});

test("accepts Engine-generated local-unicast MACs only when network and container snapshots match", () => {
  const raw = rawInspections();
  const networkInspection = normalizedNetworkInspection();
  const macAddress = "b6:01:7f:9b:be:ee";
  raw.fixture[0].NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].MacAddress = macAddress;
  networkInspection.networks[0].peers.find(({ name }) => name === RUN_PLAN.names.fixture).macAddress = macAddress;
  assert.equal(verify(raw, { networkInspection }).valid, true);
  raw.fixture[0].NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].MacAddress = "a4:01:7f:9b:be:ee";
  assert.throws(() => verify(raw, { networkInspection }), { message: "lab_executor_v2_container_inspection_invalid" });
});

test("pre-start gate accepts only the created executor with exact unattached network state", () => {
  const verified = verifyLabExecutorV2ExecutorPreStartInspection({
    plan: RUN_PLAN,
    imageId: IMAGE_IDS.executor,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    networkAddresses: NETWORK_ADDRESSES,
    rawInspection: [createdExecutorSnapshot()],
  });
  assert.deepEqual(verified, {
    valid: true,
    phase: "executor-created",
    runId: RUN_ID,
    container: {
      role: "public-audit-executor-v2",
      name: RUN_PLAN.names.executor,
      id: CONTAINER_IDS.executor,
      state: "created",
      imageId: IMAGE_IDS.executor,
      networkNames: [RUN_PLAN.names.browserNetwork],
      endpointAttached: false,
      publishedPorts: false,
      hardeningVerified: true,
      mountsVerified: true,
      environmentVerified: true,
      commandVerified: true,
    },
  });
  const serialized = JSON.stringify(verified);
  assert.equal(serialized.includes(CERTIFICATE_DIRECTORY), false);
  assert.equal(serialized.includes("DS_LAB_RUN_ID="), false);
});

test("pre-start gate rejects any unexpected attached endpoint field or configuration drift", () => {
  const mutations = [
    (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.browserNetwork].IPAMConfig = null; },
    (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.browserNetwork].IPAMConfig = { IPv4Address: "10.255.67.4" }; },
    (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.browserNetwork].IPAMConfig.IPv6Address = "fd00::4"; },
    (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.browserNetwork].IPAMConfig.Subnet = NETWORK_ADDRESSES.browserNetwork.subnet; },
    (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.browserNetwork].IPAddress = "172.31.0.2"; },
    (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.browserNetwork].Aliases = []; },
    (raw) => { raw.NetworkSettings.Networks.unplanned = {}; },
    (raw) => { raw.State.Status = "running"; raw.State.Running = true; },
    (raw) => { raw.HostConfig.NetworkMode = "host"; },
    (raw) => { raw.Config.Env.push("OPENAI_API_KEY=secret-value"); },
    (raw) => { raw.Config.Entrypoint = ["node", "unexpected.mjs"]; },
    (raw) => { raw.Config.Cmd = ["unexpected.js"]; },
  ];
  for (const mutate of mutations) {
    const raw = createdExecutorSnapshot();
    mutate(raw);
    assert.throws(() => verifyLabExecutorV2ExecutorPreStartInspection({
      plan: RUN_PLAN,
      imageId: IMAGE_IDS.executor,
      certificateDirectory: CERTIFICATE_DIRECTORY,
      networkAddresses: NETWORK_ADDRESSES,
      rawInspection: [raw],
    }), { message: "lab_executor_v2_container_inspection_invalid" });
  }
});

test("composite pre-start receipt includes running fixture/proxy, executor config and incomplete network peers", () => {
  const receipt = verifyPreStart();
  assert.equal(receipt.valid, true);
  assert.equal(receipt.phase, "pre-start-composite");
  assert.deepEqual(receipt.containers.map(({ role, state }) => ({ role, state })), [
    { role: "fixture", state: "running" },
    { role: "proxy", state: "running" },
  ]);
  assert.equal(receipt.executor.state, "created");
  assert.equal(receipt.executor.commandVerified, true);
  assert.equal(receipt.containers.find(({ role }) => role === "fixture").commandVerified, true);
  assert.equal(receipt.containers.find(({ role }) => role === "proxy").commandVerified, true);
  assert.equal(receipt.networkInspection.networks[1].peers.some(({ name }) => name === RUN_PLAN.names.executor), false);
  assert.equal(JSON.stringify(receipt).includes(CERTIFICATE_DIRECTORY), false);
});

test("composite pre-start gate rejects fixture/proxy/network drift before executor attach", () => {
  const cases = [
    (raw) => { raw.fixture[0].State.Status = "created"; raw.fixture[0].State.Running = false; },
    (raw) => { raw.proxy[0].Config.Labels["org.desarrolloseguro.lab.role"] = "other"; },
    (raw) => { raw.proxy[0].NetworkSettings.Networks[RUN_PLAN.names.browserNetwork].Aliases.push("unexpected"); },
    (raw) => { raw.executor[0].NetworkSettings.Networks[RUN_PLAN.names.browserNetwork].EndpointID = "9".repeat(64); },
  ];
  for (const mutate of cases) {
    const raw = { fixture: [commonContainer("fixture")], proxy: [commonContainer("proxy")], executor: [createdExecutorSnapshot()] };
    mutate(raw);
    assert.throws(() => verifyPreStart(raw), { message: "lab_executor_v2_container_inspection_invalid" });
  }
  const networkInspection = normalizedPreStartNetworkInspection();
  networkInspection.networks[1].peers.push(networkInspection.networks[0].peers[0]);
  assert.throws(() => verifyPreStart(undefined, { networkInspection }), { message: "lab_executor_v2_container_inspection_invalid" });
  const allocatedDrift = normalizedPreStartNetworkInspection();
  allocatedDrift.networks[0].gateway = "10.240.0.9";
  assert.throws(() => verifyPreStart(undefined, { networkInspection: allocatedDrift }), { message: "lab_executor_v2_container_inspection_invalid" });
});

test("support-created gate accepts only empty planned networks and exact created support reservations", () => {
  const receipt = verifySupportCreated();
  assert.deepEqual(Object.keys(receipt).sort(), ["containers", "networkAddresses", "networks", "phase", "runId", "valid"]);
  assert.equal(receipt.valid, true);
  assert.equal(receipt.phase, "support-created");
  assert.equal(receipt.runId, RUN_ID);
  assert.deepEqual(receipt.networks.map(({ name, peers }) => ({ name, peers })), [
    { name: RUN_PLAN.names.fixtureNetwork, peers: [] },
    { name: RUN_PLAN.names.browserNetwork, peers: [] },
  ]);
  assert.deepEqual(receipt.containers.map(({ role, state, primaryNetwork, reservedIp, endpointAttached }) => ({
    role, state, primaryNetwork, reservedIp, endpointAttached,
  })), [
    { role: "fixture", state: "created", primaryNetwork: RUN_PLAN.names.fixtureNetwork, reservedIp: FIXTURE_IP, endpointAttached: false },
    { role: "proxy", state: "created", primaryNetwork: RUN_PLAN.names.fixtureNetwork, reservedIp: PROXY_FIXTURE_IP, endpointAttached: false },
  ]);
  assert.equal(Object.isFrozen(receipt.networkAddresses.fixtureNetwork), true);
  assert.equal(Object.isFrozen(receipt.networks[0].peers), true);
  assert.equal(Object.isFrozen(receipt.containers[0]), true);
  const serialized = JSON.stringify(receipt);
  assert.equal(serialized.includes(CERTIFICATE_DIRECTORY), false);
  assert.equal(serialized.includes("DS_LAB_RUN_ID="), false);
  assert.equal(serialized.includes("/ms-playwright"), false);
});

test("support-created gate accepts omitted HostConfig.Mounts only for the mountless proxy", () => {
  const snapshots = { fixture: [createdSupportSnapshot("fixture")], proxy: [createdSupportSnapshot("proxy")] };
  delete snapshots.proxy[0].HostConfig.Mounts;
  assert.equal(verifySupportCreated(snapshots).valid, true);

  const missingFixtureMounts = { fixture: [createdSupportSnapshot("fixture")], proxy: [createdSupportSnapshot("proxy")] };
  delete missingFixtureMounts.fixture[0].HostConfig.Mounts;
  assert.throws(() => verifySupportCreated(missingFixtureMounts), {
    message: "lab_executor_v2_support_pre_start_inspection_invalid",
  });
});

test("support-created gate rejects altered role configuration and any attached support endpoint", () => {
  const mutations = [
    ["status", (raw) => { raw.State.Status = "running"; raw.State.Running = true; }],
    ["running flag", (raw) => { raw.State.Running = true; }],
    ["paused", (raw) => { raw.State.Paused = true; }],
    ["restarting", (raw) => { raw.State.Restarting = true; }],
    ["OOM killed", (raw) => { raw.State.OOMKilled = true; }],
    ["dead", (raw) => { raw.State.Dead = true; }],
    ["state error", (raw) => { raw.State.Error = "private error"; }],
    ["id", (raw) => { raw.Id = "bad"; }],
    ["name", (raw) => { raw.Name = "/wrong"; }],
    ["image tag", (raw) => { raw.Image = "image:latest"; }],
    ["run label", (raw) => { raw.Config.Labels["org.desarrolloseguro.lab.run"] = "other"; }],
    ["role label", (raw) => { raw.Config.Labels["org.desarrolloseguro.lab.role"] = "other"; }],
    ["extra label", (raw) => { raw.Config.Labels.extra = "unexpected"; }],
    ["network mode", (raw) => { raw.HostConfig.NetworkMode = "host"; }],
    ["wrong network", (raw) => { raw.NetworkSettings.Networks.unplanned = {}; }],
    ["missing network", (raw) => { raw.NetworkSettings.Networks = {}; }],
    ["reservation absent", (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].IPAMConfig = null; }],
    ["reservation wrong", (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].IPAMConfig.IPv4Address = "10.255.67.4"; }],
    ["reservation extra field", (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].IPAMConfig.IPv6Address = "fd00::4"; }],
    ["connected network id", (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].NetworkID = "a".repeat(64); }],
    ["connected endpoint id", (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].EndpointID = "a".repeat(64); }],
    ["effective address", (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].IPAddress = FIXTURE_IP; }],
    ["extra endpoint field", (raw) => { raw.NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork].Unexpected = true; }],
    ["entrypoint", (raw) => { raw.Config.Entrypoint = ["node", "unexpected.mjs"]; }],
    ["command", (raw) => { raw.Config.Cmd = ["unexpected.mjs"]; }],
    ["environment", (raw) => { raw.Config.Env.push("OPENAI_API_KEY=secret-value"); }],
    ["user", (raw) => { raw.Config.User = "0:0"; }],
    ["port binding", (raw) => { raw.HostConfig.PortBindings = { "443/tcp": [{ HostPort: "443" }] }; }],
    ["writable root", (raw) => { raw.HostConfig.ReadonlyRootfs = false; }],
    ["privileged", (raw) => { raw.HostConfig.Privileged = true; }],
    ["capability", (raw) => { raw.HostConfig.CapAdd = ["NET_ADMIN"]; }],
    ["memory", (raw) => { raw.HostConfig.Memory = 1; }],
    ["mount", (raw) => { raw.HostConfig.Mounts = [...(raw.HostConfig.Mounts ?? []), { Type: "bind", Source: "/secret", Target: "/secret", ReadOnly: false }]; }],
  ];
  for (const role of ["fixture", "proxy"]) {
    for (const [field, mutate] of mutations) {
      const snapshots = { fixture: [createdSupportSnapshot("fixture")], proxy: [createdSupportSnapshot("proxy")] };
      mutate(snapshots[role][0]);
      assert.throws(() => verifySupportCreated(snapshots), {
        message: "lab_executor_v2_support_pre_start_inspection_invalid",
      }, `${role}: ${field}`);
    }
  }
});

test("support-created gate checks every reserved endpoint field", () => {
  const mutations = [
    (endpoint) => { endpoint.Links = {}; },
    (endpoint) => { endpoint.Aliases = []; },
    (endpoint) => { endpoint.DriverOpts = {}; },
    (endpoint) => { endpoint.GwPriority = 1; },
    (endpoint) => { endpoint.Gateway = "10.240.0.1"; },
    (endpoint) => { endpoint.MacAddress = "02:42:ac:1e:00:02"; },
    (endpoint) => { endpoint.IPPrefixLen = 24; },
    (endpoint) => { endpoint.IPv6Gateway = "fd00::1"; },
    (endpoint) => { endpoint.GlobalIPv6Address = "fd00::2"; },
    (endpoint) => { endpoint.GlobalIPv6PrefixLen = 64; },
    (endpoint) => { endpoint.DNSNames = []; },
  ];
  for (const role of ["fixture", "proxy"]) {
    for (const mutate of mutations) {
      const snapshots = { fixture: [createdSupportSnapshot("fixture")], proxy: [createdSupportSnapshot("proxy")] };
      mutate(snapshots[role][0].NetworkSettings.Networks[RUN_PLAN.names.fixtureNetwork]);
      assert.throws(() => verifySupportCreated(snapshots), { message: "lab_executor_v2_support_pre_start_inspection_invalid" });
    }
  }
});

test("support-created gate rejects non-empty or misconfigured network snapshots and mismatched plans", () => {
  const cases = [
    (networks) => { networks[0].Containers["1".repeat(64)] = {}; },
    (networks) => { networks[1].IPAM.Config[0].Subnet = NETWORK_ADDRESSES.fixtureNetwork.subnet; },
    (networks) => { networks[0].IPAM.Config[0].Gateway = "10.240.0.9"; },
    (networks) => { networks[0].Internal = false; },
    (networks) => { networks[0].EnableIPv6 = true; },
    (networks) => { networks[0].Options = { "com.docker.network.enable_ipv4": "true", "com.docker.network.enable_ipv6": "false", "unexpected": "value" }; },
    (networks) => { networks[0].Labels["org.desarrolloseguro.lab.run"] = "other"; },
    (networks) => { networks.push({ ...networks[0] }); },
  ];
  for (const mutate of cases) {
    const rawNetworks = rawCreatedSupportNetworkInspection();
    mutate(rawNetworks);
    assert.throws(() => verifySupportCreated(undefined, { rawNetworks }), {
      message: "lab_executor_v2_support_pre_start_inspection_invalid",
    });
  }
  assert.throws(() => verifySupportCreated(undefined, { imageIds: { fixture: IMAGE_IDS.fixture, proxy: IMAGE_IDS.proxy } }), {
    message: "lab_executor_v2_support_pre_start_inspection_invalid",
  });
  assert.throws(() => verifySupportCreated(undefined, { imageIds: { fixture: IMAGE_IDS.fixture, proxy: IMAGE_IDS.fixture, extra: "x" } }), {
    message: "lab_executor_v2_support_pre_start_inspection_invalid",
  });
  assert.throws(() => verifySupportCreated(undefined, { unexpected: true }), {
    message: "lab_executor_v2_support_pre_start_inspection_invalid",
  });
});

test("support-created gate ignores unrelated Docker metadata without retaining it", () => {
  const snapshots = { fixture: [createdSupportSnapshot("fixture")], proxy: [createdSupportSnapshot("proxy")] };
  for (const raw of [snapshots.fixture[0], snapshots.proxy[0]]) {
    raw.Created = "2026-12-13T02:00:00.000000000Z";
    raw.Path = "node";
    raw.Args = ["private argument" ];
    raw.GraphDriver = { Data: { private: "value" } };
  }
  const receipt = verifySupportCreated(snapshots);
  const serialized = JSON.stringify(receipt);
  assert.equal(serialized.includes("private argument"), false);
  assert.equal(serialized.includes("private"), false);
});
