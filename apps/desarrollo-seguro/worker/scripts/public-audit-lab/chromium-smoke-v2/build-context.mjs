import { constants } from "node:fs";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { lstat, mkdir, open, readFile, readdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createChromiumSmokePlaywrightBundle } from "./playwright-bundle.mjs";

const DOCKERFILE_RELATIVE_PATH = "scripts/public-audit-lab/images/Dockerfile.chromium-smoke-v2";
const SOURCE_RELATIVE_PATH = "scripts/public-audit-lab/chromium-smoke-v2";
const ADAPTER_WORKER_MODULES = Object.freeze([
  "public-audit-capture-playwright-checkpoint-bridge-v2.js",
  "public-audit-capture-producer-v2.js",
  "public-audit-capture-playwright-cdp-adapter-v2.js",
  "public-audit-cdp-observation-v2.js",
  "public-audit-navigation-facts-capture-v2.js",
  "public-audit-capture-facts-row-budget-v2.js",
  "public-audit-capture-budget-ledger-v2.js",
]);
const RUNTIME_SCRIPT_FILES = Object.freeze([
  "browser-entrypoint.mjs",
  "build-stage.mjs",
  "chromium-scenarios.mjs",
  "diagnostic-contract.mjs",
  "fixture-entrypoint.mjs",
  "https-fixture.mjs",
  "nss-bootstrap.mjs",
  "playwright-package-tree-hash.mjs",
  "proxy-entrypoint.mjs",
  "proxy-policy.mjs",
  "proxy-server.mjs",
  "verify-adapter-runtime.mjs",
  "verify-playwright-bundle.mjs",
]);
const SOURCE_SCRIPT_FILES = Object.freeze([
  ...RUNTIME_SCRIPT_FILES,
  "build-context.mjs",
  "certificates.mjs",
  "cli.mjs",
  "docker-cli.contract.mjs",
  "docker-cli.mjs",
  "docker-plan.mjs",
  "docker-runner.mjs",
  "network-addresses.mjs",
  "playwright-bundle.mjs",
  "runner-contract.mjs",
  "run-smoke-lab-v2.mjs",
]);

export function validateChromiumSmokeSourceInventory(entries) {
  if (!Array.isArray(entries) || entries.some((entry) => !entry || entry.isFile !== true || entry.isSymbolicLink === true) ||
      entries.map(({ name }) => name).sort().join("\0") !== [...SOURCE_SCRIPT_FILES].sort().join("\0")) {
    throw new Error("chromium_smoke_source_inventory_invalid");
  }
  return true;
}

async function copyHashedFile(sourcePath, destinationPath, sourceRoot) {
  const rootRealPath = await realpath(sourceRoot);
  const sourceRealPath = await realpath(sourcePath);
  if (!sourceRealPath.startsWith(`${rootRealPath}/`)) throw new Error("chromium_smoke_adapter_runtime_path_invalid");
  const entry = await lstat(sourcePath);
  if (!entry.isFile() || entry.isSymbolicLink()) throw new Error("chromium_smoke_adapter_runtime_entry_invalid");
  const handle = await open(sourcePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let contents;
  try {
    const opened = await handle.stat();
    if (!opened.isFile()) throw new Error("chromium_smoke_adapter_runtime_entry_invalid");
    contents = await handle.readFile();
  } finally {
    await handle.close();
  }
  await mkdir(dirname(destinationPath), { recursive: true, mode: 0o700 });
  await writeFile(destinationPath, contents, { flag: "wx", mode: 0o600 });
  return createHash("sha256").update(contents).digest("hex");
}

async function copyCoreRuntime(sourceDirectory, destinationDirectory) {
  const root = await stat(sourceDirectory);
  if (!root.isDirectory()) throw new Error("chromium_smoke_adapter_runtime_directory_invalid");
  const manifest = [];
  for (const file of ["scan-policy.js", "scan-target-url.js", "security-header-evidence.js"]) {
    const sha256 = await copyHashedFile(resolve(sourceDirectory, file), resolve(destinationDirectory, file), sourceDirectory);
    manifest.push({ file: `dist/${file}`, sha256 });
  }
  const entryBytes = Buffer.from('export { normalizeHostname } from "./scan-policy.js";\nexport { parseScanTargetUrl } from "./scan-target-url.js";\nexport { assessSecurityHeaders } from "./security-header-evidence.js";\n');
  const entryPath = resolve(destinationDirectory, "lab-entry.js");
  await writeFile(entryPath, entryBytes, { flag: "wx", mode: 0o600 });
  manifest.push({ file: "dist/lab-entry.js", sha256: createHash("sha256").update(entryBytes).digest("hex") });
  return manifest.sort((left, right) => left.file.localeCompare(right.file));
}

async function createAdapterRuntimeBundle({ repositoryRoot, workerDirectory, contextRoot }) {
  const workerDist = resolve(workerDirectory, "dist");
  const workerDestination = resolve(contextRoot, "adapter-runtime/worker");
  const workerModules = [];
  for (const file of ADAPTER_WORKER_MODULES) {
    const sha256 = await copyHashedFile(resolve(workerDist, file), resolve(workerDestination, file), workerDist);
    workerModules.push({ file, sha256 });
  }
  const workerPackageBytes = Buffer.from(`${JSON.stringify({ type: "module" })}\n`);
  await writeFile(resolve(contextRoot, "adapter-runtime/package.json"), workerPackageBytes, { flag: "wx", mode: 0o600 });

  const coreRoot = resolve(repositoryRoot, "apps/desarrollo-seguro/core");
  const corePackage = JSON.parse(await readFile(resolve(coreRoot, "package.json"), "utf8"));
  if (corePackage.name !== "@desarrolloseguro/core" || typeof corePackage.version !== "string") throw new Error("chromium_smoke_adapter_core_package_invalid");
  const minimalPackage = { name: corePackage.name, version: corePackage.version, type: "module", private: true, exports: { ".": "./dist/lab-entry.js" } };
  const corePackagePath = resolve(contextRoot, "node_modules/@desarrolloseguro/core/package.json");
  await mkdir(dirname(corePackagePath), { recursive: true, mode: 0o700 });
  const corePackageBytes = Buffer.from(`${JSON.stringify(minimalPackage)}\n`);
  await writeFile(corePackagePath, corePackageBytes, { flag: "wx", mode: 0o600 });
  const coreFiles = await copyCoreRuntime(resolve(coreRoot, "dist"), resolve(contextRoot, "node_modules/@desarrolloseguro/core/dist"));
  return Object.freeze({
    formatVersion: 1,
    workerModules,
    workerModuleType: "module",
    workerPackage: { type: "module", sha256: createHash("sha256").update(workerPackageBytes).digest("hex") },
    corePackage: { name: minimalPackage.name, version: minimalPackage.version, sha256: createHash("sha256").update(corePackageBytes).digest("hex") },
    coreFiles,
  });
}

export async function createChromiumSmokeBuildContext({ repositoryRoot, workerDirectory, pnpmStoreDirectory }) {
  const root = await import("node:fs/promises").then(({ mkdtemp }) => mkdtemp(join(tmpdir(), "public-audit-smoke-v2-context-")));
  let contextOwned = true;
  try {
    const dockerfile = (await readFile(resolve(workerDirectory, DOCKERFILE_RELATIVE_PATH), "utf8")).trimEnd();
    const dockerfilePath = resolve(root, "Dockerfile.chromium-smoke-v2");
    await import("node:fs/promises").then(({ writeFile }) => writeFile(dockerfilePath, `${dockerfile}\n`, { flag: "wx", mode: 0o600 }));

    const bundle = await createChromiumSmokePlaywrightBundle({ repositoryRoot, workerDirectory, pnpmStoreDirectory });
    await bundle.copyToContext(root);
    const runtimeBundle = await createAdapterRuntimeBundle({ repositoryRoot, workerDirectory, contextRoot: root });

    const sourceDirectory = resolve(workerDirectory, SOURCE_RELATIVE_PATH);
    const copiedSourceDirectory = resolve(root, SOURCE_RELATIVE_PATH);
    await mkdir(copiedSourceDirectory, { recursive: true, mode: 0o700 });
    const entries = await readdir(sourceDirectory, { withFileTypes: true });
    validateChromiumSmokeSourceInventory(entries.map((entry) => ({
      name: entry.name,
      isFile: entry.isFile(),
      isSymbolicLink: entry.isSymbolicLink(),
    })));
    const scripts = [];
    for (const file of RUNTIME_SCRIPT_FILES) {
      scripts.push({ file, sha256: await copyHashedFile(resolve(sourceDirectory, file), resolve(copiedSourceDirectory, file), sourceDirectory) });
    }
    const runtimeManifest = Object.freeze({ ...runtimeBundle, scripts });
    await writeFile(resolve(root, "public-audit-adapter-runtime-manifest.json"), `${JSON.stringify(runtimeManifest, null, 2)}\n`, { flag: "wx", mode: 0o600 });

    return Object.freeze({
      root,
      dockerfilePath,
      dockerfile,
      sourceFiles: scripts.length,
      manifest: bundle.manifest,
      runtimeManifest,
      mountWorkspace: false,
      mountPnpmStore: false,
      async destroy() {
        if (!contextOwned) return;
        contextOwned = false;
        await rm(root, { recursive: true, force: true });
      },
    });
  } catch (error) {
    if (contextOwned) {
      contextOwned = false;
      await rm(root, { recursive: true, force: true });
    }
    throw error;
  }
}
