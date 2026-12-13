import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  createPublicAuditExecutorV2RuntimeBundle,
  verifyPublicAuditExecutorV2RuntimeBundle,
  PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES,
  PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES,
} from "./lab-executor-v2-runtime-bundle.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const WORKER_DIST = resolve(ROOT, "apps/desarrollo-seguro/worker/dist");
const CORE_DIST = resolve(ROOT, "apps/desarrollo-seguro/core/dist");

test("curates the exact compiled executor dependency closure and minimal Core runtime", async (t) => {
  const contextRoot = await temporaryDirectory(t);
  const manifest = await createPublicAuditExecutorV2RuntimeBundle({
    workerDist: WORKER_DIST,
    coreDist: CORE_DIST,
    contextRoot,
    coreVersion: "0.1.0",
  });

  assert.deepEqual(manifest.workerModules.map(({ file }) => file), PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES);
  assert.deepEqual(manifest.coreFiles.map(({ file }) => file), PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES);
  assert.equal(manifest.entrypoint, "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js");
  assert.equal(manifest.externalModules.join(","), "@desarrolloseguro/core,playwright");

  const workerDist = join(contextRoot, "apps/desarrollo-seguro/worker/dist");
  const workerFiles = (await readdir(workerDist)).sort();
  assert.deepEqual(workerFiles, [...PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES].sort());
  assert.deepEqual(JSON.parse(await readFile(join(contextRoot, "apps/desarrollo-seguro/worker/package.json"), "utf8")), { type: "module" });
  const coreFiles = (await readdir(join(contextRoot, "node_modules/@desarrolloseguro/core/dist"))).sort();
  assert.deepEqual(coreFiles, [...PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES.map((file) => file.replace(/^dist\//u, ""))].sort());
  assert.equal(await verifyPublicAuditExecutorV2RuntimeBundle({ contextRoot, manifest }), true);
});

test("rejects missing and extra files after curation", async (t) => {
  const contextRoot = await temporaryDirectory(t);
  const manifest = await createPublicAuditExecutorV2RuntimeBundle({
    workerDist: WORKER_DIST, coreDist: CORE_DIST, contextRoot, coreVersion: "0.1.0",
  });
  await rm(join(contextRoot, "apps/desarrollo-seguro/worker/dist", PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES[0]));
  await assert.rejects(() => verifyPublicAuditExecutorV2RuntimeBundle({ contextRoot, manifest }),
    /executor_v2_runtime_context_inventory_invalid/u);

  const nextRoot = await temporaryDirectory(t);
  const nextManifest = await createPublicAuditExecutorV2RuntimeBundle({
    workerDist: WORKER_DIST, coreDist: CORE_DIST, contextRoot: nextRoot, coreVersion: "0.1.0",
  });
  await writeFile(join(nextRoot, "apps/desarrollo-seguro/worker/dist", "unexpected.js"), "export {};\n", { flag: "wx" });
  await assert.rejects(() => verifyPublicAuditExecutorV2RuntimeBundle({ contextRoot: nextRoot, manifest: nextManifest }),
    /executor_v2_runtime_context_inventory_invalid/u);
});

test("rejects a modified file by its manifest hash", async (t) => {
  const contextRoot = await temporaryDirectory(t);
  const manifest = await createPublicAuditExecutorV2RuntimeBundle({
    workerDist: WORKER_DIST, coreDist: CORE_DIST, contextRoot, coreVersion: "0.1.0",
  });
  const entrypoint = join(contextRoot, "apps/desarrollo-seguro/worker/dist", "public-audit-capture-session-executor-entrypoint-v2.js");
  await writeFile(entrypoint, `${await readFile(entrypoint, "utf8")}\n// tampered\n`);
  await assert.rejects(() => verifyPublicAuditExecutorV2RuntimeBundle({ contextRoot, manifest }),
    /executor_v2_worker_hash_invalid/u);
});

test("rejects symlinked module sources and path escapes before copying", async (t) => {
  const root = await temporaryDirectory(t);
  const workerDist = join(root, "worker-dist");
  const coreDist = join(root, "core-dist");
  const contextRoot = join(root, "context");
  await mkdir(workerDist);
  await mkdir(coreDist);
  const outside = join(root, "outside.js");
  await writeFile(outside, "export {};\n");
  await symlink(outside, join(workerDist, PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES[0]));
  await assert.rejects(() => createPublicAuditExecutorV2RuntimeBundle({
    workerDist, coreDist, contextRoot, coreVersion: "0.1.0",
  }), /executor_v2_source_entry_invalid/u);
});

test("refuses a pre-populated run context and rejects extra root files after curation", async (t) => {
  const contextRoot = await temporaryDirectory(t);
  const secretPath = join(contextRoot, ".env");
  await writeFile(secretPath, "MUST_NOT_BE_COPIED=1\n", { flag: "wx" });

  await assert.rejects(() => createPublicAuditExecutorV2RuntimeBundle({
    workerDist: WORKER_DIST, coreDist: CORE_DIST, contextRoot, coreVersion: "0.1.0",
  }), /executor_v2_runtime_context_not_empty/u);

  assert.equal(await readFile(secretPath, "utf8"), "MUST_NOT_BE_COPIED=1\n");
  assert.deepEqual(await readdir(contextRoot), [".env"]);

  const curatedRoot = await temporaryDirectory(t);
  const manifest = await createPublicAuditExecutorV2RuntimeBundle({
    workerDist: WORKER_DIST, coreDist: CORE_DIST, contextRoot: curatedRoot, coreVersion: "0.1.0",
  });
  await writeFile(join(curatedRoot, ".env"), "MUST_NOT_BE_ACCEPTED=1\n", { flag: "wx" });
  await assert.rejects(() => verifyPublicAuditExecutorV2RuntimeBundle({ contextRoot: curatedRoot, manifest }),
    /executor_v2_runtime_context_inventory_invalid/u);
});

test("verifies module importability with only allowlisted test stubs, never host dependencies", async (t) => {
  const contextRoot = await temporaryDirectory(t);
  const manifest = await createPublicAuditExecutorV2RuntimeBundle({
    workerDist: WORKER_DIST, coreDist: CORE_DIST, contextRoot, coreVersion: "0.1.0",
  });
  await verifyPublicAuditExecutorV2RuntimeBundle({ contextRoot, manifest });
  const playwrightPackage = join(contextRoot, "node_modules/playwright");
  await mkdir(playwrightPackage, { recursive: true });
  await writeFile(join(playwrightPackage, "package.json"), '{"type":"module","exports":"./index.js"}\n');
  await writeFile(join(playwrightPackage, "index.js"), "export const chromium = {};\n");
  const imported = await import(pathToFileURL(join(contextRoot, manifest.entrypoint)).href);
  assert.equal(typeof imported.runPublicAuditCaptureExecutorEntrypointV2, "function");
});

async function temporaryDirectory(t) {
  const path = await mkdtemp(join(tmpdir(), "executor-v2-runtime-bundle-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}
