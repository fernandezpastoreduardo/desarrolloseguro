import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import { createLabExecutorV2SupportCreateArguments } from "./lab-executor-v2-support-container-plan.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const CERTIFICATE_DIRECTORY = `/private/tmp/public-audit-v2-${RUN_ID}/certificates`;
const FIXTURE_IDENTITY = { uid: 501, gid: 20 };

function input(overrides = {}) {
  return {
    networkPlan: createLabExecutorV2NetworkPlan({ runId: RUN_ID }),
    networkAddresses: createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] }),
    imageId: IMAGE_ID,
    certificateDirectory: CERTIFICATE_DIRECTORY,
    fixtureIdentity: FIXTURE_IDENTITY,
    ...overrides,
  };
}

test("creates exact, run-owned fixture and proxy argv from the canonical network allocation", () => {
  const { networkAddresses } = input();
  const plan = createLabExecutorV2SupportCreateArguments(input());
  assert.deepEqual(plan, {
    runId: RUN_ID,
    imageId: IMAGE_ID,
    fixture: {
      name: `public-audit-v2-fixture-${RUN_ID}`,
      args: [
        "create", "--interactive", "--pull=never", "--name", `public-audit-v2-fixture-${RUN_ID}`,
        "--label", `org.desarrolloseguro.lab.run=${RUN_ID}`, "--label", "org.desarrolloseguro.lab.role=fixture",
        "--network", `public-audit-v2-fixture-${RUN_ID}`, "--ip", networkAddresses.fixtureNetwork.fixtureIp,
        "--network-alias", "public-audit-v2-fixture",
        "--read-only", "--user", "501:20", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "--pids-limit", "64", "--memory", "128m", "--memory-swap", "128m", "--cpus", "0.5",
        "--shm-size", "64m", "--log-driver", "none", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777",
        "--mount", `type=bind,source=${CERTIFICATE_DIRECTORY}/leaf.pem,target=/run/public-audit-lab/leaf.pem,readonly`,
        "--mount", `type=bind,source=${CERTIFICATE_DIRECTORY}/leaf.key,target=/run/public-audit-lab/leaf.key,readonly`,
        "--env", "HOME=/tmp/public-audit-lab-v2", "--env", `DS_LAB_RUN_ID=${RUN_ID}`,
        "--env", `DS_LAB_HOSTNAME=scan-${RUN_ID}.example.net`,
        "--env", "DS_LAB_CERTIFICATE_PATH=/run/public-audit-lab/leaf.pem",
        "--env", "DS_LAB_PRIVATE_KEY_PATH=/run/public-audit-lab/leaf.key",
        "--entrypoint", "node", IMAGE_ID, "scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs",
      ],
    },
    proxy: {
      name: `public-audit-v2-proxy-${RUN_ID}`,
      args: [
        "create", "--interactive", "--pull=never", "--name", `public-audit-v2-proxy-${RUN_ID}`,
        "--label", `org.desarrolloseguro.lab.run=${RUN_ID}`, "--label", "org.desarrolloseguro.lab.role=proxy",
        "--network", `public-audit-v2-fixture-${RUN_ID}`, "--ip", networkAddresses.fixtureNetwork.proxyIp,
        "--read-only", "--user", "10001:10001", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "--pids-limit", "64", "--memory", "128m", "--memory-swap", "128m", "--cpus", "0.5",
        "--shm-size", "64m", "--log-driver", "none", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777",
        "--env", "HOME=/tmp/public-audit-lab-v2", "--env", `DS_LAB_RUN_ID=${RUN_ID}`,
        "--env", `DS_LAB_HOSTNAME=scan-${RUN_ID}.example.net`,
        "--env", `DS_LAB_PROXY_HOST=${networkAddresses.browserNetwork.proxyIp}`,
        "--entrypoint", "node", IMAGE_ID, "scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs",
      ],
    },
  });
  assert.equal(Object.isFrozen(plan), true);
  assert.equal(Object.isFrozen(plan.fixture.args), true);
  assert.equal(Object.isFrozen(plan.proxy.args), true);
});

test("rejects malformed or cross-run plans, addresses, identity, image, and mount directory", () => {
  const malformed = [
    { ...input(), imageId: "ubuntu:latest" },
    { ...input(), certificateDirectory: "relative/certs" },
    { ...input(), certificateDirectory: "/tmp/../etc" },
    { ...input(), certificateDirectory: "/tmp/certs,readonly" },
    { ...input(), certificateDirectory: "/tmp/certs:key" },
    { ...input(), certificateDirectory: "/tmp/certs\n--env=OPENAI_API_KEY=leak" },
    { ...input(), fixtureIdentity: { uid: 0, gid: 20 } },
    { ...input(), fixtureIdentity: { uid: 501, gid: 20, extra: true } },
    { ...input(), networkAddresses: { ...input().networkAddresses, runId: "4b30ce5b-1c5a-4ba5-937f-72a7d8f8e131" } },
    { ...input(), unexpected: true },
  ];
  const alteredPlan = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
  alteredPlan.networks[0].internal = false;
  malformed.push({ ...input(), networkPlan: alteredPlan });
  for (const candidate of malformed) {
    assert.throws(() => createLabExecutorV2SupportCreateArguments(candidate), {
      message: "lab_executor_v2_support_container_plan_invalid",
    });
  }
});

test("does not inherit environment, allow published ports or host mounts, and keeps proxy on fixture primary network", () => {
  const plan = createLabExecutorV2SupportCreateArguments(input());
  for (const role of [plan.fixture, plan.proxy]) {
    const imageIndex = role.args.indexOf(IMAGE_ID);
    const options = role.args.slice(0, imageIndex);
    for (const forbidden of ["--publish", "-p", "--env-file", "--privileged", "--network=host", "--volume", "-v"]) {
      assert.equal(options.includes(forbidden), false, `${role.name} had ${forbidden}`);
    }
    assert.equal(role.args.filter((argument) => argument === "--entrypoint").length, 1);
    assert.equal(role.args.filter((argument) => argument === "--mount").length, role === plan.fixture ? 2 : 0);
  }
  assert.equal(plan.fixture.args.includes("--network-alias"), true);
  assert.equal(plan.proxy.args.includes("--network-alias"), false);
  assert.equal(plan.proxy.args.includes("--network"), true);
  assert.equal(plan.proxy.args.includes(`public-audit-v2-fixture-${RUN_ID}`), true);
  assert.equal(plan.proxy.args.includes(`DS_LAB_PROXY_HOST=${input().networkAddresses.browserNetwork.proxyIp}`), true);
});
