import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174030";
const LABEL_RUN = "org.desarrolloseguro.lab.run";
const LABEL_ROLE = "org.desarrolloseguro.lab.role";
const LABEL_SENTINEL = "org.desarrolloseguro.lab.sentinel";

function cliWith(execute, maxOutputBytes = 4_096) {
  return import("./docker-cli.mjs").then(({ createChromiumSmokeDockerCli }) => createChromiumSmokeDockerCli({
    dockerBinary: "/usr/bin/docker",
    runId: RUN_ID,
    execute,
    maxOutputBytes,
  }));
}

async function withBuildContext(callback) {
  const context = await mkdtemp(join(tmpdir(), "public-audit-smoke-context-"));
  try {
    await writeFile(join(context, "Dockerfile.chromium-smoke-v2"), "FROM scratch\n", { mode: 0o600 });
    return await callback(context);
  } finally {
    await rm(context, { recursive: true, force: true });
  }
}

test("build/network/container commands are argv-only and derive ownership from the V2 plan", async () => {
  const calls = [];
  const cli = await cliWith(async (...args) => { calls.push(args); return { stdout: "", stderr: "" }; });
  const imagePlan = {
    dockerfilePath: "Dockerfile.chromium-smoke-v2",
    contextPath: ".",
    baseImage: "mcr.microsoft.com/playwright:v1.65.0-noble@sha256:" + "a".repeat(64),
  };
  let expectedDockerfilePath;
  await withBuildContext(async (context) => {
    expectedDockerfilePath = await realpath(join(context, "Dockerfile.chromium-smoke-v2"));
    await cli.build(imagePlan, context);
  });
  await cli.createNetwork({
    name: `public-audit-smoke-browser-net-${RUN_ID}`, role: "browser-network", internal: true,
    subnet: "10.250.1.0/24", gateway: "10.250.1.1",
  });
  await cli.createContainer({
    resource: {
      type: "container", role: "browser", resourceName: `public-audit-smoke-browser-${RUN_ID}`,
      labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" },
      networks: [`public-audit-smoke-browser-net-${RUN_ID}`],
      networkAddresses: { [`public-audit-smoke-browser-net-${RUN_ID}`]: "10.250.1.3" },
      user: "10001:10001", memoryLimitBytes: 1_073_741_824, cpuLimit: 1, pidsLimit: 128,
      publishedPorts: [], privileged: false, readOnlyRootFs: true, noNewPrivileges: true, capabilities: [],
      tmpfs: [
        { target: "/tmp", sizeBytes: 67_108_864, mode: 0o1777 },
        { target: "/tmp/public-audit-lab-v2", sizeBytes: 67_108_864, mode: 0o700, uid: 10001, gid: 10001 },
        { target: "/dev/shm", sizeBytes: 67_108_864, mode: 0o1777 },
      ],
      mounts: [{ source: "/tmp/certs/ca.pem", target: "/run/public-audit-lab/ca.pem", readOnly: true, uid: 10001, gid: 10001, mode: 0o444 }],
    },
    certificateDirectory: "/tmp/certs",
    image: `desarrolloseguro-public-audit-smoke-v2:${RUN_ID}`,
    entrypoint: "node", command: ["/opt/public-audit-lab-v2/browser-entrypoint.mjs"],
    environment: { HOME: "/tmp/public-audit-lab-v2", DS_LAB_RUN_ID: RUN_ID, DS_LAB_FIXTURE_ADDRESS: "10.250.1.2" },
  });

  assert.deepEqual(calls.map(([binary]) => binary), ["/usr/bin/docker", "/usr/bin/docker", "/usr/bin/docker"]);
  assert.ok(calls.every(([, , options]) => options.shell === false));
  assert.ok(calls[0][1].includes("--pull=false"));
  assert.equal(calls[0][2].timeout, 120_000);
  assert.equal(calls[1][2].timeout, 15_000);
  assert.ok(calls[0][1].includes("--file"));
  assert.equal(calls[0][1][calls[0][1].indexOf("--file") + 1], expectedDockerfilePath);
  assert.ok(calls[1][1].includes("--internal"));
  assert.ok(calls[1][1].includes(`--label=${LABEL_RUN}=${RUN_ID}`));
  assert.ok(calls[2][1].includes("--read-only"));
  assert.ok(calls[2][1].includes("--tmpfs=/tmp:rw,noexec,nosuid,size=67108864,mode=1777"));
  assert.ok(calls[2][1].includes("--tmpfs=/tmp/public-audit-lab-v2:rw,noexec,nosuid,size=67108864,mode=700,uid=10001,gid=10001"));
  assert.ok(calls[2][1].includes("--cap-drop=ALL"));
  assert.ok(calls[2][1].includes("--network=public-audit-smoke-browser-net-" + RUN_ID));
  assert.ok(calls[2][1].includes("--ip=10.250.1.3"));
  assert.ok(calls[2][1].includes("--entrypoint=node"));
  assert.ok(!calls.flatMap(([, args]) => args).some((arg) => arg === "-p" || arg === "--publish" || arg.includes("docker.sock")));
});

test("proxy starts with its fixed browser-network alias then joins fixture network without aliases", async () => {
  const calls = [];
  const cli = await cliWith(async (...args) => { calls.push(args); return { stdout: "", stderr: "" }; });
  await cli.connectNetwork(
    `public-audit-smoke-fixture-net-${RUN_ID}`,
    `public-audit-smoke-proxy-${RUN_ID}`,
    { aliases: [], ip: "10.250.2.2" },
  );
  assert.deepEqual(calls[0][1], [
    "network", "connect", "--ip=10.250.2.2",
    `public-audit-smoke-fixture-net-${RUN_ID}`, `public-audit-smoke-proxy-${RUN_ID}`,
  ]);
  await assert.rejects(() => cli.connectNetwork(
    `public-audit-smoke-fixture-net-${RUN_ID}`,
    `public-audit-smoke-proxy-${RUN_ID}`,
    { aliases: ["attacker-alias"], ip: "10.250.2.2" },
  ), /connection_invalid/u);
});

test("proxy container is created only on browser network with the fixed proxy alias", async () => {
  const calls = [];
  const cli = await cliWith(async (...args) => { calls.push(args); return { stdout: "", stderr: "" }; });
  await cli.createContainer({
    resource: {
      type: "container", role: "proxy", resourceName: `public-audit-smoke-proxy-${RUN_ID}`,
      labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "proxy" },
      networks: [`public-audit-smoke-browser-net-${RUN_ID}`],
      networkAddresses: { [`public-audit-smoke-browser-net-${RUN_ID}`]: "10.250.2.2" },
      user: "10001:10001", memoryLimitBytes: 134_217_728, cpuLimit: 0.5, pidsLimit: 64,
      publishedPorts: [], privileged: false, readOnlyRootFs: true, noNewPrivileges: true, capabilities: [],
      tmpfs: [{ target: "/tmp", sizeBytes: 16_777_216, mode: 0o1777 }], mounts: [],
    },
    image: `desarrolloseguro-public-audit-smoke-v2:${RUN_ID}`,
    entrypoint: "node", command: ["/opt/public-audit-lab-v2/proxy-entrypoint.mjs"],
    networkAliases: ["public-audit-smoke-proxy"],
    environment: {
      DS_LAB_RUN_ID: RUN_ID,
      DS_LAB_FIXTURE_ALIAS: `public-audit-smoke-fixture-${RUN_ID}`,
      DS_LAB_ALLOWED_HOSTS: `scan-${RUN_ID}.example.net,scan-negative-${RUN_ID}.example.net`,
      DS_LAB_FIXTURE_PORT: "8443", DS_LAB_PROXY_HOST: "10.250.2.2", DS_LAB_PROXY_PORT: "3128",
    },
  });
  const args = calls[0][1];
  assert.ok(args.includes(`--network=public-audit-smoke-browser-net-${RUN_ID}`));
  assert.ok(args.includes("--network-alias=public-audit-smoke-proxy"));
  assert.ok(!args.some((arg) => arg.includes("fixture-net")));
});

test("fixture uses validated host UID/GID and keeps its leaf key read-only at mode 0400", async () => {
  const calls = [];
  const cli = await cliWith(async (...args) => { calls.push(args); return { stdout: "", stderr: "" }; });
  await cli.createContainer({
    resource: {
      type: "container", role: "fixture", resourceName: `public-audit-smoke-fixture-${RUN_ID}`,
      labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "fixture" },
      networks: [`public-audit-smoke-fixture-net-${RUN_ID}`],
      networkAddresses: { [`public-audit-smoke-fixture-net-${RUN_ID}`]: "10.250.3.2" },
      user: "501:20", memoryLimitBytes: 134_217_728, cpuLimit: 0.5, pidsLimit: 64,
      publishedPorts: [], privileged: false, readOnlyRootFs: true, noNewPrivileges: true, capabilities: [],
      tmpfs: [{ target: "/tmp", sizeBytes: 16_777_216, mode: 0o1777 }],
      mounts: [
        { source: "/tmp/certs/leaf.pem", target: "/run/public-audit-lab/leaf.pem", readOnly: true, uid: 501, gid: 20, mode: 0o444 },
        { source: "/tmp/certs/leaf.key", target: "/run/public-audit-lab/leaf.key", readOnly: true, uid: 501, gid: 20, mode: 0o400 },
      ],
    },
    certificateDirectory: "/tmp/certs", image: `desarrolloseguro-public-audit-smoke-v2:${RUN_ID}`,
    entrypoint: "node", command: ["/opt/public-audit-lab-v2/fixture-entrypoint.mjs"],
    networkAliases: [`public-audit-smoke-fixture-${RUN_ID}`],
    environment: { DS_LAB_RUN_ID: RUN_ID, DS_LAB_HOSTNAME: `scan-${RUN_ID}.example.net`, DS_LAB_CERTIFICATE_PATH: "/run/public-audit-lab/leaf.pem", DS_LAB_PRIVATE_KEY_PATH: "/run/public-audit-lab/leaf.key" },
  });
  const args = calls[0][1];
  assert.ok(args.includes("--user=501:20"));
  assert.ok(args.some((arg) => arg.includes("source=/tmp/certs/leaf.key") && arg.endsWith(",readonly")));
  await assert.rejects(() => cli.createContainer({
    resource: {
      type: "container", role: "fixture", resourceName: `public-audit-smoke-fixture-${RUN_ID}`,
      labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "fixture" },
      networks: [`public-audit-smoke-fixture-net-${RUN_ID}`], networkAddresses: { [`public-audit-smoke-fixture-net-${RUN_ID}`]: "10.250.3.2" },
      user: "0:20", memoryLimitBytes: 1, cpuLimit: 0.5, pidsLimit: 1, publishedPorts: [], privileged: false,
      readOnlyRootFs: true, noNewPrivileges: true, capabilities: [], tmpfs: [], mounts: [],
    }, image: `desarrolloseguro-public-audit-smoke-v2:${RUN_ID}`, entrypoint: "node", command: ["/opt/public-audit-lab-v2/fixture-entrypoint.mjs"],
    networkAliases: [`public-audit-smoke-fixture-${RUN_ID}`], environment: { DS_LAB_RUN_ID: RUN_ID, DS_LAB_HOSTNAME: `scan-${RUN_ID}.example.net`, DS_LAB_CERTIFICATE_PATH: "/run/public-audit-lab/leaf.pem", DS_LAB_PRIVATE_KEY_PATH: "/run/public-audit-lab/leaf.key" },
  }), /container_plan_invalid/u);
});

test("start and owned removal inspect run and role labels, then remove by immutable ID", async () => {
  const calls = [];
  const container = {
    Id: "a".repeat(64), Name: `/public-audit-smoke-browser-${RUN_ID}`,
    Config: { Labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" } },
    State: { Status: "created" },
  };
  const cli = await cliWith(async (_binary, args, options) => {
    calls.push([args, options]);
    if (args[0] === "start") container.State.Status = "running";
    return { stdout: args[0] === "inspect" ? JSON.stringify([container]) : "", stderr: "" };
  });
  const resource = { type: "container", role: "browser", resourceName: `public-audit-smoke-browser-${RUN_ID}`, labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" } };
  await cli.startContainer(resource);
  await cli.removeOwnedResource(resource);
  assert.deepEqual(calls.map(([args]) => args[0]), ["inspect", "start", "inspect", "inspect", "rm"]);
  assert.equal(calls[1][0].at(-1), container.Id);
  assert.equal(calls[4][0].at(-1), container.Id);
  assert.ok(calls.every(([, options]) => options.shell === false));
});

test("owned removal fails closed on mismatched labels and does not issue remove", async () => {
  const calls = [];
  const cli = await cliWith(async (_binary, args) => {
    calls.push(args);
    return { stdout: JSON.stringify([{ Id: "b".repeat(64), Name: `/public-audit-smoke-browser-${RUN_ID}`, Config: { Labels: { [LABEL_RUN]: "other-run", [LABEL_ROLE]: "browser" } } }]), stderr: "" };
  });
  await assert.rejects(() => cli.removeOwnedResource({
    type: "container", role: "browser", resourceName: `public-audit-smoke-browser-${RUN_ID}`,
    labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" },
  }), /ownership/u);
  assert.deepEqual(calls.map(([command]) => command), ["inspect"]);
});

test("partial cleanup reports absent resources only for Docker not-found; other errors remain failures", async () => {
  const descriptor = { kind: "container", name: `public-audit-smoke-browser-${RUN_ID}`, role: "browser", runId: RUN_ID };
  const notFound = async () => {
    const error = new Error("docker failed");
    error.stderr = `Error response from daemon: No such container: ${descriptor.name}`;
    throw error;
  };
  const absentCli = await cliWith(notFound);
  assert.deepEqual(await absentCli.removeOwnedResource(descriptor), { absent: true });
  assert.deepEqual(await absentCli.verifyResourceAbsent(descriptor), { absent: true });

  const networkName = `public-audit-smoke-fixture-net-${RUN_ID}`;
  const absentNetwork = await cliWith(async () => {
    const error = new Error("docker failed");
    error.stderr = `Error response from daemon: network ${networkName} not found`;
    throw error;
  });
  assert.deepEqual(await absentNetwork.verifyResourceAbsent({ kind: "network", name: networkName, role: "fixture-network", runId: RUN_ID }), { absent: true });

  const permissionError = async () => {
    const error = new Error("docker failed");
    error.stderr = "permission denied while connecting to Docker daemon";
    throw error;
  };
  const failingCli = await cliWith(permissionError);
  await assert.rejects(() => failingCli.removeOwnedResource(descriptor), /command_failed/u);
  await assert.rejects(() => failingCli.verifyResourceAbsent(descriptor), /command_failed/u);
});

test("verifyResourceAbsent rejects surviving or foreign resources and confirms only owned absence", async () => {
  const descriptor = { kind: "container", name: `public-audit-smoke-browser-${RUN_ID}`, role: "browser", runId: RUN_ID };
  const resourceJson = (runId, role = "browser") => JSON.stringify([{
    Id: "9".repeat(64), Name: `/${descriptor.name}`,
    Config: { Labels: { [LABEL_RUN]: runId, [LABEL_ROLE]: role } },
  }]);
  const surviving = await cliWith(async () => ({ stdout: resourceJson(RUN_ID), stderr: "" }));
  assert.deepEqual(await surviving.verifyResourceAbsent(descriptor), { absent: false, role: "browser" });
  const foreign = await cliWith(async () => ({ stdout: resourceJson("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"), stderr: "" }));
  await assert.rejects(() => foreign.verifyResourceAbsent(descriptor), /ownership_mismatch/u);
});

test("sentinel removal requires the exact inspected ID and sentinel label, without run ownership labels", async () => {
  const calls = [];
  const sentinelId = "c".repeat(64);
  const cli = await cliWith(async (_binary, args) => {
    calls.push(args);
    return { stdout: JSON.stringify([{ Id: sentinelId, Name: `public-audit-smoke-sentinel-${RUN_ID}`, Labels: { [LABEL_SENTINEL]: "preserve-until-verified" } }]), stderr: "" };
  });
  await cli.removeSentinelById(sentinelId);
  assert.deepEqual(calls, [["inspect", "--type=network", sentinelId], ["network", "rm", sentinelId]]);
  assert.equal(calls[0].at(-1), calls[1].at(-1));
});

test("sentinel creation returns the exact ID and exposes a verified identity projection", async () => {
  const sentinelId = "d".repeat(64);
  const calls = [];
  const cli = await cliWith(async (_binary, args) => {
    calls.push(args);
    if (args[0] === "network" && args[1] === "create") return { stdout: `${sentinelId}\n`, stderr: "" };
    return { stdout: JSON.stringify([{ Id: sentinelId, Name: `public-audit-smoke-sentinel-${RUN_ID}`, Labels: { [LABEL_SENTINEL]: "preserve-until-verified" } }]), stderr: "" };
  });
  assert.deepEqual(await cli.createSentinel(), { created: true, name: `public-audit-smoke-sentinel-${RUN_ID}`, id: sentinelId });
  assert.deepEqual(await cli.inspectSentinelById(sentinelId), { id: sentinelId, name: `public-audit-smoke-sentinel-${RUN_ID}`, sentinel: "preserve-until-verified" });
  assert.deepEqual(calls.map((args) => args[0]), ["network", "inspect", "inspect"]);
});

test("sentinel can be recovered by exact run-scoped name and absence is explicit", async () => {
  const sentinelId = "8".repeat(64);
  const expectedName = `public-audit-smoke-sentinel-${RUN_ID}`;
  const found = await cliWith(async () => ({
    stdout: JSON.stringify([{ Id: sentinelId, Name: expectedName, Labels: { [LABEL_SENTINEL]: "preserve-until-verified" } }]),
    stderr: "",
  }));
  assert.deepEqual(await found.inspectSentinelByName(expectedName), {
    absent: false, id: sentinelId, name: expectedName, sentinel: "preserve-until-verified",
  });
  await assert.rejects(() => found.inspectSentinelByName(`public-audit-smoke-sentinel-other`), /sentinel_ownership_mismatch/u);

  const missing = await cliWith(async () => {
    const error = new Error("not found");
    error.stderr = `Error response from daemon: No such network: ${expectedName}`;
    throw error;
  });
  assert.deepEqual(await missing.inspectSentinelByName(expectedName), { absent: true });
});

test("sentinel inspection returns an explicit absent projection after successful removal", async () => {
  const cli = await cliWith(async (_binary, args) => {
    if (args[0] === "inspect") {
      const error = new Error("not found");
      error.stderr = "Error: No such network: sentinel-id";
      throw error;
    }
    return { stdout: "", stderr: "" };
  });
  assert.deepEqual(await cli.inspectSentinelById("c".repeat(64)), { absent: true, id: "c".repeat(64) });
});

test("base image preflight inspects the exact pinned digest locally and never pulls", async () => {
  const baseImage = "mcr.microsoft.com/playwright:v1.65.0-noble@sha256:" + "a".repeat(64);
  const id = "7".repeat(64);
  const calls = [];
  const present = await cliWith(async (_binary, args) => {
    calls.push(args);
    return { stdout: JSON.stringify([{
      Id: `sha256:${id}`,
      RepoDigests: ["mcr.microsoft.com/playwright@sha256:" + "a".repeat(64)],
      RepoTags: ["mcr.microsoft.com/playwright:v1.65.0-noble"],
      Config: { Labels: {} },
    }]), stderr: "" };
  });
  assert.deepEqual(await present.verifyBaseImagePresent(baseImage), { present: true, image: baseImage, id: `sha256:${id}` });
  assert.deepEqual(calls, [["inspect", "--type=image", baseImage]]);

  const wrongDigest = await cliWith(async () => ({ stdout: JSON.stringify([{
    Id: `sha256:${id}`,
    RepoDigests: ["other.registry/playwright@sha256:" + "a".repeat(64)],
    RepoTags: ["mcr.microsoft.com/playwright:v1.65.0-noble"],
  }]), stderr: "" }));
  await assert.rejects(() => wrongDigest.verifyBaseImagePresent(baseImage), /base_image_digest_mismatch/u);

  const wrongVersion = await cliWith(async () => ({ stdout: JSON.stringify([{
    Id: `sha256:${id}`,
    RepoDigests: ["mcr.microsoft.com/playwright@sha256:" + "a".repeat(64)],
    RepoTags: ["mcr.microsoft.com/playwright:v1.64.0-noble"],
  }]), stderr: "" }));
  await assert.rejects(() => wrongVersion.verifyBaseImagePresent(baseImage), /base_image_digest_mismatch/u);

  const missing = await cliWith(async () => {
    const error = new Error("not found");
    error.stderr = `Error response from daemon: No such image: ${baseImage}`;
    throw error;
  });
  assert.deepEqual(await missing.verifyBaseImagePresent(baseImage), { present: false, image: baseImage });
});

test("listNetworks returns bounded subnet projections, never raw inspect data", async () => {
  const id = "e".repeat(64);
  const calls = [];
  const cli = await cliWith(async (_binary, args) => {
    calls.push(args);
    if (args[0] === "network" && args[1] === "ls") return { stdout: `${JSON.stringify({ ID: id, Name: "unrelated" })}\n`, stderr: "" };
    return { stdout: JSON.stringify([{ Id: id, Name: "unrelated", IPAM: { Config: [{ Subnet: "10.20.0.0/24" }] }, Labels: {} }]), stderr: "" };
  });
  assert.deepEqual(await cli.listNetworks(), [{ id, name: "unrelated", subnets: ["10.20.0.0/24"] }]);
  assert.equal(calls.length, 2);
});

test("attached browser output is sanitized, and wait/stop verify immutable identity and terminal state", async () => {
  const id = "f".repeat(64);
  const calls = [];
  const resource = { type: "container", role: "browser", resourceName: `public-audit-smoke-browser-${RUN_ID}`, labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" } };
  let state = "created";
  const containerJson = () => JSON.stringify([{
    Id: id, Name: `/${resource.resourceName}`, Config: { Labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" } },
    State: { Status: state },
  }]);
  const cli = await cliWith(async (_binary, args, options) => {
    calls.push({ args, options });
    if (args[0] === "inspect") return { stdout: containerJson(), stderr: "" };
    if (args[0] === "start") {
      state = "exited";
      return { stdout: '{"stage":"tls_positive","code":"ca_valid","accepted":true}\n', stderr: "secret stderr must not escape" };
    }
    if (args[0] === "wait") return { stdout: "0\n", stderr: "" };
    if (args[0] === "stop") { state = "exited"; return { stdout: "", stderr: "" }; }
    throw new Error("unexpected command");
  });
  await cli.startContainer(resource, { attachOutput: true });
  assert.deepEqual(await cli.readContainerOutput(resource), [{ stage: "tls_positive", code: "ca_valid", accepted: true }]);
  assert.deepEqual(await cli.waitContainer(resource), {
    exitCode: 0, state: "exited", role: "browser",
    processOutcome: { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "unavailable", stderrClass: "unavailable" },
  });
  assert.deepEqual(await cli.stopContainer(resource), { stopped: true, role: "browser", state: "exited" });
  assert.ok(calls.some(({ args, options }) => args[0] === "start" && args[1] === "--attach" && options.timeout === 120_000));
  assert.ok(!JSON.stringify(await cli.readContainerOutput(resource)).includes("secret"));
});

test("waitContainer passes AbortSignal to Docker wait and reduces abort without stopping the container", async () => {
  const id = "6".repeat(64);
  const controller = new globalThis.AbortController();
  const resource = { type: "container", role: "browser", resourceName: `public-audit-smoke-browser-${RUN_ID}`, labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" } };
  const calls = [];
  const cli = await cliWith(async (_binary, args, options) => {
    calls.push({ args, options });
    if (args[0] === "inspect") return { stdout: JSON.stringify([{ Id: id, Name: `/${resource.resourceName}`, Config: { Labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" } }, State: { Status: "running" } }]), stderr: "" };
    assert.deepEqual(args, ["wait", id]);
    assert.equal(options.signal, controller.signal);
    const error = new Error("must not leak abort stderr");
    error.code = "ABORT_ERR";
    error.stderr = "secret abort detail";
    throw error;
  });
  await assert.rejects(() => cli.waitContainer(resource, { signal: controller.signal }), (error) => {
    assert.equal(error.message, "chromium_smoke_docker_command_aborted");
    assert.equal(String(error).includes("secret"), false);
    return true;
  });
  assert.equal(calls.some(({ args }) => args[0] === "stop" || args[0] === "rm"), false);
});

test("output is bounded and all Docker failures are reduced to stable codes", async () => {
  const oversize = await cliWith(async () => ({ stdout: "x".repeat(128), stderr: "" }), 32);
  await assert.rejects(() => oversize.inspectResource("network", `public-audit-smoke-browser-net-${RUN_ID}`), /output_limit/u);
  const rawFailure = await cliWith(async () => { throw new Error("secret-bearing Docker stderr"); });
  await withBuildContext(async (context) => {
    await assert.rejects(() => rawFailure.build({
      dockerfilePath: "Dockerfile.chromium-smoke-v2",
      contextPath: ".",
      baseImage: "mcr.microsoft.com/playwright:v1.65.0-noble@sha256:" + "a".repeat(64),
    }, context), (error) => {
      assert.equal(error.message, "chromium_smoke_docker_build_failed");
      assert.equal(String(error).includes("secret-bearing"), false);
      return true;
    });
  });
});

test("command timeout is classified without exposing process stderr", async () => {
  const timedOut = await cliWith(async (_binary, _args, options) => {
    assert.equal(options.timeout, 15_000);
    const error = new Error("secret-bearing timeout details");
    error.code = "ETIMEDOUT";
    error.stderr = "secret stderr";
    throw error;
  });
  await assert.rejects(() => timedOut.createNetwork({
    name: `public-audit-smoke-browser-net-${RUN_ID}`, role: "browser-network", internal: true,
    subnet: "10.250.1.0/24", gateway: "10.250.1.1",
  }), (error) => {
    assert.equal(error.message, "chromium_smoke_docker_command_timeout");
    assert.equal(String(error).includes("secret"), false);
    return true;
  });
});

test("build failures reduce timeout, output limit, package, context, and generic stderr to stable codes", async () => {
  const imagePlan = {
    dockerfilePath: "Dockerfile.chromium-smoke-v2",
    contextPath: ".",
    baseImage: "mcr.microsoft.com/playwright:v1.65.0-noble@sha256:" + "a".repeat(64),
  };
  const cases = [
    [{ code: "ETIMEDOUT", stderr: "registry.example/secret timed out" }, "chromium_smoke_docker_build_timeout"],
    [{ code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", stderr: "secret partial output" }, "chromium_smoke_docker_build_output_limit_exceeded"],
    [{ stderr: "E: Unable to locate package libnss3-tools" }, "chromium_smoke_docker_build_dependency_unavailable"],
    [{ stderr: "failed to calculate checksum of ref: COPY scripts/private.key" }, "chromium_smoke_docker_build_context_invalid"],
    [{ stderr: "RUN node verify-adapter-runtime.mjs\nchromium_smoke_adapter_runtime_manifest_invalid" }, "chromium_smoke_docker_build_adapter_manifest_invalid"],
    [{ stdout: "\u001B[31mlab_build_os_packages_failed: private stderr\u001B[0m" }, "chromium_smoke_docker_build_os_packages_failed"],
    [{ stdout: "\u001B[31mlab_build_playwright_manifest_invalid\u001B[0m" }, "chromium_smoke_docker_build_playwright_manifest_invalid"],
    [{ stderr: "lab_build_playwright_import_invalid" }, "chromium_smoke_docker_build_playwright_import_invalid"],
    [{ stdout: "lab_build_playwright_resolution_invalid" }, "chromium_smoke_docker_build_playwright_resolution_invalid"],
    [{ stderr: "lab_build_playwright_version_invalid" }, "chromium_smoke_docker_build_playwright_version_invalid"],
    [{ stdout: "lab_build_playwright_hash_invalid" }, "chromium_smoke_docker_build_playwright_hash_invalid"],
    [{ stderr: "lab_build_playwright_verification_failed: secret message" }, "chromium_smoke_docker_build_playwright_verification_failed"],
    [{ stdout: "lab_build_adapter_verification_failed\nhttps://private.invalid" }, "chromium_smoke_docker_build_adapter_verification_failed"],
    [{ stdout: "\u001B[31mRUN node verify-adapter-runtime.mjs\nchromium_smoke_adapter_runtime_manifest_invalid: /private/path\u001B[0m" }, "chromium_smoke_docker_build_adapter_manifest_invalid"],
    [{ stderr: "RUN node verify-adapter-runtime.mjs\nchromium_smoke_adapter_script_hash_invalid: /tmp/private/path" }, "chromium_smoke_docker_build_adapter_script_invalid"],
    [{ stderr: "RUN node verify-adapter-runtime.mjs\nchromium_smoke_adapter_worker_hash_invalid" }, "chromium_smoke_docker_build_adapter_worker_bundle_invalid"],
    [{ stderr: "RUN node verify-adapter-runtime.mjs\nchromium_smoke_adapter_core_hash_invalid" }, "chromium_smoke_docker_build_adapter_core_bundle_invalid"],
    [{ stderr: "RUN node verify-adapter-runtime.mjs\nchromium_smoke_adapter_runtime_import_invalid" }, "chromium_smoke_docker_build_adapter_import_failed"],
    [{ stderr: "RUN node verify-playwright-bundle.mjs\nchromium_smoke_playwright_bundle_hash_invalid" }, "chromium_smoke_docker_build_playwright_bundle_invalid"],
    [{ stderr: "RUN node verify-adapter-runtime.mjs\nError: Cannot find package private dependency at /tmp/secret" }, "chromium_smoke_docker_build_adapter_import_failed"],
    [{ stderr: "RUN /bin/sh -c build; no space left on device /private/path" }, "chromium_smoke_docker_build_resource_exhausted"],
    [{ stderr: "https://registry.example/private?token=secret failed" }, "chromium_smoke_docker_build_failed"],
  ];
  for (const [failure, expectedCode] of cases) {
    const cli = await cliWith(async () => {
      const error = new Error("must not escape");
      Object.assign(error, failure);
      throw error;
    });
    await withBuildContext(async (context) => {
      await assert.rejects(() => cli.build(imagePlan, context), (error) => {
        assert.equal(error.message, expectedCode);
        assert.equal(String(error).includes("secret"), false);
        assert.equal(String(error).includes("registry.example"), false);
        assert.equal(String(error).includes("/private/path"), false);
        return true;
      });
    });
  }
});

test("container create and start failures reduce mount, permission, user, network, timeout, output and generic errors", async () => {
  const cases = [
    [{ stderr: "permission denied while creating task: /var/run/docker.sock" }, "chromium_smoke_docker_container_permission_denied"],
    [{ stderr: "operation not permitted while applying /run/private.key" }, "chromium_smoke_docker_container_operation_not_permitted"],
    [{ stderr: "write failed: read-only file system at /run/private" }, "chromium_smoke_docker_container_read_only_filesystem"],
    [{ stderr: "failed to create shim task: OCI runtime create failed" }, "chromium_smoke_docker_container_shim_failed"],
    [{ stderr: "unable to find user scanner: no matching entries in passwd file" }, "chromium_smoke_docker_container_user_invalid"],
    [{ stderr: "failed to set up container networking: requested IP address is not available" }, "chromium_smoke_docker_container_network_failed"],
    [{ stderr: "exec: \"/opt/private/entrypoint\": executable file not found in $PATH" }, "chromium_smoke_docker_container_entrypoint_invalid"],
    [{ code: "ETIMEDOUT", stderr: "private timeout detail" }, "chromium_smoke_docker_container_command_timeout"],
    [{ code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", stderr: "partial private output" }, "chromium_smoke_docker_container_output_limit_exceeded"],
    [{ stderr: "failed for https://private.example/path?token=secret" }, "chromium_smoke_docker_container_command_failed"],
  ];
  for (const [failure, expectedCode] of cases) {
    const cli = await startFailureCli(failure);
    await assert.rejects(() => cli.startContainer(browserResource()), (error) => {
      assert.equal(error.message, expectedCode);
      assert.equal(String(error).includes("secret"), false);
      assert.equal(String(error).includes("private.example"), false);
      return true;
    });
  }

  const cli = await cliWith(async () => {
    const error = new Error("must not leak mount path");
    error.stderr = "invalid mount config for type bind: source path /secret/cert.pem does not exist";
    throw error;
  });
  await assert.rejects(() => cli.createContainer(proxyContainerPlan()), /chromium_smoke_docker_container_mount_failed/u);
});

test("service start fails if the container exits immediately instead of remaining running", async () => {
  const resource = { type: "container", role: "proxy", resourceName: `public-audit-smoke-proxy-${RUN_ID}`, labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "proxy" } };
  const id = "4".repeat(64);
  const cli = await cliWith(async (_binary, args) => {
    if (args[0] === "inspect") return { stdout: JSON.stringify([{ Id: id, Name: `/${resource.resourceName}`, Config: { Labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "proxy" } }, State: { Status: "exited", ExitCode: 23 } }]), stderr: "" };
    return { stdout: "", stderr: "" };
  });
  assert.deepEqual(await cli.startContainer(resource), { started: false, role: "proxy", state: "exited", exitCode: 23 });
});

test("failed service start with a nonterminal inspect state retains its safe classified cause", async () => {
  const resource = { type: "container", role: "proxy", resourceName: `public-audit-smoke-proxy-${RUN_ID}`, labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "proxy" } };
  const id = "3".repeat(64);
  const cli = await cliWith(async (_binary, args) => {
    if (args[0] === "inspect") return { stdout: JSON.stringify([{ Id: id, Name: `/${resource.resourceName}`, Config: { Labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "proxy" } }, State: { Status: "created", ExitCode: 0 } }]), stderr: "" };
    const error = new Error("must not leak runtime details");
    error.code = 1;
    error.stderr = "permission denied: /run/private/path";
    throw error;
  });
  await assert.rejects(() => cli.startContainer(resource), /container_permission_denied/u);
});

test("attached browser returns only terminal state and sanitized evidence after nonzero exit", async () => {
  const resource = browserResource();
  const id = "2".repeat(64);
  const cli = await cliWith(async (_binary, args) => {
    if (args[0] === "inspect") return { stdout: JSON.stringify([{ Id: id, Name: `/${resource.resourceName}`, Config: { Labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" } }, State: { Status: "exited", ExitCode: 1 } }]), stderr: "" };
    const error = new Error("private browser failure");
    error.code = 1;
    error.stdout = '{"stage":"tls_positive","code":"ca_valid","accepted":true}\n';
    error.stderr = "browser process failed with private URL https://private.example";
    throw error;
  });
  assert.deepEqual(await cli.startContainer(resource, { attachOutput: true }), {
    started: false, role: "browser", state: "exited", exitCode: 1,
    processOutcome: { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "other_nonzero", stderrClass: "other_nonempty" },
  });
  assert.deepEqual(await cli.readContainerOutput(resource), [{ stage: "tls_positive", code: "ca_valid", accepted: true }]);
});

test("attached browser classifies empty, malformed JSONL and out-of-schema diagnostics while retaining prior safe lines", async () => {
  const cases = [
    { stdout: "", code: "chromium_smoke_docker_browser_start_output_empty", lines: [] },
    { stdout: '{"stage":"proxy","code":"proxy_ready","accepted":true}\n{"stage":', code: "chromium_smoke_docker_browser_start_output_json_invalid", lines: [{ stage: "proxy", code: "proxy_ready", accepted: true }] },
    {
      stdout: '{"stage":"proxy","code":"proxy_ready","accepted":true}\n{"stage":"tls_positive","code":"ca_valid","accepted":true,"private":"do-not-retain"}\n',
      code: "chromium_smoke_docker_browser_start_output_schema_invalid",
      lines: [{ stage: "proxy", code: "proxy_ready", accepted: true }],
    },
  ];
  for (const [index, scenario] of cases.entries()) {
    const resource = browserResource();
    const id = String(index + 6).repeat(64);
    const cli = await cliWith(async (_binary, args) => {
      if (args[0] === "inspect") return { stdout: JSON.stringify([{ Id: id, Name: `/${resource.resourceName}`, Config: { Labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" } }, State: { Status: "exited", ExitCode: 1 } }]), stderr: "" };
      const error = new Error("private error details");
      error.code = 1;
      error.stdout = scenario.stdout;
      error.stderr = "secret URL https://private.invalid";
      throw error;
    });
    const start = await cli.startContainer(resource, { attachOutput: true });
    assert.equal(start.outputFailureCode, scenario.code);
    assert.deepEqual(await cli.readContainerOutput(resource), scenario.lines);
    assert.equal(JSON.stringify({ start, lines: scenario.lines }).includes("private"), false);
    assert.equal(JSON.stringify({ start, lines: scenario.lines }).includes("secret"), false);
  }
});

test("Chromium Docker inspect process outcome reduces exit, OOM and runtime error without retaining text", async () => {
  const { summarizeChromiumSmokeProcessOutcome } = await import("./docker-cli.mjs");
  const cases = [
    [{ ExitCode: 0, OOMKilled: false, Error: "" }, { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "0" }],
    [{ ExitCode: 126, OOMKilled: false, Error: "private mount path" }, { oomKilled: false, runtimeErrorPresent: true, exitCodeClass: "permission_denied" }],
    [{ ExitCode: 127, OOMKilled: false, Error: "" }, { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "command_not_found" }],
    [{ ExitCode: 130, OOMKilled: false, Error: "" }, { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "aborted" }],
    [{ ExitCode: 137, OOMKilled: false, Error: "" }, { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "killed" }],
    [{ ExitCode: 137, OOMKilled: true, Error: "private runtime message" }, { oomKilled: true, runtimeErrorPresent: true, exitCodeClass: "killed" }],
    [{ ExitCode: 139, OOMKilled: false, Error: "" }, { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "crashed" }],
    [{ ExitCode: 23, OOMKilled: false, Error: "" }, { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "other_nonzero" }],
    [{ OOMKilled: false }, { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "unavailable" }],
  ];
  for (const [state, expected] of cases) assert.deepEqual(summarizeChromiumSmokeProcessOutcome(state), { ...expected, stderrClass: "unavailable" });
  assert.equal(JSON.stringify(cases.map(([state]) => summarizeChromiumSmokeProcessOutcome(state))).includes("private"), false);
});

test("Chromium stderr reduces only known signatures and never retains private URLs or raw CLI errors", async () => {
  const { summarizeChromiumSmokeStderr } = await import("./docker-cli.mjs");
  const cases = [
    ["", "empty"],
    ["Error [ERR_MODULE_NOT_FOUND]: Cannot find package", "module_resolution"],
    ["SyntaxError: Unexpected token", "syntax_error"],
    ["EACCES: permission denied", "permission_denied"],
    ["error while loading shared libraries: libnss3.so", "shared_library_missing"],
    ["No usable sandbox! Failed to move to new namespace", "sandbox_failure"],
    ["Error response from daemon: no such container https://private.invalid/a", "other_nonempty"],
    [undefined, "unavailable"],
  ];
  for (const [stderr, expected] of cases) assert.equal(summarizeChromiumSmokeStderr(stderr), expected);
  assert.equal(JSON.stringify(cases.map(([stderr]) => summarizeChromiumSmokeStderr(stderr))).includes("private"), false);
});

function browserResource() {
  return {
    type: "container", role: "browser", resourceName: `public-audit-smoke-browser-${RUN_ID}`,
    labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" },
  };
}

function proxyContainerPlan() {
  return {
    resource: {
      type: "container", role: "proxy", resourceName: `public-audit-smoke-proxy-${RUN_ID}`,
      labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "proxy" },
      networks: [`public-audit-smoke-browser-net-${RUN_ID}`],
      networkAddresses: { [`public-audit-smoke-browser-net-${RUN_ID}`]: "10.250.2.2" },
      user: "10001:10001", memoryLimitBytes: 134_217_728, cpuLimit: 0.5, pidsLimit: 64,
      publishedPorts: [], privileged: false, readOnlyRootFs: true, noNewPrivileges: true, capabilities: [],
      tmpfs: [{ target: "/tmp", sizeBytes: 16_777_216, mode: 0o1777 }], mounts: [],
    },
    image: `desarrolloseguro-public-audit-smoke-v2:${RUN_ID}`,
    entrypoint: "node", command: ["/opt/public-audit-lab-v2/proxy-entrypoint.mjs"],
    networkAliases: ["public-audit-smoke-proxy"],
    environment: {
      DS_LAB_RUN_ID: RUN_ID,
      DS_LAB_FIXTURE_ALIAS: `public-audit-smoke-fixture-${RUN_ID}`,
      DS_LAB_ALLOWED_HOSTS: `scan-${RUN_ID}.example.net,scan-negative-${RUN_ID}.example.net`,
      DS_LAB_FIXTURE_PORT: "8443", DS_LAB_PROXY_HOST: "10.250.2.2", DS_LAB_PROXY_PORT: "3128",
    },
  };
}

async function startFailureCli(failure) {
  const resource = browserResource();
  const id = "5".repeat(64);
  return cliWith(async (_binary, args) => {
    if (args[0] === "inspect") return { stdout: JSON.stringify([{ Id: id, Name: `/${resource.resourceName}`, Config: { Labels: { [LABEL_RUN]: RUN_ID, [LABEL_ROLE]: "browser" } } }]), stderr: "" };
    const error = new Error("must not escape");
    Object.assign(error, failure);
    throw error;
  });
}
