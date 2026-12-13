import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  createLabExecutorV2ImageBuildContext,
  verifyLabExecutorV2ImageBuildContext,
  LAB_EXECUTOR_V2_BASE_IMAGE,
  LAB_EXECUTOR_V2_ENTRYPOINT,
} from "./lab-executor-v2-image-context.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const WORKER = resolve(ROOT, "apps/desarrollo-seguro/worker");
const DOCKERFILE = resolve(WORKER, "scripts/public-audit-lab/images/Dockerfile.executor-v2");
const STORE = execFileSync("pnpm", ["store", "path"], { cwd: ROOT, encoding: "utf8", shell: false }).trim();
const SUPPORT_SOURCES = [
  "scripts/public-audit-lab/lab-executor-v2-fixture.mjs",
  "scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs",
  "scripts/public-audit-lab/lab-executor-v2-proxy.mjs",
  "scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs",
];

test("assembles only pinned Playwright and exact V2 Worker/Core runtime inputs", async (t) => {
  const context = await createLabExecutorV2ImageBuildContext({
    repositoryRoot: ROOT,
    workerDirectory: WORKER,
    pnpmStoreDirectory: STORE,
  });
  t.after(() => context.destroy());

  assert.equal(context.manifest.baseImage, LAB_EXECUTOR_V2_BASE_IMAGE);
  assert.equal(context.manifest.entrypoint, LAB_EXECUTOR_V2_ENTRYPOINT);
  assert.deepEqual((await readdir(context.root)).sort(), [
    "Dockerfile.executor-v2",
    "apps",
    "node_modules",
    "playwright-bundle-manifest.json",
    "public-audit-executor-v2-image-manifest.json",
    "public-audit-executor-v2-runtime-manifest.json",
    "scripts",
  ]);
  assert.deepEqual((await readdir(join(context.root, "node_modules"))).sort(), [
    "@desarrolloseguro", "playwright", "playwright-core",
  ]);
  assert.deepEqual((await readdir(join(context.root, "node_modules", "@desarrolloseguro"))).sort(), ["core"]);
  assert.equal(context.manifest.playwright.packages.playwright.version, "1.65.0");
  assert.equal(context.manifest.playwright.packages["playwright-core"].version, "1.65.0");
  assert.equal(await verifyLabExecutorV2ImageBuildContext(context.root, context.manifest), true);
});

test("curates exactly the four production fixture/proxy support modules, excluding their contracts", async (t) => {
  const context = await createLabExecutorV2ImageBuildContext({
    repositoryRoot: ROOT, workerDirectory: WORKER, pnpmStoreDirectory: STORE,
  });
  t.after(() => context.destroy());

  const curatedScripts = Object.keys(context.manifest.files).filter((path) => path.startsWith("scripts/")).sort();
  const expectedScripts = [
    "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs",
    "scripts/public-audit-lab/lab-executor-v2-fixture.mjs",
    "scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs",
    "scripts/public-audit-lab/lab-executor-v2-image-verifier.mjs",
    "scripts/public-audit-lab/lab-executor-v2-proxy.mjs",
    "scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs",
    "scripts/public-audit-lab/chromium-smoke-v2/playwright-package-tree-hash.mjs",
    "scripts/public-audit-lab/chromium-smoke-v2/verify-playwright-bundle.mjs",
  ].sort();
  assert.deepEqual(curatedScripts, expectedScripts);
  for (const source of SUPPORT_SOURCES) assert.equal(typeof context.manifest.files[source], "string", source);
  assert.equal(Object.keys(context.manifest.files).some((path) => path.endsWith(".contract.mjs")), false);
});

test("rejects each missing or hash-modified fixture/proxy support source independently", async (t) => {
  const context = await createLabExecutorV2ImageBuildContext({
    repositoryRoot: ROOT, workerDirectory: WORKER, pnpmStoreDirectory: STORE,
  });
  t.after(() => context.destroy());

  for (const source of SUPPORT_SOURCES) {
    const target = join(context.root, source);
    const original = await readFile(target);
    await rm(target);
    await assert.rejects(() => verifyLabExecutorV2ImageBuildContext(context.root, context.manifest),
      /executor_v2_image_context_inventory_invalid/u, `missing ${source}`);
    await writeFile(target, original, { flag: "wx" });

    await writeFile(target, Buffer.concat([original, Buffer.from("\n// changed\n")]));
    await assert.rejects(() => verifyLabExecutorV2ImageBuildContext(context.root, context.manifest),
      /executor_v2_image_context_hash_invalid/u, `modified ${source}`);
    await writeFile(target, original);
  }
});

test("rejects an added support script even when its bytes are added to the manifest", async (t) => {
  const context = await createLabExecutorV2ImageBuildContext({
    repositoryRoot: ROOT, workerDirectory: WORKER, pnpmStoreDirectory: STORE,
  });
  t.after(() => context.destroy());

  const relativePath = "scripts/public-audit-lab/unapproved-support.mjs";
  const target = join(context.root, relativePath);
  const bytes = Buffer.from("export {};");
  await writeFile(target, bytes, { flag: "wx" });
  const manifestWithExtra = {
    ...context.manifest,
    files: {
      ...context.manifest.files,
      [relativePath]: createHash("sha256").update(bytes).digest("hex"),
    },
  };
  await assert.rejects(() => verifyLabExecutorV2ImageBuildContext(context.root, manifestWithExtra),
    /executor_v2_image_context_inventory_invalid/u);
});

test("rejects extra files and symlinks anywhere in a curated image context", async (t) => {
  const context = await createLabExecutorV2ImageBuildContext({
    repositoryRoot: ROOT, workerDirectory: WORKER, pnpmStoreDirectory: STORE,
  });
  t.after(() => context.destroy());
  await writeFile(join(context.root, ".env"), "TOKEN=not-a-secret\n", { flag: "wx" });
  await assert.rejects(() => verifyLabExecutorV2ImageBuildContext(context.root, context.manifest),
    /executor_v2_image_context_inventory_invalid/u);
  await rm(join(context.root, ".env"));

  const nested = join(context.root, "scripts", "public-audit-lab", "unexpected.mjs");
  await writeFile(nested, "export {};\n", { flag: "wx" });
  await assert.rejects(() => verifyLabExecutorV2ImageBuildContext(context.root, context.manifest),
    /executor_v2_image_context_inventory_invalid/u);
});

test("records every directory and rejects added or missing empty directories", async (t) => {
  const context = await createLabExecutorV2ImageBuildContext({
    repositoryRoot: ROOT, workerDirectory: WORKER, pnpmStoreDirectory: STORE,
  });
  t.after(() => context.destroy());
  assert.ok(context.manifest.directories.includes("scripts/public-audit-lab/chromium-smoke-v2"));

  const extra = join(context.root, "scripts", "empty-extra");
  await import("node:fs/promises").then(({ mkdir }) => mkdir(extra));
  await assert.rejects(() => verifyLabExecutorV2ImageBuildContext(context.root, context.manifest),
    /executor_v2_image_context_inventory_invalid/u);
  await rm(extra, { recursive: true });

  const manifestWithMissingDirectory = {
    ...context.manifest,
    directories: [...context.manifest.directories, "scripts/expected-empty"],
  };
  await assert.rejects(() => verifyLabExecutorV2ImageBuildContext(context.root, manifestWithMissingDirectory),
    /executor_v2_image_context_inventory_invalid/u);
});

test("cleans the first temporary root if allocating the runtime staging root fails", async () => {
  let firstRoot;
  let calls = 0;
  await assert.rejects(() => createLabExecutorV2ImageBuildContext({
    repositoryRoot: ROOT,
    workerDirectory: WORKER,
    pnpmStoreDirectory: STORE,
    makeTemporaryDirectory: async (prefix) => {
      calls += 1;
      if (calls === 2) throw new Error("simulated_second_temp_failure");
      firstRoot = await (await import("node:fs/promises")).mkdtemp(prefix);
      return firstRoot;
    },
  }), /simulated_second_temp_failure/u);
  await assert.rejects(() => readdir(firstRoot), { code: "ENOENT" });
});

test("rejects changed curated bytes by their SHA-256 manifest", async (t) => {
  const context = await createLabExecutorV2ImageBuildContext({
    repositoryRoot: ROOT, workerDirectory: WORKER, pnpmStoreDirectory: STORE,
  });
  t.after(() => context.destroy());
  const wrapper = join(context.root, "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs");
  await writeFile(wrapper, `${await readFile(wrapper, "utf8")}\n// tampered\n`);
  await assert.rejects(() => verifyLabExecutorV2ImageBuildContext(context.root, context.manifest),
    /executor_v2_image_context_hash_invalid/u);
});

test("Dockerfile uses only the pinned browser base and approved LAB NSS package", async () => {
  const dockerfile = await readFile(DOCKERFILE, "utf8");
  assert.ok(dockerfile.startsWith(`FROM ${LAB_EXECUTOR_V2_BASE_IMAGE} AS executor-v2\n`));
  assert.match(dockerfile, /apt-get install -y --no-install-recommends libnss3-tools/u);
  assert.match(dockerfile, /WORKDIR \/workspace/u);
  assert.match(dockerfile, /USER 1001:1001/u);
  assert.match(dockerfile, /PLAYWRIGHT_BROWSERS_PATH=\/ms-playwright/u);
  assert.match(dockerfile, /lab-capture-nss-entrypoint-v2\.mjs/u);
  assert.match(dockerfile, /public-audit-capture-session-executor-entrypoint-v2\.js/u);
  assert.doesNotMatch(dockerfile, /npm install|--ignore-certificate-errors|--no-sandbox/u);
});

test("uses the exact executor entrypoint path in the image manifest", () => {
  assert.equal(LAB_EXECUTOR_V2_ENTRYPOINT,
    "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js");
});

