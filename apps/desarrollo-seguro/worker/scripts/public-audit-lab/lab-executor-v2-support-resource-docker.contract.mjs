import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkAddressPlan } from "./lab-executor-v2-network-addresses.mjs";
import { createLabExecutorV2NetworkArguments } from "./lab-executor-v2-network-arguments.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2SupportCreateArguments } from "./lab-executor-v2-support-container-plan.mjs";
import { createLabExecutorV2SupportResourceDockerAdapter } from "./lab-executor-v2-support-resource-docker.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const IMAGE_ID = `sha256:${"a".repeat(64)}`;
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const ADDRESSES = createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: [] });
const TIMEOUT_MS = 15_000;
const CERTIFICATE_DIRECTORY = `/private/tmp/public-audit-v2-${RUN_ID}/certificates`;
const FIXTURE_IDENTITY = { uid: 501, gid: 20 };

function clientWith(handler) {
  const calls = [];
  return {
    calls,
    run: async (args, options) => {
      calls.push({ args, options });
      return handler(args, options, calls.length);
    },
  };
}

function adapter(client = clientWith(() => ({ stdout: "", stderr: "" }))) {
  return { client, ...createLabExecutorV2SupportResourceDockerAdapter({ plan: PLAN, imageId: IMAGE_ID, dockerClient: client }) };
}

function listRow(kind, role, id) {
  return kind === "container"
    ? { ID: id, Names: PLAN.names[role], Labels: `org.desarrolloseguro.lab.run=${RUN_ID},org.desarrolloseguro.lab.role=${role}` }
    : { ID: id, Name: PLAN.names[role === "fixture-network" ? "fixtureNetwork" : "browserNetwork"], Labels: `org.desarrolloseguro.lab.run=${RUN_ID},org.desarrolloseguro.lab.role=${role}` };
}

function dockerError(stderr, stdout = "[]\n", dockerExitCode = 1) {
  const error = new Error("local_docker_client_command_failed");
  Object.defineProperties(error, {
    dockerExitCode: { value: dockerExitCode },
    dockerStdout: { value: stdout },
    dockerStderr: { value: stderr },
  });
  return error;
}

test("preflight is local-client validation and inventory uses exact run filters with projections", async () => {
  const client = clientWith((args) => {
    if (args[0] === "ps") return { stdout: `${JSON.stringify(listRow("container", "fixture", "1".repeat(64)))}\n`, stderr: "" };
    return { stdout: `${JSON.stringify(listRow("network", "fixture-network", "a".repeat(64)))}\n`, stderr: "" };
  });
  const { operations } = adapter(client);
  assert.deepEqual(await operations.preflight({ timeoutMs: TIMEOUT_MS }), { valid: true });
  const inventory = await operations.listRunInventory({ runId: RUN_ID, timeoutMs: TIMEOUT_MS });
  assert.deepEqual(inventory, {
    containers: [{ id: "1".repeat(64), name: PLAN.names.fixture, role: "fixture" }],
    networks: [{ id: "a".repeat(64), name: PLAN.names.fixtureNetwork, role: "fixture-network" }],
  });
  assert.deepEqual(client.calls.map(({ args }) => args), [
    ["ps", "--all", "--no-trunc", "--filter", `label=org.desarrolloseguro.lab.run=${RUN_ID}`, "--format", "{{json .}}"],
    ["network", "ls", "--no-trunc", "--filter", `label=org.desarrolloseguro.lab.run=${RUN_ID}`, "--format", "{{json .}}"],
  ]);
  assert.ok(client.calls.every(({ options }) => options.timeoutMs === TIMEOUT_MS));
  assert.equal(JSON.stringify(inventory).includes("Labels"), false);
});

test("rejects unexpected run labels, roles, malformed JSONL and overfull inventories", async () => {
  const cases = [
    `${JSON.stringify({ ...listRow("container", "fixture", "1".repeat(64)), Labels: `org.desarrolloseguro.lab.run=${RUN_ID},org.desarrolloseguro.lab.role=foreign` })}\n`,
    `${JSON.stringify({ ...listRow("container", "fixture", "1".repeat(64)), Labels: "org.desarrolloseguro.lab.run=wrong,org.desarrolloseguro.lab.role=fixture" })}\n`,
    "{bad json}\n",
    Array.from({ length: 5 }, (_, index) => JSON.stringify(listRow("container", "fixture", String(index + 1).padStart(64, "0")))).join("\n") + "\n",
  ];
  for (const stdout of cases) {
    const { operations } = adapter(clientWith((args) => ({ stdout: args[0] === "ps" ? stdout : "", stderr: "" })));
    await assert.rejects(operations.listRunInventory({ runId: RUN_ID, timeoutMs: TIMEOUT_MS }), (error) => {
      assert.ok(["support_resource_docker_inventory_invalid", "support_resource_docker_output_invalid"].includes(error.message));
      return true;
    });
  }
  const { operations } = adapter();
  await assert.rejects(operations.listRunInventory({ runId: "00000000-0000-4000-8000-000000000000", timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_run_id_invalid" });
});

test("canonical inspections accept only names and roles from this run, including sentinel", async () => {
  const client = clientWith(() => ({ stdout: "[{\"Name\":\"ok\"}]\n", stderr: "" }));
  const { operations } = adapter(client);
  const raw = await operations.inspectCanonicalResource({ kind: "container", role: "fixture", name: PLAN.names.fixture, timeoutMs: TIMEOUT_MS });
  assert.deepEqual(raw, { Name: "ok" });
  assert.deepEqual(client.calls[0].args, ["container", "inspect", PLAN.names.fixture]);
  await assert.rejects(operations.inspectCanonicalResource({ kind: "container", role: "fixture", name: "foreign", timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_canonical_invalid" });
  await assert.rejects(operations.inspectCanonicalResource({ kind: "network", role: "sentinel", name: "public-audit-v2-cleanup-sentinel-00000000-0000-4000-8000-000000000000", timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_canonical_invalid" });
});

test("returns absent only for exact not-found diagnostics and otherwise fails closed", async () => {
  const client = clientWith(() => { throw dockerError(`Error response from daemon: No such container: ${PLAN.names.fixture}`); });
  const { operations } = adapter(client);
  assert.deepEqual(await operations.inspectCanonicalResource({ kind: "container", role: "fixture", name: PLAN.names.fixture, timeoutMs: TIMEOUT_MS }), { absent: true });
  const arbitrary = clientWith(() => { throw dockerError("permission denied"); });
  await assert.rejects(adapter(arbitrary).operations.inspectCanonicalResource({ kind: "container", role: "fixture", name: PLAN.names.fixture, timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_inspect_failed" });
});

test("inspect by ID requires full IDs and preserves raw value only for internal verifier", async () => {
  const raw = { Id: "1".repeat(64), Config: { Env: ["SECRET=never-log"] } };
  const client = clientWith(() => ({ stdout: `${JSON.stringify([raw])}\n`, stderr: "" }));
  const { operations } = adapter(client);
  assert.deepEqual(await operations.inspectResource({ kind: "container", id: raw.Id, timeoutMs: TIMEOUT_MS }), raw);
  assert.deepEqual(client.calls[0].args, ["container", "inspect", raw.Id]);
  await assert.rejects(operations.inspectResource({ kind: "container", id: raw.Id.slice(0, 12), timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_inspect_invalid" });
});

test("image inspection uses immutable ID and network IPAM avoids subnet collisions", async () => {
  const ids = ["a".repeat(64), "b".repeat(64)];
  const client = clientWith((args) => {
    if (args[0] === "image") return { stdout: `${JSON.stringify([{ Id: IMAGE_ID, RepoTags: ["untrusted:tag"] }])}\n`, stderr: "" };
    if (args[0] === "network" && args[1] === "ls") return { stdout: ids.map((ID, index) => `${JSON.stringify({ ID, Name: `net-${index}`, Driver: "bridge" })}\n`).join(""), stderr: "" };
    if (args[0] === "network" && args[1] === "inspect") return { stdout: `${JSON.stringify(ids.map((Id, index) => ({ Id, Name: `net-${index}`, Driver: "bridge", IPAM: { Config: [{ Subnet: `172.20.${index}.0/24` }] } })))}\n`, stderr: "" };
    throw new Error("unexpected command");
  });
  const { operations } = adapter(client);
  assert.deepEqual(await operations.inspectImage({ imageId: IMAGE_ID, timeoutMs: TIMEOUT_MS }), { present: true, id: IMAGE_ID });
  const snapshot = await operations.listNetworkIpam({ timeoutMs: TIMEOUT_MS });
  assert.deepEqual(snapshot, [
    { id: ids[0], name: "net-0", subnets: ["172.20.0.0/24"] },
    { id: ids[1], name: "net-1", subnets: ["172.20.1.0/24"] },
  ]);
  assert.strictEqual(await operations.listNetworkIpam({ timeoutMs: TIMEOUT_MS }), snapshot);
  assert.deepEqual(client.calls[0].args, ["image", "inspect", IMAGE_ID]);
  assert.deepEqual(client.calls[1].args, ["network", "ls", "--no-trunc", "--format", "{{json .}}"]);
  assert.deepEqual(client.calls[2].args, ["network", "inspect", ...ids]);
  assert.equal(client.calls.filter(({ args }) => args[0] === "network" && args[1] === "ls").length, 1);
  assert.equal(client.calls.filter(({ args }) => args[0] === "network" && args[1] === "inspect").length, 1);
  assert.deepEqual(createLabExecutorV2NetworkAddressPlan({ runId: RUN_ID, dockerNetworkInventory: snapshot }), ADDRESSES);
});

test("accepts only Docker host/host and none/null built-ins with null IPAM config", async () => {
  const builtIns = [
    { ID: "d".repeat(64), Name: "host", Driver: "host" },
    { ID: "e".repeat(64), Name: "none", Driver: "null" },
  ];
  const client = clientWith((args) => {
    if (args[0] === "network" && args[1] === "ls") return { stdout: builtIns.map((row) => `${JSON.stringify(row)}\n`).join(""), stderr: "" };
    if (args[0] === "network" && args[1] === "inspect") return {
      stdout: `${JSON.stringify(builtIns.map(({ ID, Name, Driver }) => ({ Id: ID, Name, Driver, IPAM: { Driver: "default", Config: null } })))}\n`,
      stderr: "",
    };
    throw new Error("unexpected command");
  });
  const { operations } = adapter(client);
  assert.deepEqual(await operations.listNetworkIpam({ timeoutMs: TIMEOUT_MS }), [
    { id: builtIns[0].ID, name: "host", subnets: [] },
    { id: builtIns[1].ID, name: "none", subnets: [] },
  ]);

  const unsupportedPairs = [
    { ID: "f".repeat(64), Name: "host", Driver: "bridge" },
    { ID: "0".repeat(64), Name: "none", Driver: "host" },
    { ID: "1".repeat(64), Name: "other", Driver: "bridge" },
  ];
  for (const row of unsupportedPairs) {
    const invalidClient = clientWith((args) => {
      if (args[0] === "network" && args[1] === "ls") return { stdout: `${JSON.stringify(row)}\n`, stderr: "" };
      if (args[0] === "network" && args[1] === "inspect") return {
        stdout: `${JSON.stringify([{ Id: row.ID, Name: row.Name, Driver: row.Driver, IPAM: { Driver: "default", Config: null } }])}\n`,
        stderr: "",
      };
      throw new Error("unexpected command");
    });
    await assert.rejects(adapter(invalidClient).operations.listNetworkIpam({ timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_ipam_invalid" });
  }

  const mismatchedDriverClient = clientWith((args) => {
    if (args[0] === "network" && args[1] === "ls") return {
      stdout: `${JSON.stringify({ ID: "2".repeat(64), Name: "host", Driver: "bridge" })}\n`, stderr: "",
    };
    if (args[0] === "network" && args[1] === "inspect") return {
      stdout: `${JSON.stringify([{ Id: "2".repeat(64), Name: "host", Driver: "host", IPAM: { Driver: "default", Config: null } }])}\n`, stderr: "",
    };
    throw new Error("unexpected command");
  });
  await assert.rejects(adapter(mismatchedDriverClient).operations.listNetworkIpam({ timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_ipam_invalid" });
});

test("creates only canonical sentinel/network/container argv and strictly parses full IDs", async () => {
  const calls = [];
  const client = clientWith((args, options) => {
    calls.push({ args, options });
    if (args[0] === "network" && args[1] === "ls") return { stdout: "", stderr: "" };
    return { stdout: `${"c".repeat(64)}\n`, stderr: "" };
  });
  const { operations, cleanupContext } = adapter(client);
  const signal = { aborted: false, addEventListener() {}, removeEventListener() {} };
  await operations.listNetworkIpam({ timeoutMs: TIMEOUT_MS });
  assert.equal(await operations.createSentinel({
    name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, labelName: "org.desarrolloseguro.lab.sentinel", labelValue: "preserve-until-verified", timeoutMs: TIMEOUT_MS, signal,
  }), "c".repeat(64));
  const networkArgs = createLabExecutorV2NetworkArguments({ networkPlan: PLAN, networkAddresses: ADDRESSES }).networks[0];
  assert.equal(await operations.createNetwork({ ...networkArgs, timeoutMs: TIMEOUT_MS, signal }), "c".repeat(64));
  const creates = createLabExecutorV2SupportCreateArguments({ networkPlan: PLAN, networkAddresses: ADDRESSES, imageId: IMAGE_ID, certificateDirectory: CERTIFICATE_DIRECTORY, fixtureIdentity: FIXTURE_IDENTITY });
  assert.equal(await operations.createContainer({ role: "fixture", ...creates.fixture, timeoutMs: TIMEOUT_MS, signal }), "c".repeat(64));
  assert.equal(await operations.createContainer({ role: "proxy", ...creates.proxy, timeoutMs: TIMEOUT_MS, signal }), "c".repeat(64));
  assert.deepEqual(calls.filter(({ args }) => args[1] !== "ls").map(({ args }) => args), [
    ["network", "create", "--driver=bridge", "--internal", "--label=org.desarrolloseguro.lab.sentinel=preserve-until-verified", `public-audit-v2-cleanup-sentinel-${RUN_ID}`],
    networkArgs.args,
    creates.fixture.args,
    creates.proxy.args,
  ]);
  assert.ok(calls.filter(({ args }) => args[1] !== "ls").every(({ options }) => options.timeoutMs === TIMEOUT_MS && options.signal === signal));
  assert.equal(cleanupContext.dockerClient, client);
  assert.equal(Object.keys(cleanupContext).join(","), "dockerClient");
  await assert.rejects(operations.createNetwork({ name: networkArgs.name, args: [...networkArgs.args, "--privileged"], timeoutMs: TIMEOUT_MS, signal }), { message: "support_resource_docker_create_invalid" });
  await assert.rejects(operations.createContainer({ role: "fixture", name: creates.fixture.name, args: [...creates.fixture.args, "--network=host"], timeoutMs: TIMEOUT_MS, signal }), { message: "support_resource_docker_create_invalid" });
});

test("rejects malformed, truncated, noisy and oversized create output without leaking daemon text", async () => {
  for (const response of [
    { stdout: "abc123\n", stderr: "" },
    { stdout: `${"d".repeat(64)}\nextra\n`, stderr: "" },
    { stdout: `${"e".repeat(64)}\n`, stderr: "warning: secret path /private/key" },
  ]) {
    const client = clientWith((args) => args[0] === "network" && args[1] === "ls" ? { stdout: "", stderr: "" } : response);
    const { operations } = adapter(client);
    await operations.listNetworkIpam({ timeoutMs: TIMEOUT_MS });
    await assert.rejects(operations.createSentinel({
      name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, labelName: "org.desarrolloseguro.lab.sentinel", labelValue: "preserve-until-verified", timeoutMs: TIMEOUT_MS,
      signal: undefined,
    }), (error) => {
      assert.equal(error.message, "support_resource_docker_create_output_invalid");
      assert.equal(JSON.stringify(error).includes("private/key"), false);
      return true;
    });
  }
});

test("construction is Docker-free, creates require an IPAM snapshot, and rejected snapshots stay memoized", async () => {
  const client = clientWith(() => { throw new Error("must not run at construction"); });
  const { operations } = adapter(client);
  assert.equal(client.calls.length, 0);
  const plannedNetwork = createLabExecutorV2NetworkArguments({ networkPlan: PLAN, networkAddresses: ADDRESSES }).networks[0];
  const plannedContainers = createLabExecutorV2SupportCreateArguments({ networkPlan: PLAN, networkAddresses: ADDRESSES, imageId: IMAGE_ID, certificateDirectory: CERTIFICATE_DIRECTORY, fixtureIdentity: FIXTURE_IDENTITY });
  await assert.rejects(operations.createNetwork({ ...plannedNetwork, timeoutMs: TIMEOUT_MS, signal: undefined }), { message: "support_resource_docker_ipam_not_observed" });
  await assert.rejects(operations.createContainer({ role: "fixture", ...plannedContainers.fixture, timeoutMs: TIMEOUT_MS, signal: undefined }), { message: "support_resource_docker_ipam_not_observed" });
  assert.equal(client.calls.length, 0);
  await assert.rejects(operations.createSentinel({
    name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, labelName: "org.desarrolloseguro.lab.sentinel", labelValue: "preserve-until-verified", timeoutMs: TIMEOUT_MS, signal: undefined,
  }), { message: "support_resource_docker_ipam_not_observed" });
  assert.equal(client.calls.length, 0);

  let networkListCalls = 0;
  const failingClient = clientWith((args) => {
    if (args[0] === "network" && args[1] === "ls") { networkListCalls += 1; return { stdout: "malformed\n", stderr: "" }; }
    throw new Error("unexpected command");
  });
  const failing = adapter(failingClient).operations;
  await assert.rejects(failing.listNetworkIpam({ timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_ipam_invalid" });
  await assert.rejects(failing.listNetworkIpam({ timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_ipam_invalid" });
  assert.equal(networkListCalls, 1);
});

test("rejects invalid client, plan, image, unexpected constructor keys and bad operation inputs", async () => {
  assert.throws(() => createLabExecutorV2SupportResourceDockerAdapter({ plan: PLAN, networkAddresses: ADDRESSES, imageId: IMAGE_ID, dockerClient: {} }), { message: "support_resource_docker_input_invalid" });
  assert.throws(() => createLabExecutorV2SupportResourceDockerAdapter({ plan: { ...PLAN, runId: "wrong" }, imageId: IMAGE_ID, dockerClient: { run() {} } }), { message: "support_resource_docker_input_invalid" });
  const { operations } = adapter();
  await assert.rejects(operations.listNetworkIpam({ timeoutMs: TIMEOUT_MS, extra: true }), { message: "support_resource_docker_operation_invalid" });
  await assert.rejects(operations.preflight({ timeoutMs: TIMEOUT_MS, extra: true }), { message: "support_resource_docker_operation_invalid" });
  await assert.rejects(operations.preflight({ timeoutMs: 1 }), { message: "support_resource_docker_timeout_invalid" });
  await assert.rejects(operations.inspectImage({ imageId: `sha256:${"b".repeat(64)}`, timeoutMs: TIMEOUT_MS }), { message: "support_resource_docker_image_invalid" });
});
