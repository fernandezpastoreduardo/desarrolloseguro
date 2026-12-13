import { isIPv4 } from "node:net";
import { isAbsolute, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  createLabExecutorV2NetworkPlan,
  verifyLabExecutorV2PreStartNetworkInspection,
  verifyLabExecutorV2SupportCreatedNetworkInspection,
} from "./lab-executor-v2-network-plan.mjs";
import { validateLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const EXECUTOR_ROLE = "public-audit-executor-v2";
const EXECUTOR_ENTRYPOINT = ["node", "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs"];
const EXECUTOR_COMMAND = ["apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js"];
const SUPPORT_ENTRYPOINT = ["node"];
const FIXTURE_COMMAND = ["scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs"];
const PROXY_COMMAND = ["scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs"];
const INHERITED_IMAGE_LABELS = Object.freeze({
  "org.opencontainers.image.source": "https://github.com/microsoft/playwright",
  "org.opencontainers.image.version": "1.65.0",
});

/** Validates raw Docker inspect snapshots and returns only safe identity/topology flags. */
export function verifyLabExecutorV2ContainerInspections({
  plan,
  imageIds,
  fixtureIdentity,
  certificateDirectory,
  networkInspection,
  networkAddresses,
  rawInspections,
} = {}) {
  try {
    validateInputs({ plan, imageIds, fixtureIdentity, certificateDirectory, networkInspection, networkAddresses, rawInspections });
    const runId = plan.runId;
    const inspectedNetworks = validateNetworkInspection(plan, networkInspection, networkAddresses);
    const definitions = [
      { key: "fixture", role: "fixture" },
      { key: "proxy", role: "proxy" },
      { key: "executor", role: EXECUTOR_ROLE },
    ];
    const containers = {};
    for (const definition of definitions) {
      const expected = plan.containers.find(({ role }) => role === definition.role);
      if (!expected) fail();
      const raw = onlyInspectObject(rawInspections[definition.key]);
      containers[definition.key] = inspectContainer({
        raw,
        plan,
        definition,
        expected,
        runId,
        imageId: imageIds[definition.key],
        fixtureIdentity,
        certificateDirectory: resolve(certificateDirectory),
        inspectedNetworks,
        networkAddresses,
      });
    }
    validateObservedTopology(containers);
    return Object.freeze({
      valid: true,
      runId,
      containers: definitions.map(({ key }) => containers[key].projection),
    });
  } catch {
    fail();
  }
}

/** Validates the created executor before Docker starts its blocked protocol wrapper. */
export function verifyLabExecutorV2ExecutorPreStartInspection({
  plan,
  imageId,
  certificateDirectory,
  networkAddresses,
  rawInspection,
} = {}) {
  try {
    if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId) ||
        !isDeepStrictEqual(plan, createLabExecutorV2NetworkPlan({ runId: plan.runId })) ||
        typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId) ||
        typeof certificateDirectory !== "string" || !isAbsolute(certificateDirectory) || resolve(certificateDirectory) !== certificateDirectory ||
        /[\0\r\n]/u.test(certificateDirectory)) fail();
    validateLabExecutorV2NetworkAddressPlan({ runId: plan.runId, networkAddresses });
    const raw = onlyInspectObject(rawInspection);
    const expected = plan.containers.find(({ role }) => role === EXECUTOR_ROLE);
    if (!expected || !isRecord(raw) || !DOCKER_ID_PATTERN.test(raw.Id) || raw.Name !== `/${expected.name}` || raw.Image !== imageId ||
        !stateMatches(raw.State, "created") || !isRecord(raw.Config) || !isRecord(raw.HostConfig) || !isRecord(raw.NetworkSettings) ||
        !exactLabels(raw.Config.Labels, plan.runId, EXECUTOR_ROLE) || raw.Config.User !== "1001:1001" ||
        !portsAreUnpublished(raw.HostConfig.PortBindings, raw.NetworkSettings.Ports)) fail();
    validateContainerCommand("executor", raw.Config);
    validateHardening(raw.HostConfig, "executor", expected.networks[0].name);
    validateUnattachedExecutorNetwork(
      raw.NetworkSettings.Networks,
      expected.networks,
      expected.name,
      networkAddresses.browserNetwork.executorIp,
    );
    validateMounts(raw, expectedBindMounts("executor", resolve(certificateDirectory)));
    validateEnvironment(raw.Config.Env, "executor", plan.runId);
    return Object.freeze({
      valid: true,
      phase: "executor-created",
      runId: plan.runId,
      container: Object.freeze({
        role: EXECUTOR_ROLE,
        name: expected.name,
        id: raw.Id,
        state: "created",
        imageId,
        networkNames: expected.networks.map(({ name }) => name),
        endpointAttached: false,
        publishedPorts: false,
        hardeningVerified: true,
        mountsVerified: true,
        environmentVerified: true,
        commandVerified: true,
      }),
    });
  } catch {
    fail();
  }
}

/** Validates fixture/proxy configuration and IP reservations before either is started. */
export function verifyLabExecutorV2SupportPreStartInspection(input = {}) {
  try {
    validateSupportPreStartEnvelope(input);
    const { plan, imageIds, fixtureIdentity, certificateDirectory, networkAddresses, rawNetworks, rawInspections } = input;
    validateSupportPreStartInputs({ plan, imageIds, fixtureIdentity, certificateDirectory, networkAddresses, rawNetworks, rawInspections });
    const networks = verifyLabExecutorV2SupportCreatedNetworkInspection(plan, rawNetworks, networkAddresses);
    const containers = [];
    for (const key of ["fixture", "proxy"]) {
      const expected = plan.containers.find(({ role }) => role === key);
      const raw = onlyInspectObject(rawInspections[key]);
      const imageId = imageIds[key];
      if (!expected || !isRecord(raw) || !DOCKER_ID_PATTERN.test(raw.Id) || raw.Name !== `/${expected.name}` || raw.Image !== imageId ||
          !stateMatches(raw.State, "created") || !isRecord(raw.Config) || !isRecord(raw.HostConfig) || !isRecord(raw.NetworkSettings) ||
          !exactLabels(raw.Config.Labels, plan.runId, key) || raw.Config.User !== expectedUser(key, fixtureIdentity) ||
          !portsAreUnpublished(raw.HostConfig.PortBindings, raw.NetworkSettings.Ports)) fail();
      validateContainerCommand(key, raw.Config);
      validateHardening(raw.HostConfig, key, expected.networks[0].name);
      validateUnattachedExecutorNetwork(
        raw.NetworkSettings.Networks,
        [expected.networks[0]],
        expected.name,
        key === "fixture" ? networkAddresses.fixtureNetwork.fixtureIp : networkAddresses.fixtureNetwork.proxyIp,
        key === "fixture" ? ["public-audit-v2-fixture"] : null,
      );
      validateMounts(raw, expectedBindMounts(key, resolve(certificateDirectory)));
      const proxyHost = key === "proxy" ? networkAddresses.browserNetwork.proxyIp : undefined;
      validateEnvironment(raw.Config.Env, key, plan.runId, proxyHost);
      containers.push({
        role: key,
        name: expected.name,
        id: raw.Id,
        imageId,
        state: "created",
        primaryNetwork: expected.networks[0].name,
        reservedIp: key === "fixture" ? networkAddresses.fixtureNetwork.fixtureIp : networkAddresses.fixtureNetwork.proxyIp,
        endpointAttached: false,
        publishedPorts: false,
        commandVerified: true,
        hardeningVerified: true,
        mountsVerified: true,
        environmentVerified: true,
      });
    }
    return deepFreeze({
      valid: true,
      phase: "support-created",
      runId: plan.runId,
      networkAddresses: {
        runId: networkAddresses.runId,
        fixtureNetwork: { ...networkAddresses.fixtureNetwork },
        browserNetwork: { ...networkAddresses.browserNetwork },
      },
      networks: networks.networks.map(({ id, name, subnet, gateway, internal, enableIPv6, peers }) => ({
        id, name, subnet, gateway, internal, enableIPv6, peers,
      })),
      containers,
    });
  } catch {
    throw new Error("lab_executor_v2_support_pre_start_inspection_invalid");
  }
}

/** Validates one created fixture/proxy container for ambiguous-create recovery. */
export function verifyLabExecutorV2SupportContainerResourceInspection(input = {}) {
  try {
    if (!isRecord(input) || !sameStrings(Object.keys(input).sort(), [
      "certificateDirectory", "fixtureIdentity", "imageId", "networkAddresses", "plan", "rawInspection", "role",
    ].sort())) fail();
    const { plan, imageId, fixtureIdentity, certificateDirectory, networkAddresses, rawInspection, role } = input;
    if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId) ||
        !isDeepStrictEqual(plan, createLabExecutorV2NetworkPlan({ runId: plan.runId })) ||
        !["fixture", "proxy"].includes(role) || typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId) ||
        !isRecord(fixtureIdentity) || !sameStrings(Object.keys(fixtureIdentity).sort(), ["gid", "uid"]) ||
        !Number.isSafeInteger(fixtureIdentity.uid) || fixtureIdentity.uid < 1 || fixtureIdentity.uid > 65534 ||
        !Number.isSafeInteger(fixtureIdentity.gid) || fixtureIdentity.gid < 1 || fixtureIdentity.gid > 65534 ||
        typeof certificateDirectory !== "string" || !isAbsolute(certificateDirectory) || resolve(certificateDirectory) !== certificateDirectory ||
        /[\0\r\n]/u.test(certificateDirectory)) fail();
    validateLabExecutorV2NetworkAddressPlan({ runId: plan.runId, networkAddresses });
    const expected = plan.containers.find(({ role: expectedRole }) => expectedRole === role);
    const raw = onlyInspectObject(rawInspection);
    if (!expected || !isRecord(raw) || !DOCKER_ID_PATTERN.test(raw.Id) || raw.Name !== `/${expected.name}` || raw.Image !== imageId ||
        !stateMatches(raw.State, "created") || !isRecord(raw.Config) || !isRecord(raw.HostConfig) || !isRecord(raw.NetworkSettings) ||
        !exactLabels(raw.Config.Labels, plan.runId, role) || raw.Config.User !== expectedUser(role, fixtureIdentity) ||
        !portsAreUnpublished(raw.HostConfig.PortBindings, raw.NetworkSettings.Ports)) fail();
    validateContainerCommand(role, raw.Config);
    validateHardening(raw.HostConfig, role, expected.networks[0].name);
    const reservedIp = role === "fixture" ? networkAddresses.fixtureNetwork.fixtureIp : networkAddresses.fixtureNetwork.proxyIp;
    validateUnattachedExecutorNetwork(
      raw.NetworkSettings.Networks,
      [expected.networks[0]],
      expected.name,
      reservedIp,
      role === "fixture" ? ["public-audit-v2-fixture"] : null,
    );
    validateMounts(raw, expectedBindMounts(role, resolve(certificateDirectory)));
    validateEnvironment(raw.Config.Env, role, plan.runId, role === "proxy" ? networkAddresses.browserNetwork.proxyIp : undefined);
    return deepFreeze({
      valid: true,
      runId: plan.runId,
      resourceType: "container",
      role,
      name: expected.name,
      id: raw.Id,
      imageId,
      state: "created",
      primaryNetwork: expected.networks[0].name,
      reservedIp,
      endpointAttached: false,
      publishedPorts: false,
      commandVerified: true,
      hardeningVerified: true,
      mountsVerified: true,
      environmentVerified: true,
    });
  } catch {
    throw new Error("lab_executor_v2_support_container_resource_inspection_invalid");
  }
}

/** Validates the running fixture and created proxy after the proxy network attach. */
export function verifyLabExecutorV2FixtureRuntimeInspection(input = {}) {
  return verifyFixtureProxyRuntimeInspection({
    input,
    proxyState: "created",
    phase: "fixture-running-proxy-connected",
    errorCode: "lab_executor_v2_fixture_runtime_inspection_invalid",
  });
}

/** Validates the fixture and proxy after proxy readiness, using fresh Docker snapshots. */
export function verifyLabExecutorV2FixtureProxyReadyInspection(input = {}) {
  return verifyFixtureProxyRuntimeInspection({
    input,
    proxyState: "running",
    phase: "fixture-proxy-ready",
    errorCode: "lab_executor_v2_fixture_proxy_ready_inspection_invalid",
  });
}

function verifyFixtureProxyRuntimeInspection({ input, proxyState, phase, errorCode }) {
  try {
    validateFixtureRuntimeEnvelope(input);
    const { plan, imageIds, fixtureIdentity, certificateDirectory, networkAddresses, rawNetworks, rawInspections } = input;
    validateFixtureRuntimeInputs({ plan, imageIds, fixtureIdentity, certificateDirectory, networkAddresses, rawNetworks, rawInspections });
    const networkInspection = verifyLabExecutorV2PreStartNetworkInspection(plan, rawNetworks, networkAddresses);
    const inspectedNetworks = validateNetworkInspection(plan, networkInspection, networkAddresses, true);
    const containers = {};
    for (const role of ["fixture", "proxy"]) {
      const expected = plan.containers.find(({ role: expectedRole }) => expectedRole === role);
      if (!expected) fail();
      containers[role] = inspectContainer({
        raw: onlyInspectObject(rawInspections[role]),
        plan,
        definition: { key: role, role },
        expected,
        runId: plan.runId,
        imageId: imageIds[role],
        fixtureIdentity,
        certificateDirectory: resolve(certificateDirectory),
        inspectedNetworks,
        networkAddresses,
        expectedState: role === "fixture" ? "running" : proxyState,
      });
    }
    validateObservedTopology(containers);
    return deepFreeze({
      valid: true,
      phase,
      runId: plan.runId,
      networkAddresses: {
        runId: networkAddresses.runId,
        fixtureNetwork: { ...networkAddresses.fixtureNetwork },
        browserNetwork: { ...networkAddresses.browserNetwork },
      },
      networks: networkInspection.networks.map(({ id, name, subnet, gateway, peers }) => ({
        id, name, subnet, gateway,
        peers: peers.map(({ name: peerName, containerId, endpointId, ipv4Address, macAddress }) => ({
          name: peerName, containerId, endpointId, ipv4Address, macAddress,
        })),
      })),
      containers: [containers.fixture.projection, containers.proxy.projection],
    });
  } catch {
    throw new Error(errorCode);
  }
}

/** Validates the complete Docker state required before attaching the executor wrapper. */
export function verifyLabExecutorV2PreStartInspections({
  plan,
  imageIds,
  fixtureIdentity,
  certificateDirectory,
  networkInspection,
  networkAddresses,
  rawInspections,
} = {}) {
  try {
    validateInputs({ plan, imageIds, fixtureIdentity, certificateDirectory, networkInspection, networkAddresses, rawInspections });
    const inspectedNetworks = validateNetworkInspection(plan, networkInspection, networkAddresses, true);
    const containers = {};
    for (const key of ["fixture", "proxy"]) {
      const expected = plan.containers.find(({ role }) => role === key);
      if (!expected) fail();
      containers[key] = inspectContainer({
        raw: onlyInspectObject(rawInspections[key]),
        plan,
        definition: { key, role: key },
        expected,
        runId: plan.runId,
        imageId: imageIds[key],
        fixtureIdentity,
        certificateDirectory: resolve(certificateDirectory),
        inspectedNetworks,
        networkAddresses,
      });
    }
    validateObservedTopology(containers);
    const executor = verifyLabExecutorV2ExecutorPreStartInspection({
      plan,
      imageId: imageIds.executor,
      certificateDirectory,
      networkAddresses,
      rawInspection: rawInspections.executor,
    });
    return Object.freeze({
      valid: true,
      phase: "pre-start-composite",
      runId: plan.runId,
      containers: [containers.fixture.projection, containers.proxy.projection],
      executor: executor.container,
      networkAddresses: Object.freeze({
        runId: networkAddresses.runId,
        fixtureNetwork: Object.freeze({ ...networkAddresses.fixtureNetwork }),
        browserNetwork: Object.freeze({ ...networkAddresses.browserNetwork }),
      }),
      networkInspection: {
        valid: true,
        networks: networkInspection.networks.map((network) => ({
          ...network,
          peers: network.peers.map((peer) => ({ ...peer })),
        })),
      },
    });
  } catch {
    fail();
  }
}

function validateInputs({ plan, imageIds, fixtureIdentity, certificateDirectory, networkInspection, networkAddresses, rawInspections }) {
  if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId) ||
      !isDeepStrictEqual(plan, createLabExecutorV2NetworkPlan({ runId: plan.runId })) ||
      !isRecord(imageIds) || !sameStrings(Object.keys(imageIds).sort(), ["executor", "fixture", "proxy"]) ||
      Object.values(imageIds).some((imageId) => typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId)) ||
      !isRecord(fixtureIdentity) || !Number.isSafeInteger(fixtureIdentity.uid) || fixtureIdentity.uid < 1 || fixtureIdentity.uid > 65534 ||
      !Number.isSafeInteger(fixtureIdentity.gid) || fixtureIdentity.gid < 1 || fixtureIdentity.gid > 65534 ||
      typeof certificateDirectory !== "string" || !isAbsolute(certificateDirectory) || resolve(certificateDirectory) !== certificateDirectory ||
      /[\0\r\n]/u.test(certificateDirectory) || !isRecord(networkInspection) || !isRecord(rawInspections) ||
      !sameStrings(Object.keys(rawInspections).sort(), ["executor", "fixture", "proxy"])) fail();
  try { validateLabExecutorV2NetworkAddressPlan({ runId: plan.runId, networkAddresses }); } catch { fail(); }
}

function validateSupportPreStartInputs({ plan, imageIds, fixtureIdentity, certificateDirectory, networkAddresses, rawNetworks, rawInspections }) {
  if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId) ||
      !isDeepStrictEqual(plan, createLabExecutorV2NetworkPlan({ runId: plan.runId })) ||
      !isRecord(imageIds) || !sameStrings(Object.keys(imageIds).sort(), ["fixture", "proxy"]) ||
      Object.values(imageIds).some((imageId) => typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId)) ||
      imageIds.fixture !== imageIds.proxy ||
      !isRecord(fixtureIdentity) || !sameStrings(Object.keys(fixtureIdentity).sort(), ["gid", "uid"]) ||
      !Number.isSafeInteger(fixtureIdentity.uid) || fixtureIdentity.uid < 1 || fixtureIdentity.uid > 65534 ||
      !Number.isSafeInteger(fixtureIdentity.gid) || fixtureIdentity.gid < 1 || fixtureIdentity.gid > 65534 ||
      typeof certificateDirectory !== "string" || !isAbsolute(certificateDirectory) || resolve(certificateDirectory) !== certificateDirectory ||
      /[\0\r\n]/u.test(certificateDirectory) || !Array.isArray(rawNetworks) || !isRecord(rawInspections) ||
      !sameStrings(Object.keys(rawInspections).sort(), ["fixture", "proxy"])) fail();
  try { validateLabExecutorV2NetworkAddressPlan({ runId: plan.runId, networkAddresses }); } catch { fail(); }
}

function validateFixtureRuntimeEnvelope(input) {
  if (!isRecord(input) || !sameStrings(Object.keys(input).sort(), [
    "certificateDirectory", "fixtureIdentity", "imageIds", "networkAddresses", "plan", "rawInspections", "rawNetworks",
  ])) fail();
}

function validateFixtureRuntimeInputs({ plan, imageIds, fixtureIdentity, certificateDirectory, networkAddresses, rawNetworks, rawInspections }) {
  if (!isRecord(plan) || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId) ||
      !isDeepStrictEqual(plan, createLabExecutorV2NetworkPlan({ runId: plan.runId })) ||
      !isRecord(imageIds) || !sameStrings(Object.keys(imageIds).sort(), ["fixture", "proxy"]) ||
      Object.values(imageIds).some((imageId) => typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId)) ||
      imageIds.fixture !== imageIds.proxy ||
      !isRecord(fixtureIdentity) || !sameStrings(Object.keys(fixtureIdentity).sort(), ["gid", "uid"]) ||
      !Number.isSafeInteger(fixtureIdentity.uid) || fixtureIdentity.uid < 1 || fixtureIdentity.uid > 65534 ||
      !Number.isSafeInteger(fixtureIdentity.gid) || fixtureIdentity.gid < 1 || fixtureIdentity.gid > 65534 ||
      typeof certificateDirectory !== "string" || !isAbsolute(certificateDirectory) || resolve(certificateDirectory) !== certificateDirectory ||
      /[\0\r\n]/u.test(certificateDirectory) || !Array.isArray(rawNetworks) || !isRecord(rawInspections) ||
      !sameStrings(Object.keys(rawInspections).sort(), ["fixture", "proxy"])) fail();
  try { validateLabExecutorV2NetworkAddressPlan({ runId: plan.runId, networkAddresses }); } catch { fail(); }
}

function validateSupportPreStartEnvelope(input) {
  if (!isRecord(input) || !sameStrings(Object.keys(input).sort(), [
    "certificateDirectory", "fixtureIdentity", "imageIds", "networkAddresses", "plan", "rawInspections", "rawNetworks",
  ])) fail();
}

function validateNetworkInspection(plan, inspection, networkAddresses, executorNotConnected = false) {
  if (inspection.valid !== true || !Array.isArray(inspection.networks) || inspection.networks.length !== plan.networks.length) fail();
  const expectedNetworks = new Map(plan.networks.map((network) => [network.name, network]));
  const observedNetworks = new Map();
  for (const network of inspection.networks) {
    const plannedNetwork = expectedNetworks.get(network?.name);
    const expected = executorNotConnected && plannedNetwork
      ? { ...plannedNetwork, members: plannedNetwork.members.filter(({ role }) => role !== EXECUTOR_ROLE) }
      : plannedNetwork;
    if (!expected || observedNetworks.has(network.name) || !isRecord(network) ||
        !sameStrings(Object.keys(network).sort(), ["driver", "enableIPv6", "gateway", "id", "internal", "name", "peers", "status", "subnet"]) ||
        !DOCKER_ID_PATTERN.test(network.id) || network.driver !== "bridge" || network.internal !== true || network.enableIPv6 !== false ||
        typeof network.subnet !== "string" || !isPrivateIPv4(network.subnet.split("/")[0]) ||
        typeof network.gateway !== "string" || !isPrivateIPv4(network.gateway) || !isStatusProjection(network.status) ||
        !Array.isArray(network.peers) || network.peers.length !== expected.members.length) fail();
    const plannedAddresses = network.name === plan.names.fixtureNetwork ? networkAddresses.fixtureNetwork : networkAddresses.browserNetwork;
    if (network.subnet !== plannedAddresses.subnet || network.gateway !== plannedAddresses.gateway) fail();
    const expectedPeerNames = expected.members.map(({ name }) => name).sort();
    const names = [];
    const peerIds = new Set();
    const endpointIds = new Set();
    for (const peer of network.peers) {
      if (!isRecord(peer) || !sameStrings(Object.keys(peer).sort(), ["containerId", "endpointId", "ipv4Address", "macAddress", "name"]) ||
          !expectedPeerNames.includes(peer.name) || !DOCKER_ID_PATTERN.test(peer.containerId) || !DOCKER_ID_PATTERN.test(peer.endpointId) ||
      !isLocallyAdministeredUnicastMac(peer.macAddress) || !isPrivateIPv4(peer.ipv4Address) ||
          peerIds.has(peer.containerId) || endpointIds.has(peer.endpointId)) fail();
      const member = expected.members.find(({ name }) => name === peer.name);
      if (!member || peer.ipv4Address !== plannedIpForMember(member.role, plannedAddresses)) fail();
      names.push(peer.name);
      peerIds.add(peer.containerId);
      endpointIds.add(peer.endpointId);
    }
    if (!sameStrings(names.sort(), expectedPeerNames)) fail();
    observedNetworks.set(network.name, network);
  }
  if (!sameStrings([...observedNetworks.keys()].sort(), [...expectedNetworks.keys()].sort())) fail();
  return observedNetworks;
}

function plannedIpForMember(role, plannedAddresses) {
  if (role === "fixture") return plannedAddresses.fixtureIp;
  if (role === "proxy") return plannedAddresses.proxyIp;
  if (role === EXECUTOR_ROLE) return plannedAddresses.executorIp;
  fail();
}

function expectedContainerIp(role, networkName, plan, networkAddresses) {
  const plannedAddresses = networkName === plan.names.fixtureNetwork
    ? networkAddresses.fixtureNetwork
    : networkName === plan.names.browserNetwork
      ? networkAddresses.browserNetwork
      : null;
  if (!plannedAddresses) fail();
  return plannedIpForMember(role, plannedAddresses);
}

function isStatusProjection(status) {
  if (status === null) return true;
  return isRecord(status) && sameStrings(Object.keys(status).sort(), ["dynamicIpsAvailable", "ipsInUse"]) &&
    Number.isSafeInteger(status.dynamicIpsAvailable) && status.dynamicIpsAvailable >= 0 &&
    Number.isSafeInteger(status.ipsInUse) && status.ipsInUse >= 0;
}

function inspectContainer({ raw, plan, definition, expected, runId, imageId, fixtureIdentity, certificateDirectory, inspectedNetworks, networkAddresses, expectedState = "running" }) {
  const { key, role } = definition;
  const name = expected.name;
  const state = expectedState;
  if (!isRecord(raw) || !DOCKER_ID_PATTERN.test(raw.Id) || raw.Name !== `/${name}` || raw.Image !== imageId ||
      !stateMatches(raw.State, state) || !isRecord(raw.Config) || !isRecord(raw.HostConfig) || !isRecord(raw.NetworkSettings) ||
      !exactLabels(raw.Config.Labels, runId, role) || raw.Config.User !== expectedUser(key, fixtureIdentity) ||
      !portsAreUnpublished(raw.HostConfig.PortBindings, raw.NetworkSettings.Ports)) fail();
  validateContainerCommand(key, raw.Config);

  validateHardening(raw.HostConfig, key, expected.networks[0].name);
  const networks = validateNetworks(raw.NetworkSettings.Networks, expected.networks, inspectedNetworks, name, raw.Id);
  for (const network of networks) {
    if (network.ipAddress !== expectedContainerIp(role, network.name, plan, networkAddresses)) fail();
  }
  const expectedMounts = expectedBindMounts(key, certificateDirectory);
  validateMounts(raw, expectedMounts);
  const proxyHost = key === "proxy" ? networks.find(({ name: networkName }) => networkName === createLabExecutorV2NetworkPlan({ runId }).names.browserNetwork)?.ipAddress : undefined;
  validateEnvironment(raw.Config.Env, key, runId, proxyHost);

  return {
    imageId,
    networks,
    containerId: raw.Id,
    networkIds: Object.fromEntries(Object.entries(raw.NetworkSettings.Networks).map(([name, endpoint]) => [name, endpoint.NetworkID])),
    endpointIds: Object.values(raw.NetworkSettings.Networks).map((endpoint) => endpoint.EndpointID),
    projection: {
      role,
      name,
      id: raw.Id,
      state,
      imageId,
      networks,
      publishedPorts: false,
      hardeningVerified: true,
      mountsVerified: true,
      environmentVerified: true,
      commandVerified: true,
    },
  };
}

function validateContainerCommand(key, configuration) {
  const expectedEntrypoint = key === "executor" ? EXECUTOR_ENTRYPOINT : SUPPORT_ENTRYPOINT;
  const expectedCommand = key === "executor" ? EXECUTOR_COMMAND : key === "fixture" ? FIXTURE_COMMAND : key === "proxy" ? PROXY_COMMAND : null;
  if (!expectedCommand || !isDeepStrictEqual(configuration.Entrypoint, expectedEntrypoint) ||
      !isDeepStrictEqual(configuration.Cmd, expectedCommand)) fail();
}

function validateUnattachedExecutorNetwork(rawNetworks, expectedNetworks, name, reservedExecutorIp, expectedAliases = null) {
  const expectedAliasValue = expectedAliases?.length ? expectedAliases : null;
  if (!isRecord(rawNetworks) || !sameStrings(Object.keys(rawNetworks).sort(), expectedNetworks.map(({ name: networkName }) => networkName).sort())) fail();
  for (const { name: networkName } of expectedNetworks) {
    const endpoint = rawNetworks[networkName];
    if (!isRecord(endpoint) || !isDeepStrictEqual(Object.keys(endpoint).sort(), [
      "Aliases", "DNSNames", "DriverOpts", "EndpointID", "Gateway", "GlobalIPv6Address", "GlobalIPv6PrefixLen",
      "IPAMConfig", "IPAddress", "IPPrefixLen", "IPv6Gateway", "Links", "MacAddress", "NetworkID", "GwPriority",
    ].sort()) || !isDeepStrictEqual(endpoint.IPAMConfig, { IPv4Address: reservedExecutorIp }) ||
        endpoint.Links !== null || !isDeepStrictEqual(endpoint.Aliases, expectedAliasValue) || endpoint.DriverOpts !== null ||
        endpoint.GwPriority !== 0 || endpoint.NetworkID !== "" || endpoint.EndpointID !== "" || endpoint.Gateway !== "" ||
        endpoint.IPAddress !== "" || endpoint.MacAddress !== "" || endpoint.IPPrefixLen !== 0 || endpoint.IPv6Gateway !== "" ||
        endpoint.GlobalIPv6Address !== "" || endpoint.GlobalIPv6PrefixLen !== 0 || endpoint.DNSNames !== null) fail();
  }
  return name;
}

function expectedUser(key, fixtureIdentity) {
  if (key === "fixture") return `${fixtureIdentity.uid}:${fixtureIdentity.gid}`;
  return key === "proxy" ? "10001:10001" : "1001:1001";
}

function exactLabels(labels, runId, role) {
  return isDeepStrictEqual(labels, {
    ...INHERITED_IMAGE_LABELS,
    [RUN_LABEL]: runId,
    [ROLE_LABEL]: role,
  });
}

function portsAreUnpublished(bindings, ports) {
  if (!(bindings === null || isRecord(bindings) && Object.keys(bindings).length === 0)) return false;
  if (ports === null || ports === undefined) return true;
  return isRecord(ports) && Object.values(ports).every((binding) => binding === null || Array.isArray(binding) && binding.length === 0);
}

function stateMatches(state, status) {
  return isRecord(state) && state.Status === status && state.Running === (status === "running") &&
    state.Paused === false && state.Restarting === false && state.OOMKilled === false &&
    state.Dead === false && state.Error === "";
}

function validateHardening(hostConfig, key, primaryNetwork) {
  const executor = key === "executor";
  const expectedMemory = executor ? 1_073_741_824 : 134_217_728;
  const expectedCpu = executor ? 1_000_000_000 : 500_000_000;
  const expectedPids = executor ? 128 : 64;
  const expectedShm = executor ? 134_217_728 : 67_108_864;
  if (hostConfig.NetworkMode !== primaryNetwork || hostConfig.PidMode !== "" || hostConfig.IpcMode !== "private" ||
      hostConfig.UTSMode !== "" || hostConfig.UsernsMode !== "" ||
      hostConfig.ReadonlyRootfs !== true || hostConfig.Privileged !== false ||
      !isDeepStrictEqual(hostConfig.CapDrop, ["ALL"]) || !(hostConfig.CapAdd === null || Array.isArray(hostConfig.CapAdd) && hostConfig.CapAdd.length === 0) ||
      !isEmptyArrayOrNull(hostConfig.Devices) || !isEmptyArrayOrNull(hostConfig.DeviceRequests) || !loggingIsDisabled(hostConfig.LogConfig) ||
      !hasNoNewPrivileges(hostConfig.SecurityOpt) || hostConfig.Memory !== expectedMemory || hostConfig.MemorySwap !== expectedMemory ||
      hostConfig.NanoCpus !== expectedCpu || hostConfig.PidsLimit !== expectedPids || hostConfig.ShmSize !== expectedShm ||
      !sameTmpfs(hostConfig.Tmpfs, key)) fail();
}

function isEmptyArrayOrNull(value) {
  return value === null || Array.isArray(value) && value.length === 0;
}

function isEmptyObjectOrNull(value) {
  return value === null || isRecord(value) && Object.keys(value).length === 0;
}

function isLocallyAdministeredUnicastMac(value) {
  if (typeof value !== "string" || !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/u.test(value)) return false;
  const firstOctet = Number.parseInt(value.slice(0, 2), 16);
  return (firstOctet & 1) === 0 && (firstOctet & 2) === 2;
}

function loggingIsDisabled(configuration) {
  return isRecord(configuration) && configuration.Type === "none" &&
    (configuration.Config === null || isRecord(configuration.Config) && Object.keys(configuration.Config).length === 0);
}

function hasNoNewPrivileges(options) {
  if (!Array.isArray(options) || options.length !== 1) return false;
  return options[0] === "no-new-privileges" || options[0] === "no-new-privileges:true";
}

function sameTmpfs(tmpfs, key) {
  if (!isRecord(tmpfs) || !sameStrings(Object.keys(tmpfs), ["/tmp"])) return false;
  const expected = key === "executor"
    ? { size: 67_108_864, mode: 0o700, uid: 1001, gid: 1001 }
    : { size: 16_777_216, mode: 0o1777 };
  const actual = parseTmpfsOptions(tmpfs["/tmp"]);
  return actual !== null && isDeepStrictEqual(actual, expected);
}

function parseTmpfsOptions(value) {
  if (typeof value !== "string") return null;
  const result = {};
  const flags = new Set();
  for (const token of value.split(",")) {
    if (["rw", "noexec", "nosuid", "nodev"].includes(token)) {
      if (flags.has(token)) return null;
      flags.add(token);
      continue;
    }
    const separator = token.indexOf("=");
    if (separator <= 0) return null;
    const key = token.slice(0, separator);
    const raw = token.slice(separator + 1);
    if (Object.hasOwn(result, key)) return null;
    if (key === "size") result.size = parseSize(raw);
    else if (key === "mode") result.mode = parseMode(raw);
    else if (key === "uid" || key === "gid") result[key] = parseDecimal(raw);
    else return null;
  }
  if (!isDeepStrictEqual([...flags].sort(), ["nodev", "noexec", "nosuid", "rw"])) return null;
  return Object.values(result).some((item) => item === null) ? null : result;
}

function parseSize(value) {
  const match = /^(0|[1-9][0-9]*)([kmgt]?)$/iu.exec(value);
  if (!match) return null;
  const factors = { "": 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 };
  const size = Number(match[1]) * factors[match[2].toLowerCase()];
  return Number.isSafeInteger(size) ? size : null;
}

function parseMode(value) {
  if (!/^[0-7]{3,4}$/u.test(value)) return null;
  return Number.parseInt(value, 8);
}

function parseDecimal(value) {
  if (!/^(?:0|[1-9][0-9]*)$/u.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function validateNetworks(rawNetworks, expectedNetworks, inspectedNetworks, name, id) {
  if (!isRecord(rawNetworks) || !sameStrings(Object.keys(rawNetworks).sort(), expectedNetworks.map(({ name: networkName }) => networkName).sort())) fail();
  const normalized = [];
  for (const expected of expectedNetworks) {
    const endpoint = rawNetworks[expected.name];
    const network = inspectedNetworks.get(expected.name);
    const peer = network?.peers.find(({ name: peerName }) => peerName === name);
    if (!isRecord(endpoint) || !isDeepStrictEqual(Object.keys(endpoint).sort(), [
      "Aliases", "DNSNames", "DriverOpts", "EndpointID", "Gateway", "GlobalIPv6Address", "GlobalIPv6PrefixLen",
      "GwPriority", "IPAMConfig", "IPAddress", "IPPrefixLen", "IPv6Gateway", "Links", "MacAddress", "NetworkID",
    ].sort()) || !DOCKER_ID_PATTERN.test(endpoint.NetworkID) || !DOCKER_ID_PATTERN.test(endpoint.EndpointID) ||
        typeof endpoint.IPAddress !== "string" || !isPrivateIPv4(endpoint.IPAddress) ||
        endpoint.NetworkID !== network?.id || endpoint.EndpointID !== peer?.endpointId || endpoint.IPAddress !== peer?.ipv4Address ||
        endpoint.MacAddress !== peer?.macAddress || peer?.containerId !== id ||
        endpoint.IPv6Gateway !== "" || endpoint.GlobalIPv6Address !== "" ||
        !Number.isInteger(endpoint.GlobalIPv6PrefixLen) || endpoint.GlobalIPv6PrefixLen !== 0 ||
        endpoint.GwPriority !== 0 || !isEmptyObjectOrNull(endpoint.IPAMConfig) || endpoint.Links !== null || !isEmptyObjectOrNull(endpoint.DriverOpts)) fail();
    const observedAliases = endpoint.Aliases === null ? [] : endpoint.Aliases;
    if (!Array.isArray(observedAliases) || !observedAliases.every((alias) => typeof alias === "string") ||
        new Set(observedAliases).size !== observedAliases.length || !sameStrings([...observedAliases].sort(), [...expected.aliases].sort()) ||
        !Array.isArray(endpoint.DNSNames) || endpoint.DNSNames.some((dnsName) => typeof dnsName !== "string") ||
        new Set(endpoint.DNSNames).size !== endpoint.DNSNames.length ||
        !sameStrings([...endpoint.DNSNames].sort(), [name, id.slice(0, 12), ...expected.aliases].sort())) fail();
    normalized.push({
      name: expected.name,
      networkId: endpoint.NetworkID,
      endpointId: endpoint.EndpointID,
      ipAddress: endpoint.IPAddress,
      macAddress: endpoint.MacAddress,
      aliases: [...observedAliases].sort(),
    });
  }
  return normalized;
}

function validateObservedTopology(containers) {
  const all = Object.values(containers);
  const containerIds = all.map(({ containerId }) => containerId);
  const endpointIds = all.flatMap(({ endpointIds: observed }) => observed);
  if (new Set(containerIds).size !== containerIds.length || new Set(endpointIds).size !== endpointIds.length) fail();
  const networkIds = new Map();
  const addresses = new Map();
  for (const container of all) {
    for (const [networkName, networkId] of Object.entries(container.networkIds)) {
      const priorId = networkIds.get(networkName);
      if (priorId && priorId !== networkId) fail();
      networkIds.set(networkName, networkId);
    }
    for (const network of container.networks) {
      const key = network.name;
      const seen = addresses.get(key) ?? new Set();
      if (seen.has(network.ipAddress)) fail();
      seen.add(network.ipAddress);
      addresses.set(key, seen);
    }
  }
}

function isPrivateIPv4(value) {
  if (!isIPv4(value)) return false;
  const [first, second] = value.split(".").map(Number);
  return first === 10 || first === 172 && second >= 16 && second <= 31 || first === 192 && second === 168;
}

function expectedBindMounts(key, certificateDirectory) {
  const bind = (file, target) => ({
    source: resolve(certificateDirectory, file),
    target,
  });
  if (key === "fixture") return [
    bind("leaf.pem", "/run/public-audit-lab/leaf.pem"),
    bind("leaf.key", "/run/public-audit-lab/leaf.key"),
  ];
  if (key === "executor") return [bind("fixture-ca.pem", "/run/public-audit-lab/fixture-ca.pem")];
  return [];
}

function validateMounts(raw, expected) {
  const hostMounts = raw.HostConfig.Mounts;
  const actualMounts = raw.Mounts;
  if (!((hostMounts === null || hostMounts === undefined) && expected.length === 0 || Array.isArray(hostMounts)) || !Array.isArray(actualMounts) ||
      !(raw.HostConfig.Binds === null || Array.isArray(raw.HostConfig.Binds) && raw.HostConfig.Binds.length === 0) ||
      !(raw.HostConfig.VolumesFrom === null || Array.isArray(raw.HostConfig.VolumesFrom) && raw.HostConfig.VolumesFrom.length === 0) ||
      !(raw.Config.Volumes === null || isRecord(raw.Config.Volumes) && Object.keys(raw.Config.Volumes).length === 0)) fail();
  const configuredBinds = (hostMounts ?? []).map((mount) => {
    if (!isRecord(mount) || mount.Type !== "bind" || typeof mount.Source !== "string" || typeof mount.Target !== "string" || mount.ReadOnly !== true) fail();
    return { source: resolve(mount.Source), target: mount.Target };
  }).sort(compareMounts);
  if (!isDeepStrictEqual(configuredBinds, [...expected].sort(compareMounts))) fail();

  const actualBinds = [];
  const destinations = new Set();
  for (const mount of actualMounts) {
    if (!isRecord(mount) || typeof mount.Type !== "string" || typeof mount.Destination !== "string" || destinations.has(mount.Destination)) fail();
    destinations.add(mount.Destination);
    if (mount.Type === "bind") {
      if (typeof mount.Source !== "string" || mount.Mode !== "" || mount.RW !== false || mount.Propagation !== "rprivate") fail();
      actualBinds.push({ source: resolve(mount.Source), target: mount.Destination });
    } else fail();
  }
  if (!isDeepStrictEqual(actualBinds.sort(compareMounts), [...expected].sort(compareMounts))) fail();
}

function compareMounts(left, right) {
  return left.target.localeCompare(right.target) || left.source.localeCompare(right.source);
}

function validateEnvironment(rawEnvironment, key, runId, proxyHost) {
  if (!Array.isArray(rawEnvironment)) fail();
  const environment = new Map();
  for (const entry of rawEnvironment) {
    if (typeof entry !== "string" || entry.length > 4096 || entry.includes("\0")) fail();
    const separator = entry.indexOf("=");
    if (separator < 1) fail();
    const name = entry.slice(0, separator);
    const value = entry.slice(separator + 1);
    if (environment.has(name)) fail();
    environment.set(name, value);
  }
  const expected = expectedEnvironment(key, runId, proxyHost);
  if (!isDeepStrictEqual(Object.fromEntries(environment), expected)) fail();
}

function expectedEnvironment(key, runId, proxyHost) {
  const imageBase = {
    PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
    LANG: "C.UTF-8",
    LC_ALL: "C.UTF-8",
    PLAYWRIGHT_BROWSERS_PATH: "/ms-playwright",
  };
  if (key === "fixture") return {
    ...imageBase,
    HOME: "/tmp/public-audit-lab-v2",
    DS_LAB_RUN_ID: runId,
    DS_LAB_HOSTNAME: `scan-${runId}.example.net`,
    DS_LAB_CERTIFICATE_PATH: "/run/public-audit-lab/leaf.pem",
    DS_LAB_PRIVATE_KEY_PATH: "/run/public-audit-lab/leaf.key",
  };
  if (key === "proxy") return {
    ...imageBase,
    HOME: "/tmp/public-audit-lab-v2",
    DS_LAB_RUN_ID: runId,
    DS_LAB_HOSTNAME: `scan-${runId}.example.net`,
    DS_LAB_PROXY_HOST: proxyHost,
  };
  return { ...imageBase, DS_LAB_RUN_ID: runId, DS_LAB_CAPTURE_HOSTNAME: `scan-${runId}.example.net` };
}

function onlyInspectObject(value) {
  if (!Array.isArray(value) || value.length !== 1 || !isRecord(value[0])) fail();
  return value[0];
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sameStrings(actual, expected) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) deepFreeze(nested);
  }
  return value;
}

function fail() {
  throw new Error("lab_executor_v2_container_inspection_invalid");
}
