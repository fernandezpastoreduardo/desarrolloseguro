import assert from "node:assert/strict";
import test from "node:test";
import { buildLabExecutorV2Image, removeLabExecutorV2Image } from "./lab-executor-v2-image-builder.mjs";
import { LAB_EXECUTOR_V2_BASE_IMAGE } from "./lab-executor-v2-image-context.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const IMAGE = `desarrolloseguro-public-audit-executor-v2:${RUN_ID}`;
const REPO_DIGEST = LAB_EXECUTOR_V2_BASE_IMAGE.replace(/:[^/@]+@/u, "@");
const IMAGE_ID = `sha256:${"b".repeat(64)}`;
const IIDFILE_PATH = `/tmp/ds-executor-v2-${RUN_ID}/image.iid`;

function makeIidFile() {
  return { path: IIDFILE_PATH, contents: "", destroyed: false };
}

function createHarness(options = {}) {
  const iidFile = makeIidFile();
  const docker = fakeDocker({ ...options, iidFile });
  const counters = { contextCreated: 0, contextDestroyed: 0, iidCreated: 0 };
  const run = (overrides = {}) => buildLabExecutorV2Image({
    runId: RUN_ID,
    createContext: async () => {
      counters.contextCreated += 1;
      return {
        root: "/tmp/ds-v2-context-test",
        dockerfilePath: "/tmp/ds-v2-context-test/Dockerfile.executor-v2",
        destroy: async () => {
          counters.contextDestroyed += 1;
          if (options.contextDestroyError) throw new Error("context cleanup failed");
        },
      };
    },
    createIidFile: async () => {
      counters.iidCreated += 1;
      return {
        path: iidFile.path,
        read: async () => iidFile.contents,
        destroy: async () => { iidFile.destroyed = true; },
      };
    },
    executeDocker: docker.executeDocker,
    dockerEnvironment: {},
    ...overrides,
  });
  return { run, iidFile, docker, counters };
}

function fakeDocker({
  contextEndpointOutput = JSON.stringify("unix:///var/run/docker.sock"),
  serverOutput = JSON.stringify({ ApiVersion: "1.56", Version: "29.8.2" }),
  inspectOutput = `["${REPO_DIGEST}"]`,
  buildError,
  onBuild,
  tagInitiallyExists = false,
  onContextShow,
  metadataRunId = RUN_ID,
  metadataId = IMAGE_ID,
  repoTags = [IMAGE],
  buildImageId = IMAGE_ID,
  writeIid = true,
  iidFile,
} = {}) {
  const calls = [];
  let built = false;
  let removed = false;
  const executeDocker = async (args, callOptions) => {
    calls.push({ args, options: callOptions });
    if (args[0] === "context" && args[1] === "show") { onContextShow?.(); return { stdout: "desktop-linux\n" }; }
    if (args[0] === "context" && args[1] === "inspect") return { stdout: contextEndpointOutput };
    if (args[0] === "version" && args[1] === "--format={{json .Server}}") return { stdout: serverOutput };
    if (args[0] === "image" && args[1] === "inspect" && args.at(-1) === LAB_EXECUTOR_V2_BASE_IMAGE) return { stdout: inspectOutput };
    if (args[0] === "image" && args[1] === "ls" && args.includes(`reference=${IMAGE}`)) {
      return { stdout: (tagInitiallyExists && !built) || (built && !removed) ? IMAGE_ID : "" };
    }
    if (args[0] === "image" && args[1] === "inspect" && args.at(-1) === IMAGE_ID) {
      return { stdout: JSON.stringify({
        Id: metadataId,
        RepoTags: repoTags,
        Config: { Labels: { "org.desarrolloseguro.lab.run": metadataRunId, "org.desarrolloseguro.lab.role": "image-v2" } },
      }) };
    }
    if (args[0] === "image" && args[1] === "rm") { removed = true; return { stdout: IMAGE_ID }; }
    if (args[0] === "build") {
      built = true;
      if (writeIid) iidFile.contents = buildImageId;
      onBuild?.();
      if (buildError) throw buildError;
      return { stdout: "" };
    }
    throw new Error("unexpected_docker_command");
  };
  return { calls, executeDocker };
}

function imageCleanupDocker({ tagId = IMAGE_ID, metadataRunId = RUN_ID, repoTags = [IMAGE] } = {}) {
  const calls = [];
  let removed = false;
  const executeDocker = async (args, options) => {
    calls.push({ args, options });
    if (args[0] === "context" && args[1] === "show") return { stdout: "desktop-linux\n" };
    if (args[0] === "context" && args[1] === "inspect") return { stdout: JSON.stringify("unix:///var/run/docker.sock") };
    if (args[0] === "version" && args[1] === "--format={{json .Server}}") return { stdout: JSON.stringify({ ApiVersion: "1.56" }) };
    if (args[0] === "image" && args[1] === "ls" && args.includes(`reference=${IMAGE}`)) return { stdout: removed ? "" : tagId };
    if (args[0] === "image" && args[1] === "ls" && args.includes(`id=${IMAGE_ID}`)) return { stdout: removed ? "" : IMAGE_ID };
    if (args[0] === "image" && args[1] === "inspect" && args.at(-1) === IMAGE_ID) return { stdout: JSON.stringify({
      Id: IMAGE_ID, RepoTags: repoTags,
      Config: { Labels: { "org.desarrolloseguro.lab.run": metadataRunId, "org.desarrolloseguro.lab.role": "image-v2" } },
    }) };
    if (args[0] === "image" && args[1] === "rm") { removed = true; return { stdout: IMAGE_ID }; }
    throw new Error("unexpected_cleanup_docker_command");
  };
  return { calls, executeDocker };
}

test("removes a run image only after exact ownership and absence verification", async () => {
  const docker = imageCleanupDocker();
  const result = await removeLabExecutorV2Image({ runId: RUN_ID, imageId: IMAGE_ID, executeDocker: docker.executeDocker, dockerEnvironment: { PATH: "/bin", OPENAI_API_KEY: "secret-not-forwarded" } });

  assert.deepEqual(result, { removed: true, absent: true });
  assert.deepEqual(docker.calls.filter(({ args }) => args[0] === "image" && args[1] === "rm").map(({ args }) => args), [
    ["image", "rm", "--no-prune", IMAGE_ID],
  ]);
  assert.equal(docker.calls.every(({ options }) => options.env.OPENAI_API_KEY === undefined), true);
  assert.equal(docker.calls.some(({ args }) => args[0] === "image" && args[1] === "ls" && args.includes(`id=${IMAGE_ID}`)), true);
});

test("refuses image cleanup when tag, immutable ID or run labels do not match", async () => {
  for (const overrides of [
    { tagId: `sha256:${"c".repeat(64)}` },
    { metadataRunId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
    { repoTags: [`${IMAGE}:other`] },
  ]) {
    const docker = imageCleanupDocker(overrides);
    await assert.rejects(removeLabExecutorV2Image({ runId: RUN_ID, imageId: IMAGE_ID, executeDocker: docker.executeDocker, dockerEnvironment: {} }),
      /executor_v2_image_cleanup_(?:identity|ownership)_invalid/u);
    assert.equal(docker.calls.some(({ args }) => args[1] === "rm"), false);
  }
});

test("refuses to build unless the exact pinned base digest is already local", async () => {
  const harness = createHarness({ inspectOutput: "[]" });
  await assert.rejects(harness.run(), /executor_v2_base_image_missing/u);
  assert.equal(harness.docker.calls.length, 4);
  assert.deepEqual(harness.docker.calls[0].args, ["context", "show"]);
  assert.equal(harness.docker.calls[1].args[0], "context");
  assert.deepEqual(harness.docker.calls[2].args, ["version", "--format={{json .Server}}"]);
  assert.equal(harness.docker.calls[3].args[0], "image");
  assert.equal(harness.counters.contextCreated, 0);
  assert.equal(harness.counters.iidCreated, 0);
});

test("preflights only Server ApiVersion before inspecting base or preparing a context", async () => {
  const harness = createHarness({ serverOutput: JSON.stringify({ ApiVersion: "1.56", Version: "29.8.2", Platform: { Name: "ignored" } }) });
  await harness.run();
  assert.deepEqual(harness.docker.calls[0].args, ["context", "show"]);
  assert.equal(harness.docker.calls[1].args[0], "context");
  assert.deepEqual(harness.docker.calls[2].args, ["version", "--format={{json .Server}}"]);
  assert.equal(harness.docker.calls[3].args[0], "image");
  assert.ok(harness.docker.calls.findIndex(({ args }) => args[0] === "version") < harness.docker.calls.findIndex(({ args }) => args[0] === "build"));
});

test("rejects unsupported or malformed Server ApiVersion before any image inspection or mutation", async () => {
  for (const [serverOutput, errorCode] of [
    [JSON.stringify({ ApiVersion: "1.50" }), "executor_v2_engine_api_unsupported"],
    [JSON.stringify({ ApiVersion: "1.56.0" }), "executor_v2_engine_api_invalid"],
    ["not-json", "executor_v2_engine_api_invalid"],
  ]) {
    const harness = createHarness({ serverOutput });
    await assert.rejects(harness.run(), new RegExp(errorCode, "u"));
    assert.equal(harness.docker.calls.length, 3);
    assert.deepEqual(harness.docker.calls[0].args, ["context", "show"]);
    assert.equal(harness.docker.calls[1].args[0], "context");
    assert.deepEqual(harness.docker.calls[2].args, ["version", "--format={{json .Server}}"]);
    assert.equal(harness.counters.contextCreated, 0);
    assert.equal(harness.counters.iidCreated, 0);
    assert.equal(harness.docker.calls.some(({ args }) => args[0] === "image" || args[0] === "build" || args[1] === "rm"), false);
  }
});

test("rejects remote DOCKER_HOST endpoints before invoking Docker", async () => {
  for (const DOCKER_HOST of ["tcp://docker.example.net:2376", "ssh://builder@example.net"]) {
    const harness = createHarness();
    await assert.rejects(harness.run({ dockerEnvironment: { DOCKER_HOST } }), /executor_v2_docker_endpoint_not_local/u);
    assert.equal(harness.docker.calls.length, 0);
    assert.equal(harness.counters.contextCreated, 0);
  }
});

test("accepts a local DOCKER_HOST endpoint without context inspection", async () => {
  const harness = createHarness();
  const endpoint = "unix:///var/run/docker.sock";
  await harness.run({ dockerEnvironment: { DOCKER_HOST: endpoint, DOCKER_CONTEXT: undefined } });
  assert.deepEqual(harness.docker.calls[0].args, ["version", "--format={{json .Server}}"]);
  for (const { options } of harness.docker.calls) {
    assert.equal(options.env.DOCKER_HOST, endpoint);
    assert.equal(Object.hasOwn(options.env, "DOCKER_CONTEXT"), false);
  }
});

test("resolves DOCKER_CONTEXT metadata and rejects remote context endpoints before Engine inspection", async () => {
  const harness = createHarness({ contextEndpointOutput: JSON.stringify("ssh://builder@example.net") });
  await assert.rejects(harness.run({ dockerEnvironment: { DOCKER_CONTEXT: "remote-lab" } }), /executor_v2_docker_endpoint_not_local/u);
  assert.deepEqual(harness.docker.calls.map(({ args }) => args), [
    ["context", "inspect", "remote-lab", "--format", "{{json .Endpoints.docker.Host}}"],
  ]);
  assert.equal(harness.counters.contextCreated, 0);
});

test("effective local DOCKER_CONTEXT takes precedence over DOCKER_HOST", async () => {
  const harness = createHarness();
  await harness.run({ dockerEnvironment: { DOCKER_CONTEXT: "desktop-linux", DOCKER_HOST: "tcp://ignored.example.net:2376" } });
  assert.deepEqual(harness.docker.calls[0].args, [
    "context", "inspect", "desktop-linux", "--format", "{{json .Endpoints.docker.Host}}",
  ]);
  assert.deepEqual(harness.docker.calls[1].args, ["version", "--format={{json .Server}}"]);
});

test("rejects context names that could inject Docker options before invocation", async () => {
  const harness = createHarness();
  await assert.rejects(harness.run({ dockerEnvironment: { DOCKER_CONTEXT: "--help" } }), /executor_v2_docker_context_invalid/u);
  assert.equal(harness.docker.calls.length, 0);
});

test("rejects unsupported or malformed DOCKER_API_VERSION before executing Docker", async () => {
  for (const DOCKER_API_VERSION of ["1.50", "1.56.0", "v1.56", ""]) {
    const harness = createHarness();
    const errorCode = DOCKER_API_VERSION === "1.56.0" || DOCKER_API_VERSION === "v1.56" || DOCKER_API_VERSION === ""
      ? "executor_v2_engine_api_invalid"
      : "executor_v2_engine_api_unsupported";
    await assert.rejects(harness.run({ dockerEnvironment: { DOCKER_API_VERSION } }), new RegExp(errorCode, "u"));
    assert.equal(harness.docker.calls.length, 0);
    assert.equal(harness.counters.contextCreated, 0);
    assert.equal(harness.counters.iidCreated, 0);
  }
});

test("accepts a supported DOCKER_API_VERSION override against the Server API", async () => {
  const harness = createHarness();
  await harness.run({ dockerEnvironment: { DOCKER_API_VERSION: "1.51" } });
  assert.deepEqual(harness.docker.calls[0].args, ["context", "show"]);
  assert.equal(harness.docker.calls[1].args[0], "context");
  assert.deepEqual(harness.docker.calls[2].args, ["version", "--format={{json .Server}}"]);
  assert.equal(harness.counters.contextCreated, 1);
});

test("pins every daemon-capable Docker call to the inspected local endpoint", async () => {
  const dockerEnvironment = Object.freeze({
    DOCKER_CONTEXT: "desktop-linux",
    DOCKER_HOST: "tcp://ignored.example.net:2376",
    DOCKER_API_VERSION: "1.51",
  });
  const harness = createHarness();
  await harness.run({ dockerEnvironment });
  const [contextInspection, ...engineCalls] = harness.docker.calls;
  assert.deepEqual(contextInspection.args, [
    "context", "inspect", "desktop-linux", "--format", "{{json .Endpoints.docker.Host}}",
  ]);
  assert.equal(Object.hasOwn(contextInspection.options.env, "DOCKER_HOST"), false);
  assert.ok(engineCalls.length > 0);
  for (const { options } of engineCalls) {
    assert.equal(options.env.DOCKER_HOST, "unix:///var/run/docker.sock");
    assert.equal(Object.hasOwn(options.env, "DOCKER_CONTEXT"), false);
    assert.equal(options.env.DOCKER_API_VERSION, "1.51");
    assert.equal(Object.isFrozen(options.env), true);
  }
});

test("builds with pull disabled, unique iidfile and run-owned labels; verifies the iid and destroys temporary files", async () => {
  const harness = createHarness();
  const result = await harness.run();
  const buildCall = harness.docker.calls.find((call) => call.args[0] === "build");
  assert.equal(result.image, IMAGE);
  assert.equal(result.imageId, IMAGE_ID);
  assert.deepEqual(buildCall.args, [
    "build", "--quiet", "--pull=false", "--iidfile", IIDFILE_PATH,
    "--tag", IMAGE,
    "--label", `org.desarrolloseguro.lab.run=${RUN_ID}`,
    "--label", "org.desarrolloseguro.lab.role=image-v2",
    "--file", "/tmp/ds-v2-context-test/Dockerfile.executor-v2", "/tmp/ds-v2-context-test",
  ]);
  assert.equal(harness.docker.calls.some((call) => call.args[0] === "image" && call.args[1] === "inspect" && call.args.at(-1) === IMAGE_ID), true);
  assert.equal(harness.counters.contextDestroyed, 1);
  assert.equal(harness.iidFile.destroyed, true);
});

test("does not build or delete a pre-existing run tag", async () => {
  const harness = createHarness({ tagInitiallyExists: true });
  await assert.rejects(harness.run(), /executor_v2_image_tag_preexisting/u);
  assert.equal(harness.counters.contextCreated, 0);
  assert.equal(harness.counters.iidCreated, 0);
  assert.equal(harness.docker.calls.some((call) => call.args[0] === "build" || call.args[1] === "rm"), false);
});

test("does not remove an image whose exact run ownership cannot be proven", async () => {
  const harness = createHarness({ metadataRunId: "another-run" });
  await assert.rejects(harness.run(), /executor_v2_image_cleanup_failed/u);
  assert.equal(harness.docker.calls.some((call) => call.args[1] === "rm"), false);
  assert.equal(harness.iidFile.destroyed, true);
});

test("requires RepoTags to contain exactly the run-owned tag before image removal", async () => {
  const harness = createHarness({ repoTags: [IMAGE, "shared:latest"] });
  await assert.rejects(harness.run(), /executor_v2_image_cleanup_failed/u);
  assert.equal(harness.docker.calls.some((call) => call.args[1] === "rm"), false);
  assert.equal(harness.iidFile.destroyed, true);
});

test("does not delete a partial build when Docker fails before writing an iidfile", async () => {
  const harness = createHarness({ buildError: new Error("build failed"), writeIid: false });
  await assert.rejects(harness.run(), /executor_v2_image_cleanup_failed/u);
  assert.equal(harness.docker.calls.some((call) => call.args[1] === "rm"), false);
  assert.equal(harness.counters.contextDestroyed, 1);
  assert.equal(harness.iidFile.destroyed, true);
});

test("does not delete an aborted partial build without a verified iidfile", async () => {
  const controller = new globalThis.AbortController();
  const harness = createHarness({ buildError: new Error("aborted"), onBuild: () => controller.abort(), writeIid: false });
  await assert.rejects(harness.run({ signal: controller.signal }), /executor_v2_image_cleanup_failed/u);
  assert.equal(harness.docker.calls.some((call) => call.args[1] === "rm"), false);
  assert.equal(harness.counters.contextDestroyed, 1);
  assert.equal(harness.iidFile.destroyed, true);
});

test("removes a fully verified image after abort arrives once build completed", async () => {
  const controller = new globalThis.AbortController();
  const harness = createHarness({ onBuild: () => controller.abort() });
  await assert.rejects(harness.run({ signal: controller.signal }), /executor_v2_image_build_aborted/u);
  assert.equal(harness.docker.calls.some((call) => call.args[1] === "rm" && call.args.at(-1) === IMAGE_ID), true);
  assert.equal(harness.docker.calls.filter((call) => call.args[1] === "ls").at(-1).args.at(-1), `reference=${IMAGE}`);
  assert.equal(harness.iidFile.destroyed, true);
});

test("removes a verified image if context destruction fails", async () => {
  const harness = createHarness({ contextDestroyError: true });
  await assert.rejects(harness.run(), /executor_v2_image_context_cleanup_failed/u);
  assert.equal(harness.docker.calls.some((call) => call.args[1] === "rm" && call.args.at(-1) === IMAGE_ID), true);
  assert.equal(harness.iidFile.destroyed, true);
});

test("rejects malformed run IDs before Docker or context creation", async () => {
  const harness = createHarness();
  await assert.rejects(harness.run({ runId: "../other" }), /executor_v2_image_build_run_id_invalid/u);
  assert.equal(harness.counters.contextCreated, 0);
  assert.equal(harness.docker.calls.length, 0);
  assert.ok(LAB_EXECUTOR_V2_BASE_IMAGE.includes("@sha256:"));
});

test("aborts a context preflight without invoking later Docker stages", async () => {
  const controller = new globalThis.AbortController();
  const harness = createHarness({ onContextShow: () => controller.abort() });
  await assert.rejects(harness.run({ signal: controller.signal }), /executor_v2_image_build_aborted/u);
  assert.equal(harness.docker.calls.length, 1);
  assert.equal(harness.docker.calls[0].options.signal, controller.signal);
  assert.equal(harness.counters.contextCreated, 0);
});
