import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";

export const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
export const CERTIFICATE_DIRECTORY = `/private/tmp/public-audit-v2-${RUN_ID}/certificates`;
export const FIXTURE_IDENTITY = { uid: 501, gid: 20 };
export const IMAGE_IDS = {
  fixture: `sha256:${"a".repeat(64)}`,
  proxy: `sha256:${"b".repeat(64)}`,
  executor: `sha256:${"c".repeat(64)}`,
};
const INHERITED_IMAGE_LABELS = {
  "org.opencontainers.image.source": "https://github.com/microsoft/playwright",
  "org.opencontainers.image.version": "1.65.0",
};
export const CONTAINER_IDS = { fixture: "1".repeat(64), proxy: "2".repeat(64), executor: "3".repeat(64) };
export const NETWORK_ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });
const FIXTURE_IP = NETWORK_ADDRESSES.fixtureNetwork.fixtureIp;
const PROXY_FIXTURE_IP = NETWORK_ADDRESSES.fixtureNetwork.proxyIp;
const EXECUTOR_IP = NETWORK_ADDRESSES.browserNetwork.executorIp;
const PROXY_BROWSER_IP = NETWORK_ADDRESSES.browserNetwork.proxyIp;

export const RUN_PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });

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

export function createdSupportSnapshot(role) {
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

export function rawCreatedSupportNetworkInspection() {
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

/** Returns a synthetic fixture/proxy Docker snapshot at either verified runtime phase. */
export function rawFixtureProxyRuntimeInspection({ proxyState = "created" } = {}) {
  if (proxyState !== "created" && proxyState !== "running") throw new Error("fixture_proxy_runtime_fixture_state_invalid");
  const fixture = commonContainer("fixture");
  const proxy = commonContainer("proxy");
  proxy.Image = IMAGE_IDS.fixture;
  proxy.State = {
    ...proxy.State,
    Status: proxyState,
    Running: proxyState === "running",
    ExitCode: 0,
    Error: "",
  };
  const containers = { fixture: [fixture], proxy: [proxy] };
  const networks = rawCreatedSupportNetworkInspection();
  for (const network of networks) {
    for (const role of ["fixture", "proxy"]) {
      const container = containers[role][0];
      const endpoint = container.NetworkSettings.Networks[network.Name];
      if (!endpoint) continue;
      network.Containers[container.Id] = {
        Name: container.Name.slice(1),
        EndpointID: endpoint.EndpointID,
        MacAddress: endpoint.MacAddress,
        IPv4Address: `${endpoint.IPAddress}/24`,
        IPv6Address: "",
      };
    }
  }
  return { rawNetworks: networks, rawInspections: containers };
}

/** Returns the full fixture/proxy/executor inspect state at its runtime topology. */
export function rawExecutorRuntimeInspection({ executorPid = 4242 } = {}) {
  if (!Number.isSafeInteger(executorPid) || executorPid < 1) throw new Error("executor_runtime_fixture_pid_invalid");
  const snapshot = rawFixtureProxyRuntimeInspection({ proxyState: "running" });
  const executor = commonContainer("executor");
  executor.State.Pid = executorPid;
  snapshot.rawInspections.executor = [executor];
  const endpoint = executor.NetworkSettings.Networks[RUN_PLAN.names.browserNetwork];
  const network = snapshot.rawNetworks.find(({ Name }) => Name === RUN_PLAN.names.browserNetwork);
  network.Containers[executor.Id] = {
    Name: executor.Name.slice(1),
    EndpointID: endpoint.EndpointID,
    MacAddress: endpoint.MacAddress,
    IPv4Address: `${endpoint.IPAddress}/24`,
    IPv6Address: "",
  };
  return snapshot;
}

/** Returns the composite pre-start snapshot with the executor's static IP reserved but unattached. */
export function rawExecutorPreStartInspection() {
  const snapshot = rawExecutorRuntimeInspection();
  const executor = snapshot.rawInspections.executor[0];
  executor.State = { ...executor.State, Status: "created", Running: false, Pid: 0 };
  const endpoint = executor.NetworkSettings.Networks[RUN_PLAN.names.browserNetwork];
  Object.assign(endpoint, {
    IPAMConfig: { IPv4Address: EXECUTOR_IP }, Links: null, Aliases: null, DriverOpts: null, GwPriority: 0,
    NetworkID: "", EndpointID: "", Gateway: "", IPAddress: "", MacAddress: "", IPPrefixLen: 0,
    IPv6Gateway: "", GlobalIPv6Address: "", GlobalIPv6PrefixLen: 0, DNSNames: null,
  });
  delete snapshot.rawNetworks.find(({ Name }) => Name === RUN_PLAN.names.browserNetwork).Containers[executor.Id];
  return snapshot;
}
