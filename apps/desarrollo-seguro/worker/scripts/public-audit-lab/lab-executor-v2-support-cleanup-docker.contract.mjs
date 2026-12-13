import assert from "node:assert/strict";
import test from "node:test";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2SupportCleanupDockerAdapter } from "./lab-executor-v2-support-cleanup-docker.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const PLAN = createLabExecutorV2NetworkPlan({ runId: RUN_ID });
const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const SENTINEL_LABEL = "org.desarrolloseguro.lab.sentinel";
const IDS = { fixture: "1".repeat(64), proxy: "2".repeat(64), executor: "3".repeat(64), fixtureNetwork: "a".repeat(64), browserNetwork: "b".repeat(64), sentinel: "c".repeat(64) };
const ENDPOINT = "unix:///var/run/docker.sock";

function manifest(includeExecutor = false) {
  const containers = [
    { id: IDS.fixture, name: PLAN.names.fixture, runId: RUN_ID, role: "fixture", state: "created" },
    { id: IDS.proxy, name: PLAN.names.proxy, runId: RUN_ID, role: "proxy", state: "created" },
  ];
  if (includeExecutor) containers.push({ id: IDS.executor, name: PLAN.names.executor, runId: RUN_ID, role: "public-audit-executor-v2", state: "created" });
  return {
    containers,
    networks: [
      { id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, runId: RUN_ID, role: "fixture-network", driver: "bridge", scope: "local", internal: true, containerIds: [] },
      { id: IDS.browserNetwork, name: PLAN.names.browserNetwork, runId: RUN_ID, role: "browser-network", driver: "bridge", scope: "local", internal: true, containerIds: [] },
    ],
    sentinel: { id: IDS.sentinel, name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, type: "network", driver: "bridge", scope: "local", internal: true, containerIds: [], labelValue: "preserve-until-verified", hasRunLabel: false, hasRoleLabel: false },
  };
}

function rawContainer(id, role, name = PLAN.names[role]) {
  return { Id: id, Name: `/${name}`, Config: { Labels: { [RUN_LABEL]: RUN_ID, [ROLE_LABEL]: role } }, State: { Status: "created" } };
}

function rawNetwork(id, role, name = role === "fixture-network" ? PLAN.names.fixtureNetwork : PLAN.names.browserNetwork) {
  return { Id: id, Name: name, Labels: { [RUN_LABEL]: RUN_ID, [ROLE_LABEL]: role }, Driver: "bridge", Scope: "local", Internal: true, Containers: {} };
}

function rawSentinel() {
  return { Id: IDS.sentinel, Name: `public-audit-v2-cleanup-sentinel-${RUN_ID}`, Labels: { [SENTINEL_LABEL]: "preserve-until-verified" }, Driver: "bridge", Scope: "local", Internal: true, Containers: {} };
}

function jsonLines(rows) { return rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : ""); }

function fixtureExec(options = {}) {
  const calls = [];
  const state = { removedContainers: new Set(), removedNetworks: new Set(), stoppedContainers: new Set(), runningContainers: new Set(options.runningContainerId ? [options.runningContainerId] : []) };
  const execute = (binary, args, settings, callback) => {
    calls.push({ binary, args: [...args], settings: { ...settings, env: { ...settings.env } } });
    const respond = (stdout = "", stderr = "", code = 0) => {
      if (code) {
        const error = new Error("mock process failure");
        error.code = code;
        error.stdout = stdout;
        error.stderr = stderr;
        callback(error, stdout, stderr);
      } else callback(null, stdout, stderr);
    };
    if (args[0] === "context" && args[1] === "show") return respond(options.currentContext ?? "desktop-linux\n");
    if (args[0] === "context" && args[1] === "inspect") return respond(JSON.stringify(options.contextEndpoint ?? ENDPOINT));
    if (args[0] === "version") return respond(JSON.stringify({ ApiVersion: options.apiVersion ?? "1.53" }));
    if (args[0] === "ps") {
      if (options.containerRows) return respond(options.containerRows);
      const roles = options.includeExecutor ? ["fixture", "proxy", "public-audit-executor-v2"] : ["fixture", "proxy"];
      const rows = roles.filter((role) => !state.removedContainers.has(IDS[role === "public-audit-executor-v2" ? "executor" : role]))
        .map((role) => ({ ID: IDS[role === "public-audit-executor-v2" ? "executor" : role], Names: PLAN.names[role === "public-audit-executor-v2" ? "executor" : role], Labels: `${RUN_LABEL}=${RUN_ID},${ROLE_LABEL}=${role}` }));
      return respond(jsonLines(rows));
    }
    if (args[0] === "network" && args[1] === "ls") {
      if (options.networkRows) return respond(options.networkRows);
      const rows = state.removedNetworks.size ? [] : ["fixture-network", "browser-network"].map((role) => ({ ID: role === "fixture-network" ? IDS.fixtureNetwork : IDS.browserNetwork, Name: role === "fixture-network" ? PLAN.names.fixtureNetwork : PLAN.names.browserNetwork, Labels: `${RUN_LABEL}=${RUN_ID},${ROLE_LABEL}=${role}` }));
      return respond(jsonLines(rows));
    }
    if (args[0] === "container" && args[1] === "inspect") {
      const selector = args[2];
      if (!options.includeExecutor && selector === PLAN.names.executor) return respond("[]\n", `Error response from daemon: No such container: ${selector}\n`, 1);
      const role = selector === IDS.executor || selector === PLAN.names.executor ? "public-audit-executor-v2"
        : selector === IDS.fixture || selector === PLAN.names.fixture ? "fixture" : "proxy";
      const resourceId = role === "public-audit-executor-v2" ? "executor" : role;
      const id = IDS[resourceId];
      if (state.removedContainers.has(id)) return respond("[]\n", `Error response from daemon: No such container: ${selector}\n`, 1);
      const raw = rawContainer(id, role, PLAN.names[role === "public-audit-executor-v2" ? "executor" : role]);
      if (state.stoppedContainers.has(id)) raw.State.Status = "exited";
      else if (state.runningContainers.has(id)) raw.State.Status = "running";
      return respond(JSON.stringify([raw]));
    }
    if (args[0] === "network" && args[1] === "inspect") {
      const selector = args[2];
      const role = selector === IDS.fixtureNetwork || selector === PLAN.names.fixtureNetwork ? "fixture-network" : "browser-network";
      const id = role === "fixture-network" ? IDS.fixtureNetwork : IDS.browserNetwork;
      if (state.removedNetworks.has(id)) return respond("[]\n", `Error response from daemon: network ${selector} not found\n`, 1);
      const raw = selector === IDS.sentinel ? rawSentinel() : rawNetwork(id, role);
      return respond(JSON.stringify([raw]));
    }
    if (args[0] === "container" && args[1] === "stop") { state.stoppedContainers.add(args.at(-1)); return respond(`${args.at(-1)}\n`); }
    if (args[0] === "container" && args[1] === "rm") { state.removedContainers.add(args.at(-1)); return respond(`${args.at(-1)}\n`); }
    if (args[0] === "network" && args[1] === "rm") { state.removedNetworks.add(args.at(-1)); return respond(`${args.at(-1)}\n`); }
    return respond("", "unrecognized mock command", 127);
  };
  return { execFile: execute, calls, state };
}

const factoryInput = (options = {}) => ({
  plan: PLAN,
  resources: manifest(options.includeExecutor),
  dockerEnvironment: options.environment ?? { PATH: "/usr/bin:/bin", DOCKER_CONTEXT: "desktop-linux", DOCKER_HOST: "tcp://must-be-ignored" },
  execFile: options.execFile,
});

async function adapterFor(options = {}) {
  const fixture = options.fixture ?? fixtureExec(options);
  const adapter = await createLabExecutorV2SupportCleanupDockerAdapter(factoryInput({ ...options, execFile: fixture.execFile }));
  return { adapter, fixture };
}

test("preflights explicit context without DOCKER_HOST, pins local endpoint, and emits allowlisted DTOs", async () => {
  const fixture = fixtureExec();
  const { adapter } = await adapterFor({ fixture });
  assert.deepEqual(await adapter.listRunInventory({ runId: RUN_ID, timeoutMs: 15000 }), {
    containers: [{ id: IDS.fixture, name: PLAN.names.fixture, role: "fixture" }, { id: IDS.proxy, name: PLAN.names.proxy, role: "proxy" }],
    networks: [{ id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, role: "fixture-network" }, { id: IDS.browserNetwork, name: PLAN.names.browserNetwork, role: "browser-network" }],
  });
  const c = await adapter.inspectContainer({ id: IDS.fixture, timeoutMs: 15000 });
  assert.deepEqual(c, { id: IDS.fixture, name: PLAN.names.fixture, runId: RUN_ID, role: "fixture", state: "created" });
  const n = await adapter.inspectNetwork({ id: IDS.fixtureNetwork, timeoutMs: 15000 });
  assert.deepEqual(n, { id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, runId: RUN_ID, role: "fixture-network", driver: "bridge", scope: "local", internal: true, containerIds: [] });
  const sentinel = await adapter.inspectNetwork({ id: IDS.sentinel, timeoutMs: 15000 });
  assert.deepEqual(sentinel, { id: IDS.sentinel, name: manifest().sentinel.name, type: "network", driver: "bridge", scope: "local", internal: true, containerIds: [], labelValue: "preserve-until-verified", hasRunLabel: false, hasRoleLabel: false });
  assert.deepEqual(await adapter.inspectCanonicalNames({ runId: RUN_ID, timeoutMs: 15000 }), {
    containers: {
      fixture: { absent: false, id: IDS.fixture, name: PLAN.names.fixture, resourceType: "container", runLabelMatches: true, roleLabelMatches: true, sentinelLabelMatches: false },
      proxy: { absent: false, id: IDS.proxy, name: PLAN.names.proxy, resourceType: "container", runLabelMatches: true, roleLabelMatches: true, sentinelLabelMatches: false },
      executor: { absent: true },
    },
    networks: {
      "fixture-network": { absent: false, id: IDS.fixtureNetwork, name: PLAN.names.fixtureNetwork, resourceType: "network", runLabelMatches: true, roleLabelMatches: true, sentinelLabelMatches: false },
      "browser-network": { absent: false, id: IDS.browserNetwork, name: PLAN.names.browserNetwork, resourceType: "network", runLabelMatches: true, roleLabelMatches: true, sentinelLabelMatches: false },
    },
  });
  assert.equal(JSON.stringify([c, n, sentinel]).includes("Labels"), false);

  const contextInspect = fixture.calls.find(({ args }) => args[0] === "context" && args[1] === "inspect");
  assert.equal(contextInspect.settings.env.DOCKER_HOST, undefined);
  assert.equal(contextInspect.settings.shell, false);
  for (const call of fixture.calls) {
    assert.equal(call.binary, "docker");
    assert.equal(call.settings.shell, false);
    assert.equal(call.settings.timeout, 15000);
    assert.equal(call.settings.maxBuffer, 256 * 1024);
    if (call.args[0] !== "context") {
      assert.equal(call.settings.env.DOCKER_CONTEXT, undefined);
      assert.equal(call.settings.env.DOCKER_HOST, ENDPOINT);
    }
  }
});

test("executor manifests support exact ID inspect, stop, remove, inventory and canonical absence", async () => {
  const { adapter, fixture } = await adapterFor({ includeExecutor: true, runningContainerId: IDS.executor });
  const inventory = await adapter.listRunInventory({ runId: RUN_ID, timeoutMs: 15000 });
  assert.ok(inventory.containers.some(({ id, role }) => id === IDS.executor && role === "public-audit-executor-v2"));
  assert.deepEqual(await adapter.inspectContainer({ id: IDS.executor, timeoutMs: 15000 }), {
    id: IDS.executor, name: PLAN.names.executor, runId: RUN_ID, role: "public-audit-executor-v2", state: "running",
  });
  await adapter.stopContainer({ id: IDS.executor, stopSeconds: 3, timeoutMs: 15000 });
  await adapter.removeContainer({ id: IDS.executor, force: false, timeoutMs: 15000 });
  assert.deepEqual(fixture.calls.filter(({ args }) => args[0] === "container" && ["stop", "rm"].includes(args[1])).map(({ args }) => args), [
    ["container", "stop", "--time", "3", IDS.executor], ["container", "rm", IDS.executor],
  ]);
  const names = await adapter.inspectCanonicalNames({ runId: RUN_ID, timeoutMs: 15000 });
  assert.deepEqual(names.containers.executor, { absent: true });
});

test("partial executor manifest is accepted while unowned role/ID is rejected", async () => {
  const partial = manifest(true);
  partial.containers = partial.containers.filter(({ role }) => role === "public-audit-executor-v2");
  const fixture = fixtureExec({ includeExecutor: true });
  const adapter = await createLabExecutorV2SupportCleanupDockerAdapter({ ...factoryInput({ includeExecutor: true }), resources: partial, execFile: fixture.execFile });
  assert.deepEqual((await adapter.inspectContainer({ id: IDS.executor, timeoutMs: 15000 })).role, "public-audit-executor-v2");
  const invalid = { ...partial, containers: [{ ...partial.containers[0], id: "9".repeat(64), role: "foreign" }] };
  await assert.rejects(createLabExecutorV2SupportCleanupDockerAdapter({ ...factoryInput({ includeExecutor: true }), resources: invalid, execFile: fixture.execFile }),
    { message: "support_cleanup_docker_manifest_invalid" });
});

test("canonical names are inspected exactly and only exact not-found replies count as absent", async () => {
  const { adapter, fixture } = await adapterFor();
  for (const id of [IDS.fixture, IDS.proxy]) fixture.state.removedContainers.add(id);
  for (const id of [IDS.fixtureNetwork, IDS.browserNetwork]) fixture.state.removedNetworks.add(id);
  assert.deepEqual(await adapter.inspectCanonicalNames({ runId: RUN_ID, timeoutMs: 15000 }), {
    containers: { fixture: { absent: true }, proxy: { absent: true }, executor: { absent: true } },
    networks: { "fixture-network": { absent: true }, "browser-network": { absent: true } },
  });
  const nameCalls = fixture.calls.filter(({ args }) => args[1] === "inspect" && [PLAN.names.fixture, PLAN.names.proxy, PLAN.names.executor, PLAN.names.fixtureNetwork, PLAN.names.browserNetwork].includes(args[2]));
  assert.deepEqual(nameCalls.map(({ args }) => args), [
    ["container", "inspect", PLAN.names.fixture],
    ["container", "inspect", PLAN.names.proxy],
    ["container", "inspect", PLAN.names.executor],
    ["network", "inspect", PLAN.names.fixtureNetwork],
    ["network", "inspect", PLAN.names.browserNetwork],
  ]);
  assert.ok(nameCalls.every(({ settings }) => settings.shell === false));
});

test("canonical name inspection rejects malformed identity and non-not-found daemon errors", async (t) => {
  await t.test("returned name mismatch", async () => {
    const fixture = fixtureExec();
    const original = fixture.execFile;
    const execFile = (binary, args, settings, callback) => {
      if (args[0] === "container" && args[1] === "inspect" && args[2] === PLAN.names.fixture) {
        callback(null, JSON.stringify([rawContainer(IDS.fixture, "fixture", "other-name")]), "");
      } else original(binary, args, settings, callback);
    };
    const { adapter } = await adapterFor({ fixture: { ...fixture, execFile } });
    await assert.rejects(adapter.inspectCanonicalNames({ runId: RUN_ID, timeoutMs: 15000 }), { message: "support_cleanup_docker_canonical_names_invalid" });
  });

  await t.test("arbitrary error does not count as absent", async () => {
    const fixture = fixtureExec();
    const original = fixture.execFile;
    const execFile = (binary, args, settings, callback) => {
      if (args[0] === "container" && args[1] === "inspect" && args[2] === PLAN.names.fixture) {
        const error = new Error("hidden raw detail");
        error.code = 1;
        error.stdout = "[]\n";
        error.stderr = "permission denied\n";
        callback(error, error.stdout, error.stderr);
      } else original(binary, args, settings, callback);
    };
    const { adapter } = await adapterFor({ fixture: { ...fixture, execFile } });
    await assert.rejects(adapter.inspectCanonicalNames({ runId: RUN_ID, timeoutMs: 15000 }), { message: "support_cleanup_docker_canonical_names_invalid" });
  });
});

test("canonical resources with absent or incorrect ownership labels are always reported present", async () => {
  const fixture = fixtureExec();
  const original = fixture.execFile;
  const execFile = (binary, args, settings, callback) => {
    if (args[0] === "container" && args[1] === "inspect" && args[2] === PLAN.names.fixture) {
      const raw = rawContainer(IDS.fixture, "fixture");
      raw.Config.Labels = {};
      return callback(null, JSON.stringify([raw]), "");
    }
    if (args[0] === "network" && args[1] === "inspect" && args[2] === PLAN.names.fixtureNetwork) {
      const raw = rawNetwork(IDS.fixtureNetwork, "fixture-network");
      raw.Labels[RUN_LABEL] = "different-run";
      return callback(null, JSON.stringify([raw]), "");
    }
    return original(binary, args, settings, callback);
  };
  const { adapter } = await adapterFor({ fixture: { ...fixture, execFile } });
  const observed = await adapter.inspectCanonicalNames({ runId: RUN_ID, timeoutMs: 15000 });
  assert.deepEqual(observed.containers.fixture, {
    absent: false,
    id: IDS.fixture,
    name: PLAN.names.fixture,
    resourceType: "container",
    runLabelMatches: false,
    roleLabelMatches: false,
    sentinelLabelMatches: false,
  });
  assert.deepEqual(observed.networks["fixture-network"], {
    absent: false,
    id: IDS.fixtureNetwork,
    name: PLAN.names.fixtureNetwork,
    resourceType: "network",
    runLabelMatches: false,
    roleLabelMatches: true,
    sentinelLabelMatches: false,
  });
});

test("resolves DOCKER_HOST directly and validates Engine API before exposing operations", async () => {
  const fixture = fixtureExec();
  const { adapter } = await adapterFor({ fixture, environment: { PATH: "/usr/bin:/bin", DOCKER_HOST: ENDPOINT, DOCKER_API_VERSION: "1.52", OPENAI_API_KEY: "secret-key" } });
  assert.equal(typeof adapter.removeContainer, "function");
  assert.ok(fixture.calls.some(({ args }) => args[0] === "version"));
  assert.ok(!fixture.calls.some(({ args }) => args[0] === "context"));
  assert.equal(fixture.calls.find(({ args }) => args[0] === "version").settings.env.DOCKER_API_VERSION, "1.52");
  assert.equal(fixture.calls.every(({ settings }) => settings.env.OPENAI_API_KEY === undefined && settings.env.LC_ALL === "C"), true);
});

test("reuses a supplied pinned Docker client without resolving context or rechecking Engine version", async () => {
  const calls = [];
  const dockerClient = Object.freeze({
    run: async (args, options) => {
      calls.push({ args: [...args], options });
      if (args[0] === "container" && args[1] === "inspect") return { stdout: JSON.stringify([rawContainer(IDS.fixture, "fixture")]), stderr: "" };
      throw new Error("unexpected command");
    },
  });
  let execFileCalls = 0;
  const adapter = await createLabExecutorV2SupportCleanupDockerAdapter({
    ...factoryInput({ execFile: () => { execFileCalls += 1; } }),
    dockerClient,
  });
  assert.equal(calls.length, 0, "adapter construction does not re-resolve or preflight the pinned client");
  assert.equal(execFileCalls, 0);
  assert.deepEqual(await adapter.inspectContainer({ id: IDS.fixture, timeoutMs: 15000 }), {
    id: IDS.fixture, name: PLAN.names.fixture, runId: RUN_ID, role: "fixture", state: "created",
  });
  assert.deepEqual(calls, [{ args: ["container", "inspect", IDS.fixture], options: undefined }]);
  assert.equal(calls.some(({ args }) => args[0] === "context" || args[0] === "version"), false);
});

test("rejects an invalid supplied pinned Docker client before exposing the adapter", async () => {
  let execFileCalls = 0;
  await assert.rejects(createLabExecutorV2SupportCleanupDockerAdapter({
    ...factoryInput({ execFile: () => { execFileCalls += 1; } }),
    dockerClient: { run: "not a function" },
  }), { message: "support_cleanup_docker_executor_invalid" });
  assert.equal(execFileCalls, 0);
});

test("uses the current context when neither DOCKER_CONTEXT nor DOCKER_HOST is set", async () => {
  const fixture = fixtureExec();
  await adapterFor({ fixture, environment: { PATH: "/usr/bin:/bin" } });
  assert.ok(fixture.calls.some(({ args }) => args[0] === "context" && args[1] === "show"));
  assert.ok(fixture.calls.some(({ args }) => args[0] === "context" && args[1] === "inspect"));
});

test("rejects remote endpoints, unsupported API, invalid contexts, and a bad manifest before mutation", async () => {
  await assert.rejects(adapterFor({ contextEndpoint: "tcp://127.0.0.1:2375" }), { message: "support_cleanup_docker_endpoint_invalid" });
  await assert.rejects(adapterFor({ apiVersion: "1.50" }), { message: "support_cleanup_docker_api_unsupported" });
  await assert.rejects(adapterFor({ environment: { PATH: "/bin", DOCKER_CONTEXT: "--help" } }), { message: "support_cleanup_docker_context_invalid" });
  const fixture = fixtureExec();
  await assert.rejects(createLabExecutorV2SupportCleanupDockerAdapter({ ...factoryInput({ execFile: fixture.execFile }), resources: { ...manifest(), containers: [{ ...manifest().containers[0], id: "short" }] } }), { message: "support_cleanup_docker_manifest_invalid" });
  const duplicated = manifest();
  duplicated.networks[0].id = duplicated.containers[0].id;
  await assert.rejects(createLabExecutorV2SupportCleanupDockerAdapter({ ...factoryInput({ execFile: fixture.execFile }), resources: duplicated }), { message: "support_cleanup_docker_manifest_invalid" });
  assert.equal(fixture.calls.length, 0);
});

test("enumerates all container states with exact label filters and inspects IDs, enforcing row limits", async () => {
  const fixture = fixtureExec();
  const { adapter } = await adapterFor({ fixture });
  await adapter.listRunInventory({ runId: RUN_ID, timeoutMs: 15000 });
  const ps = fixture.calls.find(({ args }) => args[0] === "ps");
  assert.deepEqual(ps.args.slice(0, 3), ["ps", "--all", "--no-trunc"]);
  assert.ok(ps.args.includes(`label=${RUN_LABEL}=${RUN_ID}`));
  assert.ok(fixture.calls.some(({ args }) => args[0] === "container" && args[1] === "inspect" && args[2] === IDS.fixture));
  const tooMany = fixtureExec({ containerRows: jsonLines(Array.from({ length: 5 }, (_, i) => ({ ID: `${i}`.repeat(64), Names: `n${i}`, Labels: `${RUN_LABEL}=${RUN_ID},${ROLE_LABEL}=fixture` }))) });
  const limited = await adapterFor({ fixture: tooMany });
  await assert.rejects(limited.adapter.listRunInventory({ runId: RUN_ID, timeoutMs: 15000 }), { message: "support_cleanup_docker_inventory_invalid" });

  const drift = fixtureExec();
  const driftExec = (binary, args, settings, callback) => {
    if (args[0] === "container" && args[1] === "inspect") callback(null, JSON.stringify([rawContainer(args[2], "fixture", "drifted-name")]), "");
    else drift.execFile(binary, args, settings, callback);
  };
  const driftAdapter = await createLabExecutorV2SupportCleanupDockerAdapter(factoryInput({ execFile: driftExec }));
  await assert.rejects(driftAdapter.listRunInventory({ runId: RUN_ID, timeoutMs: 15000 }), { message: "support_cleanup_docker_inventory_invalid" });
});

test("returns exact absence only for allowlisted no-such messages and sanitizes other failures", async () => {
  const fixture = fixtureExec();
  const absenceExec = (binary, args, options, callback) => {
    if (args[0] === "container" && args[1] === "inspect") {
      const id = args[2];
      callback(Object.assign(new Error("untrusted raw diagnostic"), { code: 1, stdout: "[]\n", stderr: `Error response from daemon: No such container: ${id}\n` }), "[]\n", `Error response from daemon: No such container: ${id}\n`);
    } else fixture.execFile(binary, args, options, callback);
  };
  const { adapter } = await adapterFor({ fixture: { ...fixture, execFile: absenceExec } });
  // Unknown IDs may be inspected read-only; only exact full-ID absence diagnostics map to `absent`.
  assert.deepEqual(await adapter.inspectContainer({ id: "d".repeat(64), timeoutMs: 15000 }), { absent: true });

  const injected = fixtureExec();
  for (const suffix of [" trailing", "\r\n", "\n\n"]) {
    const stderr = `Error response from daemon: No such container: ${IDS.fixture}${suffix}`;
    const execWithSuffix = (binary, args, settings, callback) => {
      if (args[0] === "container" && args[1] === "inspect") callback(Object.assign(new Error("secret stderr"), { code: 1, stdout: "[]\n", stderr }), "[]\n", stderr);
      else injected.execFile(binary, args, settings, callback);
    };
    const rejected = await createLabExecutorV2SupportCleanupDockerAdapter(factoryInput({ execFile: execWithSuffix }));
    await assert.rejects(rejected.inspectContainer({ id: IDS.fixture, timeoutMs: 15000 }), { message: "support_cleanup_docker_container_inspect_failed" });
  }

  const unprefixedExec = (binary, args, settings, callback) => {
    if (args[0] === "container" && args[1] === "inspect") callback(Object.assign(new Error("unprefixed"), { code: 1, stdout: "[]\n", stderr: `No such container: ${args[2]}\n` }), "[]\n", `No such container: ${args[2]}\n`);
    else injected.execFile(binary, args, settings, callback);
  };
  const unprefixed = await createLabExecutorV2SupportCleanupDockerAdapter(factoryInput({ execFile: unprefixedExec }));
  await assert.rejects(unprefixed.inspectContainer({ id: IDS.fixture, timeoutMs: 15000 }), { message: "support_cleanup_docker_container_inspect_failed" });
});

test("reinspects ownership immediately before stop and remove, and never uses force", async () => {
  const fixture = fixtureExec({ runningContainerId: IDS.proxy });
  const { adapter } = await adapterFor({ fixture });
  await adapter.stopContainer({ id: IDS.proxy, stopSeconds: 3, timeoutMs: 15000 });
  await adapter.removeContainer({ id: IDS.proxy, force: false, timeoutMs: 15000 });
  const stop = fixture.calls.find(({ args }) => args[0] === "container" && args[1] === "stop");
  const remove = fixture.calls.find(({ args }) => args[0] === "container" && args[1] === "rm");
  assert.deepEqual(stop.args, ["container", "stop", "--time", "3", IDS.proxy]);
  assert.deepEqual(remove.args, ["container", "rm", IDS.proxy]);
  assert.ok(!remove.args.includes("--force"));
  assert.ok(fixture.calls.findIndex(({ args }) => args[0] === "container" && args[1] === "inspect") < fixture.calls.indexOf(stop));
});

test("manifest IDs, identity drift, unknown states, endpointed networks, and sentinel drift prevent mutation", async () => {
  const fixture = fixtureExec();
  const { adapter } = await adapterFor({ fixture });
  await assert.rejects(adapter.removeContainer({ id: "e".repeat(64), force: false, timeoutMs: 15000 }), { message: "support_cleanup_docker_container_id_invalid" });
  await assert.rejects(adapter.removeNetwork({ id: "f".repeat(64), timeoutMs: 15000 }), { message: "support_cleanup_docker_network_id_invalid" });

  const drift = fixtureExec();
  const driftExec = (binary, args, settings, callback) => {
    if (args[0] === "container" && args[1] === "inspect") {
      const raw = rawContainer(args[2], "fixture", "other-name");
      callback(null, JSON.stringify([raw]), "");
    } else drift.execFile(binary, args, settings, callback);
  };
  const driftAdapter = await createLabExecutorV2SupportCleanupDockerAdapter(factoryInput({ execFile: driftExec }));
  await assert.rejects(driftAdapter.removeContainer({ id: IDS.fixture, force: false, timeoutMs: 15000 }), { message: "support_cleanup_docker_container_identity_invalid" });
  assert.ok(!drift.calls.some(({ args }) => args[0] === "container" && args[1] === "rm"));

  const endpointFixture = fixtureExec();
  const endpointExec = (binary, args, settings, callback) => {
    if (args[0] === "network" && args[1] === "inspect") {
      const raw = rawNetwork(args[2], "browser-network");
      raw.Containers = { [IDS.proxy]: { Name: PLAN.names.proxy } };
      callback(null, JSON.stringify([raw]), "");
    } else endpointFixture.execFile(binary, args, settings, callback);
  };
  const endpointAdapter = await createLabExecutorV2SupportCleanupDockerAdapter(factoryInput({ execFile: endpointExec }));
  await assert.rejects(endpointAdapter.removeNetwork({ id: IDS.browserNetwork, timeoutMs: 15000 }), { message: "support_cleanup_docker_network_identity_invalid" });
  assert.ok(!endpointFixture.calls.some(({ args }) => args[0] === "network" && args[1] === "rm"));

  const sentinelFixture = fixtureExec();
  const sentinelExec = (binary, args, settings, callback) => {
    if (args[0] === "network" && args[1] === "inspect" && args[2] === IDS.sentinel) {
      const raw = rawSentinel();
      raw.Labels[ROLE_LABEL] = "proxy";
      callback(null, JSON.stringify([raw]), "");
    } else sentinelFixture.execFile(binary, args, settings, callback);
  };
  const sentinelAdapter = await createLabExecutorV2SupportCleanupDockerAdapter(factoryInput({ execFile: sentinelExec }));
  await assert.rejects(sentinelAdapter.removeNetwork({ id: IDS.sentinel, timeoutMs: 15000 }), { message: "support_cleanup_docker_sentinel_identity_invalid" });
  assert.ok(!sentinelFixture.calls.some(({ args }) => args[0] === "network" && args[1] === "rm"));
});

test("only an explicit empty Containers object proves an empty network or sentinel", async (t) => {
  for (const [kind, value] of [["normal", null], ["normal", undefined], ["sentinel", null], ["sentinel", undefined]]) {
    await t.test(`${kind} Containers=${String(value)}`, async () => {
      const fixture = fixtureExec();
      const execFile = (binary, args, settings, callback) => {
        if (args[0] === "network" && args[1] === "inspect") {
          const sentinel = args[2] === IDS.sentinel;
          const raw = sentinel ? rawSentinel() : rawNetwork(args[2], "fixture-network");
          if (value === undefined) delete raw.Containers;
          else raw.Containers = value;
          callback(null, JSON.stringify([raw]), "");
        } else fixture.execFile(binary, args, settings, callback);
      };
      const adapter = await createLabExecutorV2SupportCleanupDockerAdapter(factoryInput({ execFile }));
      if (kind === "sentinel") {
        await assert.rejects(adapter.removeNetwork({ id: IDS.sentinel, timeoutMs: 15000 }), { message: "support_cleanup_docker_network_identity_invalid" });
      } else {
        await assert.rejects(adapter.removeNetwork({ id: IDS.fixtureNetwork, timeoutMs: 15000 }), { message: "support_cleanup_docker_network_identity_invalid" });
      }
      assert.ok(!fixture.calls.some(({ args }) => args[0] === "network" && args[1] === "rm"));
    });
  }
});
