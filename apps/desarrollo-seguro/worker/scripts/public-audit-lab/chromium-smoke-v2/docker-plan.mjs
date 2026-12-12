const RESOURCE_LABELS = { run: "org.desarrolloseguro.lab.run", role: "org.desarrolloseguro.lab.role" };
const PROXY_ALIAS = "public-audit-smoke-proxy";

export function createChromiumSmokeResourceNames(runId) {
  const id = runIdValue(runId);
  return {
    fixtureNetwork: `public-audit-smoke-fixture-net-${id}`,
    browserNetwork: `public-audit-smoke-browser-net-${id}`,
    fixture: `public-audit-smoke-fixture-${id}`,
    proxy: `public-audit-smoke-proxy-${id}`,
    proxyAlias: PROXY_ALIAS,
    browser: `public-audit-smoke-browser-${id}`,
    image: `desarrolloseguro-public-audit-smoke-v2:${id}`,
  };
}

function runIdValue(runId) {
  if (typeof runId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(runId)) throw new TypeError("runId must be a UUID v4");
  return runId.toLowerCase();
}

function ipv4(value) {
  if (typeof value !== "string") throw new TypeError("network addresses must be IPv4");
  const octets = value.split(".");
  if (octets.length !== 4 || octets.some((part) => !/^(0|[1-9][0-9]{0,2})$/u.test(part) || Number(part) > 255)) throw new TypeError("network addresses must be IPv4");
  return octets.reduce((result, part) => (result * 256) + Number(part), 0) >>> 0;
}

function validateNetwork(entry) {
  if (!entry || typeof entry.subnet !== "string") throw new TypeError("explicit internal network addressing is required");
  const [address, prefixText, ...extra] = entry.subnet.split("/");
  const prefix = Number(prefixText);
  if (extra.length || !Number.isInteger(prefix) || prefix < 24 || prefix > 29) throw new TypeError("LAB network prefix must be between /24 and /29");
  const ip = ipv4(address);
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  const network = ip & mask;
  const broadcast = network | (~mask >>> 0);
  const inRange = (value) => {
    const number = ipv4(value);
    return number > network && number < broadcast;
  };
  for (const addressValue of Object.values(entry).filter((value) => typeof value === "string" && value !== entry.subnet)) if (!inRange(addressValue)) throw new TypeError("network address is outside its subnet");
  if (!inRange(entry.gateway) || !inRange(entry.proxy) || !inRange(entry.fixtureAddress ?? entry.browserAddress)) throw new TypeError("network gateway or resource address is outside subnet");
  return { subnet: entry.subnet, gateway: entry.gateway };
}

function validateFixtureIdentity(identity) {
  if (!identity || !Number.isSafeInteger(identity.uid) || !Number.isSafeInteger(identity.gid) ||
      identity.uid < 1 || identity.uid > 65534 || identity.gid < 1 || identity.gid > 65534) {
    throw new TypeError("fixture identity must be non-root UID/GID integers from 1 through 65534");
  }
  return { uid: identity.uid, gid: identity.gid };
}

export function createChromiumSmokeDockerPlan({ runId, baseImage, certificateDirectory, networkAddresses, fixtureIdentity }) {
  const id = runIdValue(runId);
  if (typeof baseImage !== "string" || !/^mcr\.microsoft\.com\/playwright:v1\.65\.0-noble@sha256:[0-9a-f]{64}$/u.test(baseImage)) throw new TypeError("base image must be the pinned local Playwright image digest");
  if (typeof certificateDirectory !== "string" || !certificateDirectory.startsWith("/") || certificateDirectory.includes("\0")) throw new TypeError("certificateDirectory must be an absolute run-scoped directory");
  if (!networkAddresses?.fixture || !networkAddresses?.browser) throw new TypeError("explicit fixture and browser network addresses are required");
  const fixtureNetworkConfig = validateNetwork(networkAddresses.fixture);
  const browserNetworkConfig = validateNetwork(networkAddresses.browser);
  const identity = validateFixtureIdentity(fixtureIdentity);
  if (networkAddresses.fixture.subnet === networkAddresses.browser.subnet) throw new TypeError("fixture and browser networks must be separate");
  const names = createChromiumSmokeResourceNames(id);
  const resource = (role, resourceName, fields = {}) => ({ role, resourceName, labels: { [RESOURCE_LABELS.run]: id, [RESOURCE_LABELS.role]: role }, ...fields });
  const resources = [
    resource("fixture-network", names.fixtureNetwork, { type: "network", internal: true }),
    resource("browser-network", names.browserNetwork, { type: "network", internal: true }),
    resource("fixture", names.fixture, { type: "container", networks: [names.fixtureNetwork], networkAliases: { [names.fixtureNetwork]: [names.fixture] }, networkAddresses: { [names.fixtureNetwork]: networkAddresses.fixture.fixtureAddress }, user: `${identity.uid}:${identity.gid}`, memoryLimitBytes: 134217728, cpuLimit: 0.5, pidsLimit: 64, publishedPorts: [], mounts: [{ source: `${certificateDirectory}/leaf.pem`, target: "/run/public-audit-lab/leaf.pem", readOnly: true, uid: identity.uid, gid: identity.gid, mode: 0o444 }, { source: `${certificateDirectory}/leaf.key`, target: "/run/public-audit-lab/leaf.key", readOnly: true, uid: identity.uid, gid: identity.gid, mode: 0o400 }], privileged: false, readOnlyRootFs: true, noNewPrivileges: true, capabilities: [], tmpfs: [{ target: "/tmp", sizeBytes: 16777216, mode: 0o1777 }] }),
    resource("proxy", names.proxy, { type: "container", networks: [names.browserNetwork], networkAliases: { [names.browserNetwork]: [names.proxyAlias] }, networkAddresses: { [names.fixtureNetwork]: networkAddresses.fixture.proxy, [names.browserNetwork]: networkAddresses.browser.proxy }, listenHost: networkAddresses.browser.proxy, user: "10001:10001", memoryLimitBytes: 134217728, cpuLimit: 0.5, pidsLimit: 64, publishedPorts: [], privileged: false, readOnlyRootFs: true, noNewPrivileges: true, capabilities: [], tmpfs: [{ target: "/tmp", sizeBytes: 16777216, mode: 0o1777 }] }),
    resource("browser", names.browser, { type: "container", networks: [names.browserNetwork], networkAddresses: { [names.browserNetwork]: networkAddresses.browser.browserAddress }, user: "10001:10001", memoryLimitBytes: 1073741824, cpuLimit: 1, pidsLimit: 128, publishedPorts: [], privileged: false, readOnlyRootFs: true, noNewPrivileges: true, capabilities: [], nssHome: "/tmp/public-audit-lab-v2", nssDatabase: "/tmp/public-audit-lab-v2/.local/share/pki/nssdb", mounts: [{ source: `${certificateDirectory}/ca.pem`, target: "/run/public-audit-lab/ca.pem", readOnly: true, uid: 10001, gid: 10001, mode: 0o444 }], tmpfs: [{ target: "/tmp", sizeBytes: 67108864, mode: 0o1777 }, { target: "/tmp/public-audit-lab-v2", sizeBytes: 67108864, mode: 0o700, uid: 10001, gid: 10001 }, { target: "/dev/shm", sizeBytes: 67108864, mode: 0o1777 }] }),
    resource("image-v2", names.image, { type: "image" }),
  ];
  const sentinel = { resourceName: `public-audit-smoke-sentinel-${id}`, labels: { "org.desarrolloseguro.lab.sentinel": "preserve-until-verified" } };
  return {
    runId: id,
    baseImage,
    baseImageDisposition: "never_remove_shared_base_image",
    buildArgs: ["build", "--pull=false", "--label", `${RESOURCE_LABELS.run}=${id}`, "--label", `${RESOURCE_LABELS.role}=image-v2`, "--tag", names.image],
    names,
    networks: [{ name: names.fixtureNetwork, internal: true, ...fixtureNetworkConfig }, { name: names.browserNetwork, internal: true, ...browserNetworkConfig }],
    resources,
    proxyFixtureConnection: { networkName: names.fixtureNetwork, containerName: names.proxy, aliases: [] },
    sentinel,
    cleanup: { phases: [resources.map(({ resourceName }) => resourceName), ["verify_sentinel_survived", "remove_sentinel_by_exact_identity", "verify_sentinel_absent"]] },
  };
}
