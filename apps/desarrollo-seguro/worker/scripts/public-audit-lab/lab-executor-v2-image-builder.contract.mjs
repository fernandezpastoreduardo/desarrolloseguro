import assert from "node:assert/strict";
import test from "node:test";
import { buildLabExecutorV2Image } from "./lab-executor-v2-image-builder.mjs";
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
    ...overrides,
  });
  return { run, iidFile, docker, counters };
}

function fakeDocker({
  inspectOutput = `["${REPO_DIGEST}"]`,
  buildError,
  onBuild,
  tagInitiallyExists = false,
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

test("refuses to build unless the exact pinned base digest is already local", async () => {
  const harness = createHarness({ inspectOutput: "[]" });
  await assert.rejects(harness.run(), /executor_v2_base_image_missing/u);
  assert.equal(harness.docker.calls.length, 1);
  assert.equal(harness.docker.calls[0].args[0], "image");
  assert.equal(harness.counters.contextCreated, 0);
  assert.equal(harness.counters.iidCreated, 0);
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
