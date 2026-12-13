import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { cp, lstat, mkdir, mkdtemp, open, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createChromiumSmokePlaywrightBundle, inspectChromiumSmokePlaywrightBundle } from "./chromium-smoke-v2/playwright-bundle.mjs";
import { createPublicAuditExecutorV2RuntimeBundle, verifyPublicAuditExecutorV2RuntimeBundle } from "./lab-executor-v2-runtime-bundle.mjs";

export const LAB_EXECUTOR_V2_BASE_IMAGE = "mcr.microsoft.com/playwright:v1.65.0-noble@sha256:9beb546099e11f52d62e505537914870e01a67e0e6b00ae41da4775324e73dbe";
export const LAB_EXECUTOR_V2_ENTRYPOINT = "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js";
const IMAGE_NAME = "desarrolloseguro-public-audit-executor-v2";
const EXPECTED_TOP = ["Dockerfile.executor-v2", "apps", "node_modules", "playwright-bundle-manifest.json", "public-audit-executor-v2-image-manifest.json", "public-audit-executor-v2-runtime-manifest.json", "scripts"];
const EXPECTED_FILES = [
  "Dockerfile.executor-v2",
  "apps/desarrollo-seguro/worker/package.json",
  ...[
    "public-audit-capture-consent-evidence-v2.js", "public-audit-capture-consent-prompt-v2.js",
    "public-audit-capture-consent-reject-action-v2.js", "public-audit-capture-consent-state-action-v2.js",
    "public-audit-capture-executor-sync-stdio-v2.js",
    "public-audit-capture-facts-row-budget-v2.js", "public-audit-capture-frame-codec-v2.js",
    "public-audit-capture-producer-v2.js", "public-audit-capture-reject-branch-runtime-v2.js",
    "public-audit-capture-accept-withdraw-branch-runtime-v2.js",
    "public-audit-capture-session-executor-entrypoint-v2.js", "public-audit-cdp-observation-v2.js",
    "public-audit-navigation-facts-capture-v2.js",
  ].map((file) => `apps/desarrollo-seguro/worker/dist/${file}`),
  "node_modules/@desarrolloseguro/core/package.json",
  "node_modules/@desarrolloseguro/core/dist/lab-entry.js",
  "node_modules/@desarrolloseguro/core/dist/scan-policy.js",
  "node_modules/@desarrolloseguro/core/dist/scan-target-url.js",
  "node_modules/@desarrolloseguro/core/dist/security-header-evidence.js",
  "playwright-bundle-manifest.json", "public-audit-executor-v2-runtime-manifest.json",
  "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs",
  "scripts/public-audit-lab/lab-executor-v2-image-verifier.mjs",
  "scripts/public-audit-lab/lab-executor-v2-fixture.mjs",
  "scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs",
  "scripts/public-audit-lab/lab-executor-v2-proxy.mjs",
  "scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs",
  "scripts/public-audit-lab/chromium-smoke-v2/verify-playwright-bundle.mjs",
  "scripts/public-audit-lab/chromium-smoke-v2/playwright-package-tree-hash.mjs",
];
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const WORKER = resolve(ROOT, "apps/desarrollo-seguro/worker");
const DOCKERFILE_SOURCE = resolve(WORKER, "scripts/public-audit-lab/images/Dockerfile.executor-v2");
const SCRIPT_SOURCES = Object.freeze({
  "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs": resolve(WORKER, "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs"),
  "scripts/public-audit-lab/lab-executor-v2-image-verifier.mjs": resolve(WORKER, "scripts/public-audit-lab/lab-executor-v2-image-verifier.mjs"),
  "scripts/public-audit-lab/lab-executor-v2-fixture.mjs": resolve(WORKER, "scripts/public-audit-lab/lab-executor-v2-fixture.mjs"),
  "scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs": resolve(WORKER, "scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs"),
  "scripts/public-audit-lab/lab-executor-v2-proxy.mjs": resolve(WORKER, "scripts/public-audit-lab/lab-executor-v2-proxy.mjs"),
  "scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs": resolve(WORKER, "scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs"),
  "scripts/public-audit-lab/chromium-smoke-v2/verify-playwright-bundle.mjs": resolve(WORKER, "scripts/public-audit-lab/chromium-smoke-v2/verify-playwright-bundle.mjs"),
  "scripts/public-audit-lab/chromium-smoke-v2/playwright-package-tree-hash.mjs": resolve(WORKER, "scripts/public-audit-lab/chromium-smoke-v2/playwright-package-tree-hash.mjs"),
});

const digest = (data) => createHash("sha256").update(data).digest("hex");

/** Assembles a minimal, temporary Docker context using only lock-verified packages and compiled V2 files. */
export async function createLabExecutorV2ImageBuildContext({ repositoryRoot, workerDirectory, pnpmStoreDirectory, makeTemporaryDirectory = mkdtemp }) {
  const repository = resolve(repositoryRoot);
  const worker = resolve(workerDirectory);
  let root;
  let runtimeRoot;
  try {
    root = await makeTemporaryDirectory(join(tmpdir(), "ds-executor-v2-image-"));
    runtimeRoot = await makeTemporaryDirectory(join(tmpdir(), "ds-executor-v2-runtime-"));
    const playwright = await createChromiumSmokePlaywrightBundle({ repositoryRoot: repository, workerDirectory: worker, pnpmStoreDirectory });
    await playwright.copyToContext(root);
    const runtimeManifest = await createPublicAuditExecutorV2RuntimeBundle({
      workerDist: resolve(worker, "dist"), coreDist: resolve(repository, "apps/desarrollo-seguro/core/dist"),
      contextRoot: runtimeRoot, coreVersion: JSON.parse(await readFile(resolve(repository, "apps/desarrollo-seguro/core/package.json"), "utf8")).version,
    });
    await verifyPublicAuditExecutorV2RuntimeBundle({ contextRoot: runtimeRoot, manifest: runtimeManifest });
    for (const relativePath of ["apps", "node_modules/@desarrolloseguro"]) {
      await mkdir(dirname(join(root, relativePath)), { recursive: true, mode: 0o700 });
      await cp(join(runtimeRoot, relativePath), join(root, relativePath), { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });
    }
    await writeFile(join(root, "public-audit-executor-v2-runtime-manifest.json"), `${JSON.stringify(runtimeManifest, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    await mkdir(join(root, "scripts/public-audit-lab/chromium-smoke-v2"), { recursive: true, mode: 0o700 });
    for (const [relativePath, sourcePath] of Object.entries(SCRIPT_SOURCES)) await copyRegularFile(sourcePath, join(root, relativePath));
    await copyRegularFile(DOCKERFILE_SOURCE, join(root, "Dockerfile.executor-v2"));
    const inventory = await hashInventory(root, new Set(["public-audit-executor-v2-image-manifest.json"]));
    const manifest = Object.freeze({
      formatVersion: 2,
      image: IMAGE_NAME,
      baseImage: LAB_EXECUTOR_V2_BASE_IMAGE,
      entrypoint: LAB_EXECUTOR_V2_ENTRYPOINT,
      playwright: { ...playwright.manifest, packages: Object.fromEntries(Object.entries(playwright.manifest.packages).map(([name, value]) => [name, { version: playwright.manifest.packageVersions[name], ...value }])) },
      runtime: runtimeManifest,
      files: inventory.files,
      directories: inventory.directories,
    });
    await writeFile(join(root, "public-audit-executor-v2-image-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    await verifyLabExecutorV2ImageBuildContext(root, manifest);
    return Object.freeze({ root, manifest, dockerfilePath: join(root, "Dockerfile.executor-v2"), destroy: () => rm(root, { recursive: true, force: true }) });
  } catch (error) {
    if (root) await rm(root, { recursive: true, force: true });
    throw error;
  } finally {
    if (runtimeRoot) await rm(runtimeRoot, { recursive: true, force: true });
  }
}

/** Verifies that every context path is regular, allowlisted, and byte-identical to its manifest. */
export async function verifyLabExecutorV2ImageBuildContext(contextRoot, manifest) {
  const root = resolve(contextRoot);
  if (!manifest || manifest.formatVersion !== 2 || manifest.image !== IMAGE_NAME || manifest.baseImage !== LAB_EXECUTOR_V2_BASE_IMAGE || manifest.entrypoint !== LAB_EXECUTOR_V2_ENTRYPOINT) fail("executor_v2_image_context_manifest_invalid");
  if (!sameStrings(await readdir(root), EXPECTED_TOP)) fail("executor_v2_image_context_inventory_invalid");
  const actual = await hashInventory(root, new Set(["public-audit-executor-v2-image-manifest.json"]));
  if (!sameStrings(Object.keys(actual.files), Object.keys(manifest.files)) ||
      !sameStrings(actual.directories, manifest.directories) ||
      !sameStrings(Object.keys(actual.files).filter((path) => path.startsWith("scripts/")), EXPECTED_FILES.filter((path) => path.startsWith("scripts/")))) {
    fail("executor_v2_image_context_inventory_invalid");
  }
  for (const required of EXPECTED_FILES) if (!(required in actual.files)) fail("executor_v2_image_context_inventory_invalid");
  for (const [path, hash] of Object.entries(manifest.files)) if (actual.files[path] !== hash) fail("executor_v2_image_context_hash_invalid");
  const playwright = await inspectChromiumSmokePlaywrightBundle({ packageDirectory: join(root, "node_modules"), lockfileSha256: manifest.playwright.lockfileSha256 });
  if (playwright.packages.playwright.treeSha256 !== manifest.playwright.packages.playwright.treeSha256 || playwright.packages["playwright-core"].treeSha256 !== manifest.playwright.packages["playwright-core"].treeSha256) fail("executor_v2_image_context_hash_invalid");
  const runtimeRoot = await mkdtemp(join(tmpdir(), "ds-executor-v2-verify-"));
  try {
    // Runtime verifier requires an exact tree; reconstruct only the manifested runtime subtree in a disposable root.
    await cp(join(root, "apps"), join(runtimeRoot, "apps"), { recursive: true });
    await cp(join(root, "node_modules/@desarrolloseguro"), join(runtimeRoot, "node_modules/@desarrolloseguro"), { recursive: true });
    await verifyPublicAuditExecutorV2RuntimeBundle({ contextRoot: runtimeRoot, manifest: manifest.runtime });
  } finally { await rm(runtimeRoot, { recursive: true, force: true }); }
  return true;
}

async function hashInventory(root, excluded = new Set()) {
  const files = {};
  const directories = [];
  async function visit(directory) {
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(directory, entry.name);
      const relativePath = relative(root, path).split(sep).join("/");
      if (excluded.has(relativePath)) continue;
      const status = await lstat(path);
      if (status.isSymbolicLink()) fail("executor_v2_image_context_symlink_invalid");
      if (status.isDirectory()) {
        directories.push(relativePath);
        await visit(path);
      } else if (status.isFile()) files[relativePath] = digest(await readSafe(path));
      else fail("executor_v2_image_context_entry_invalid");
    }
  }
  await visit(root);
  return {
    files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b))),
    directories: directories.sort(),
  };
}

async function readSafe(path) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try { if (!(await handle.stat()).isFile()) fail("executor_v2_image_context_entry_invalid"); return await handle.readFile(); }
  finally { await handle.close(); }
}

async function copyRegularFile(source, destination) {
  const status = await lstat(source);
  if (!status.isFile() || status.isSymbolicLink()) fail("executor_v2_image_context_source_invalid");
  const bytes = await readSafe(source);
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
  await writeFile(destination, bytes, { flag: "wx", mode: status.mode & 0o777 });
}

function sameStrings(actual, expected) { return actual.length === expected.length && [...actual].sort().every((value, index) => value === [...expected].sort()[index]); }
function fail(code) { throw new Error(code); }
