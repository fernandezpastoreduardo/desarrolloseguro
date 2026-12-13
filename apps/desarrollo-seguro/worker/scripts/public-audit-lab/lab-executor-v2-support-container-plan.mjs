import { isAbsolute, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { validateLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const ALLOWED_INPUT_KEYS = Object.freeze(["certificateDirectory", "fixtureIdentity", "imageId", "networkAddresses", "networkPlan"]);
const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const HOME = "/tmp/public-audit-lab-v2";
const MEMORY = "128m";
const TMPFS = "/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777";
const FIXTURE_ENTRYPOINT = "scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs";
const PROXY_ENTRYPOINT = "scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs";

/** Projects the canonical fixture/proxy plan to immutable Docker create argv. */
export function createLabExecutorV2SupportCreateArguments(input) {
  const configuration = validateInput(input);
  const { networkPlan, networkAddresses, imageId, certificateDirectory, fixtureIdentity } = configuration;
  const fixture = networkPlan.containers.find(({ role }) => role === "fixture");
  const proxy = networkPlan.containers.find(({ role }) => role === "proxy");
  if (!fixture || !proxy) fail();

  return deepFreeze({
    runId: networkPlan.runId,
    imageId,
    fixture: {
      name: fixture.name,
      args: createFixtureArguments({
        runId: networkPlan.runId,
        name: fixture.name,
        networkName: networkPlan.names.fixtureNetwork,
        ipAddress: networkAddresses.fixtureNetwork.fixtureIp,
        imageId,
        certificateDirectory,
        fixtureIdentity,
      }),
    },
    proxy: {
      name: proxy.name,
      args: createProxyArguments({
        runId: networkPlan.runId,
        name: proxy.name,
        networkName: networkPlan.names.fixtureNetwork,
        ipAddress: networkAddresses.fixtureNetwork.proxyIp,
        browserAddress: networkAddresses.browserNetwork.proxyIp,
        imageId,
      }),
    },
  });
}

function createFixtureArguments({ runId, name, networkName, ipAddress, imageId, certificateDirectory, fixtureIdentity }) {
  const hostname = `scan-${runId}.example.net`;
  return [
    "create", "--interactive", "--pull=never", "--name", name,
    "--label", `${RUN_LABEL}=${runId}`, "--label", `${ROLE_LABEL}=fixture`,
    "--network", networkName, "--ip", ipAddress, "--network-alias", "public-audit-v2-fixture",
    ...commonHardeningArguments(`${fixtureIdentity.uid}:${fixtureIdentity.gid}`),
    "--mount", `type=bind,source=${resolve(certificateDirectory, "leaf.pem")},target=/run/public-audit-lab/leaf.pem,readonly`,
    "--mount", `type=bind,source=${resolve(certificateDirectory, "leaf.key")},target=/run/public-audit-lab/leaf.key,readonly`,
    "--env", `HOME=${HOME}`,
    "--env", `DS_LAB_RUN_ID=${runId}`,
    "--env", `DS_LAB_HOSTNAME=${hostname}`,
    "--env", "DS_LAB_CERTIFICATE_PATH=/run/public-audit-lab/leaf.pem",
    "--env", "DS_LAB_PRIVATE_KEY_PATH=/run/public-audit-lab/leaf.key",
    "--entrypoint", "node", imageId, FIXTURE_ENTRYPOINT,
  ];
}

function createProxyArguments({ runId, name, networkName, ipAddress, browserAddress, imageId }) {
  const hostname = `scan-${runId}.example.net`;
  return [
    "create", "--interactive", "--pull=never", "--name", name,
    "--label", `${RUN_LABEL}=${runId}`, "--label", `${ROLE_LABEL}=proxy`,
    "--network", networkName, "--ip", ipAddress,
    ...commonHardeningArguments("10001:10001"),
    "--env", `HOME=${HOME}`,
    "--env", `DS_LAB_RUN_ID=${runId}`,
    "--env", `DS_LAB_HOSTNAME=${hostname}`,
    "--env", `DS_LAB_PROXY_HOST=${browserAddress}`,
    "--entrypoint", "node", imageId, PROXY_ENTRYPOINT,
  ];
}

function commonHardeningArguments(user) {
  return [
    "--read-only", "--user", user, "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--pids-limit", "64", "--memory", MEMORY, "--memory-swap", MEMORY, "--cpus", "0.5",
    "--shm-size", "64m", "--log-driver", "none", "--tmpfs", TMPFS,
  ];
}

function validateInput(input) {
  if (!isRecord(input) || !hasExactKeys(input, ALLOWED_INPUT_KEYS)) fail();
  const { networkPlan, networkAddresses, imageId, certificateDirectory, fixtureIdentity } = input;
  if (!isRecord(networkPlan) || typeof networkPlan.runId !== "string" || !RUN_ID_PATTERN.test(networkPlan.runId) ||
      !isDeepStrictEqual(networkPlan, createLabExecutorV2NetworkPlan({ runId: networkPlan.runId })) ||
      typeof imageId !== "string" || !IMAGE_ID_PATTERN.test(imageId) ||
      typeof certificateDirectory !== "string" || !isAbsolute(certificateDirectory) || resolve(certificateDirectory) !== certificateDirectory ||
      /[\0\r\n,:\\]/u.test(certificateDirectory) || certificateDirectory === "/" ||
      !isRecord(fixtureIdentity) || !hasExactKeys(fixtureIdentity, ["gid", "uid"]) ||
      !Number.isSafeInteger(fixtureIdentity.uid) || fixtureIdentity.uid < 1 || fixtureIdentity.uid > 65534 ||
      !Number.isSafeInteger(fixtureIdentity.gid) || fixtureIdentity.gid < 1 || fixtureIdentity.gid > 65534) fail();
  try { validateLabExecutorV2NetworkAddressPlan({ runId: networkPlan.runId, networkAddresses }); }
  catch { fail(); }
  return { networkPlan, networkAddresses, imageId, certificateDirectory, fixtureIdentity };
}

function hasExactKeys(record, keys) {
  return isRecord(record) && isDeepStrictEqual(Object.keys(record).sort(), [...keys].sort());
}

function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) deepFreeze(nested);
  }
  return value;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail() {
  throw new Error("lab_executor_v2_support_container_plan_invalid");
}
