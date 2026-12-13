import { Buffer } from "node:buffer";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { lstat, mkdir, open, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";

export const PUBLIC_AUDIT_EXECUTOR_V2_ENTRYPOINT = "public-audit-capture-session-executor-entrypoint-v2.js";
export const PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES = Object.freeze([
  "public-audit-capture-consent-evidence-v2.js",
  "public-audit-capture-consent-prompt-v2.js",
  "public-audit-capture-consent-reject-action-v2.js",
  "public-audit-capture-consent-state-action-v2.js",
  "public-audit-capture-executor-sync-stdio-v2.js",
  "public-audit-capture-facts-row-budget-v2.js",
  "public-audit-capture-frame-codec-v2.js",
  "public-audit-capture-producer-v2.js",
  "public-audit-capture-reject-branch-runtime-v2.js",
  "public-audit-capture-accept-withdraw-branch-runtime-v2.js",
  PUBLIC_AUDIT_EXECUTOR_V2_ENTRYPOINT,
  "public-audit-cdp-observation-v2.js",
  "public-audit-navigation-facts-capture-v2.js",
]);
export const PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES = Object.freeze([
  "dist/lab-entry.js",
  "dist/scan-policy.js",
  "dist/scan-target-url.js",
  "dist/security-header-evidence.js",
]);

const EXPECTED_EXTERNAL_PACKAGES = Object.freeze(["@desarrolloseguro/core", "playwright"]);
const EXPECTED_NODE_BUILTINS = Object.freeze(["node:crypto", "node:fs", "node:net", "node:path", "node:url"]);
const WORKER_PACKAGE = Object.freeze({ type: "module" });
const CORE_ENTRY = Buffer.from(
  'export { normalizeHostname } from "./scan-policy.js";\nexport { parseScanTargetUrl } from "./scan-target-url.js";\nexport { assessSecurityHeaders } from "./security-header-evidence.js";\n',
  "utf8",
);

/**
 * Copies only the compiled executor's closed Worker/Core dependency set.
 * Playwright remains external; the integrated image-context builder supplies
 * its lockfile-verified package trees separately.
 */
export async function createPublicAuditExecutorV2RuntimeBundle({ workerDist, coreDist, contextRoot, coreVersion }) {
  validateInputs(workerDist, coreDist, contextRoot, coreVersion);
  await requireDirectory(workerDist, "executor_v2_worker_source_invalid");
  await requireDirectory(coreDist, "executor_v2_core_source_invalid");
  const root = resolve(contextRoot);
  await mkdir(root, { recursive: true, mode: 0o700 });
  await requireDirectory(root, "executor_v2_runtime_context_invalid");
  if ((await readdir(root)).length !== 0) fail("executor_v2_runtime_context_not_empty");
  const workerPackageRoot = join(root, "apps", "desarrollo-seguro", "worker");
  const workerRoot = join(workerPackageRoot, "dist");
  const coreRoot = join(root, "node_modules", "@desarrolloseguro", "core");
  const workerFiles = [];
  const coreFiles = [];

  await mkdir(workerRoot, { recursive: true, mode: 0o700 });
  await mkdir(join(coreRoot, "dist"), { recursive: true, mode: 0o700 });

  for (const file of PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES) {
    workerFiles.push({ file, sha256: await copyHashedFile(resolve(workerDist, file), join(workerRoot, file), workerDist) });
  }
  const workerPackageBytes = Buffer.from(`${JSON.stringify(WORKER_PACKAGE)}\n`, "utf8");
  await writeNewFile(join(workerPackageRoot, "package.json"), workerPackageBytes);

  for (const file of PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES) {
    const sourceFile = file.replace(/^dist\//u, "");
    const destination = join(coreRoot, file);
    if (sourceFile === "lab-entry.js") {
      await writeNewFile(destination, CORE_ENTRY);
      coreFiles.push({ file, sha256: digest(CORE_ENTRY) });
    } else {
      coreFiles.push({ file, sha256: await copyHashedFile(resolve(coreDist, sourceFile), destination, coreDist) });
    }
  }

  const corePackage = {
    name: "@desarrolloseguro/core",
    version: coreVersion,
    type: "module",
    private: true,
    exports: { ".": "./dist/lab-entry.js" },
  };
  const corePackageBytes = Buffer.from(`${JSON.stringify(corePackage)}\n`, "utf8");
  await writeNewFile(join(coreRoot, "package.json"), corePackageBytes);

  const manifest = Object.freeze({
    formatVersion: 1,
    entrypoint: `apps/desarrollo-seguro/worker/dist/${PUBLIC_AUDIT_EXECUTOR_V2_ENTRYPOINT}`,
    workerModules: Object.freeze(workerFiles),
    workerPackage: Object.freeze({ ...WORKER_PACKAGE, sha256: digest(workerPackageBytes) }),
    coreFiles: Object.freeze(coreFiles),
    corePackage: Object.freeze({ name: corePackage.name, version: coreVersion, sha256: digest(corePackageBytes) }),
    externalModules: EXPECTED_EXTERNAL_PACKAGES,
    nodeBuiltins: EXPECTED_NODE_BUILTINS,
  });
  await validateModuleClosure({ workerRoot, coreRoot, manifest });
  return manifest;
}

/** Checks the complete exact inventory, hashes, and import closure of the curated runtime. */
export async function verifyPublicAuditExecutorV2RuntimeBundle({ contextRoot, manifest }) {
  if (!isRecord(manifest) || manifest.formatVersion !== 1 ||
      manifest.entrypoint !== `apps/desarrollo-seguro/worker/dist/${PUBLIC_AUDIT_EXECUTOR_V2_ENTRYPOINT}` ||
      !sameStrings(manifest.externalModules, EXPECTED_EXTERNAL_PACKAGES) ||
      !sameStrings(manifest.nodeBuiltins, EXPECTED_NODE_BUILTINS) ||
      !isRecord(manifest.workerPackage) || manifest.workerPackage.type !== "module" ||
      !isRecord(manifest.corePackage) || manifest.corePackage.name !== "@desarrolloseguro/core" ||
      typeof manifest.corePackage.version !== "string") fail("executor_v2_runtime_manifest_invalid");

  const root = resolve(contextRoot);
  await assertExactRuntimeTree(root);
  const workerPackageRoot = join(root, "apps", "desarrollo-seguro", "worker");
  const workerRoot = join(workerPackageRoot, "dist");
  const coreRoot = join(root, "node_modules", "@desarrolloseguro", "core");
  await assertExactFiles(workerRoot, PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES, "executor_v2_worker_inventory_invalid");
  await assertExactFiles(join(coreRoot, "dist"), PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES.map((file) => file.replace(/^dist\//u, "")), "executor_v2_core_inventory_invalid");

  if (!isFileList(manifest.workerModules) ||
      !sameStrings(manifest.workerModules.map(({ file }) => file), PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES)) {
    fail("executor_v2_worker_inventory_invalid");
  }
  for (const item of manifest.workerModules) {
    await assertFileHash(workerRoot, item.file, item.sha256, "executor_v2_worker_hash_invalid");
  }
  const workerPackageBytes = await readSafeFile(workerPackageRoot, "package.json", "executor_v2_worker_package_invalid");
  if (digest(workerPackageBytes) !== manifest.workerPackage.sha256 || !jsonEquals(workerPackageBytes, WORKER_PACKAGE)) {
    fail("executor_v2_worker_package_invalid");
  }

  if (!isFileList(manifest.coreFiles) ||
      !sameStrings(manifest.coreFiles.map(({ file }) => file), PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES)) {
    fail("executor_v2_core_inventory_invalid");
  }
  for (const item of manifest.coreFiles) {
    await assertFileHash(coreRoot, item.file, item.sha256, "executor_v2_core_hash_invalid");
  }
  const corePackageBytes = await readSafeFile(coreRoot, "package.json", "executor_v2_core_package_invalid");
  const expectedCorePackage = {
    name: "@desarrolloseguro/core",
    version: manifest.corePackage.version,
    type: "module",
    private: true,
    exports: { ".": "./dist/lab-entry.js" },
  };
  if (digest(corePackageBytes) !== manifest.corePackage.sha256 || !jsonEquals(corePackageBytes, expectedCorePackage)) {
    fail("executor_v2_core_package_invalid");
  }

  await validateModuleClosure({ workerRoot, coreRoot, manifest });
  return true;
}

async function validateModuleClosure({ workerRoot, coreRoot, manifest }) {
  const allowlisted = new Set(EXPECTED_EXTERNAL_PACKAGES);
  const discovered = new Set();
  const queue = [PUBLIC_AUDIT_EXECUTOR_V2_ENTRYPOINT];
  const externalPackages = new Set();
  const nodeBuiltins = new Set();
  while (queue.length) {
    const file = queue.shift();
    if (discovered.has(file)) continue;
    discovered.add(file);
    if (!PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES.includes(file)) fail("executor_v2_worker_import_invalid");
    const source = (await readSafeFile(workerRoot, file, "executor_v2_worker_hash_invalid")).toString("utf8");
    for (const specifier of importSpecifiers(source)) {
      if (specifier.startsWith(".")) {
        const target = normalizeRelativeSpecifier(file, specifier);
        if (!target || !PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES.includes(target)) fail("executor_v2_worker_import_invalid");
        queue.push(target);
      } else if (specifier.startsWith("node:")) {
        nodeBuiltins.add(specifier);
      } else if (allowlisted.has(specifier)) {
        externalPackages.add(specifier);
      } else {
        fail("executor_v2_worker_import_invalid");
      }
    }
  }
  const coreRootFiles = new Set(PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES);
  for (const coreFile of PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES) {
    const source = (await readSafeFile(coreRoot, coreFile, "executor_v2_core_hash_invalid")).toString("utf8");
    for (const specifier of importSpecifiers(source)) {
      if (specifier.startsWith(".")) {
        const target = normalizeRelativeSpecifier(coreFile, specifier);
        if (!target || !coreRootFiles.has(target)) fail("executor_v2_core_import_invalid");
      } else if (specifier.startsWith("node:")) {
        nodeBuiltins.add(specifier);
      } else {
        fail("executor_v2_core_import_invalid");
      }
    }
  }
  if (!sameStrings([...discovered].sort(), [...PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES].sort())) fail("executor_v2_worker_inventory_invalid");
  if (!sameStrings([...externalPackages].sort(), EXPECTED_EXTERNAL_PACKAGES)) fail("executor_v2_worker_external_import_invalid");
  if (!sameStrings([...nodeBuiltins].sort(), [...EXPECTED_NODE_BUILTINS].sort())) fail("executor_v2_worker_builtin_import_invalid");
  if (!sameStrings(manifest.externalModules, EXPECTED_EXTERNAL_PACKAGES) ||
      !sameStrings(manifest.nodeBuiltins, [...EXPECTED_NODE_BUILTINS].sort())) fail("executor_v2_worker_import_manifest_invalid");
}

function importSpecifiers(source) {
  const found = [];
  const pattern = /\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/gu;
  for (const match of source.matchAll(pattern)) found.push(match[1] ?? match[2] ?? match[3]);
  return found;
}

function normalizeRelativeSpecifier(fromFile, specifier) {
  if (!specifier.endsWith(".js") || specifier.includes("\\") || specifier.startsWith("//")) return null;
  const target = resolve("/worker", dirname(fromFile), specifier);
  const normalized = relative("/worker", target).split(sep).join("/");
  if (normalized.startsWith("../") || normalized === ".." || normalized.startsWith("/")) return null;
  return normalized;
}

async function copyHashedFile(sourcePath, destinationPath, sourceRoot) {
  const rootRealPath = await realpath(sourceRoot);
  const entry = await lstat(sourcePath).catch(() => null);
  if (!entry?.isFile() || entry.isSymbolicLink()) fail("executor_v2_source_entry_invalid");
  const sourceRealPath = await realpath(sourcePath);
  if (!sourceRealPath.startsWith(`${rootRealPath}/`)) fail("executor_v2_source_path_invalid");
  const handle = await open(sourcePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let contents;
  try {
    const opened = await handle.stat();
    if (!opened.isFile()) fail("executor_v2_source_entry_invalid");
    contents = await handle.readFile();
  } finally { await handle.close(); }
  await writeNewFile(destinationPath, contents);
  return digest(contents);
}

async function writeNewFile(path, contents) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, contents, { flag: "wx", mode: 0o600 });
}

async function assertExactFiles(directory, expected, code) {
  await requireDirectory(directory, code);
  const entries = await readdir(directory, { withFileTypes: true });
  if (entries.length !== expected.length || entries.some((entry) => !entry.isFile() || entry.isSymbolicLink()) ||
      !sameStrings(entries.map(({ name }) => name).sort(), [...expected].sort())) fail(code);
}

async function assertExactRuntimeTree(root) {
  await requireDirectory(root, "executor_v2_runtime_context_invalid");
  const expectedFiles = new Set([
    "apps/desarrollo-seguro/worker/package.json",
    ...PUBLIC_AUDIT_EXECUTOR_V2_WORKER_MODULES.map((file) => `apps/desarrollo-seguro/worker/dist/${file}`),
    "node_modules/@desarrolloseguro/core/package.json",
    ...PUBLIC_AUDIT_EXECUTOR_V2_CORE_FILES.map((file) => `node_modules/@desarrolloseguro/core/${file}`),
  ]);
  const expectedDirectories = new Set([
    "apps",
    "apps/desarrollo-seguro",
    "apps/desarrollo-seguro/worker",
    "apps/desarrollo-seguro/worker/dist",
    "node_modules",
    "node_modules/@desarrolloseguro",
    "node_modules/@desarrolloseguro/core",
    "node_modules/@desarrolloseguro/core/dist",
  ]);
  const files = new Set();
  const directories = new Set();
  await collect(root, "");
  if (!sameStrings([...files].sort(), [...expectedFiles].sort()) ||
      !sameStrings([...directories].sort(), [...expectedDirectories].sort())) {
    fail("executor_v2_runtime_context_inventory_invalid");
  }

  async function collect(parent, prefix) {
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) fail("executor_v2_runtime_context_inventory_invalid");
      if (entry.isDirectory()) {
        directories.add(path);
        await collect(join(parent, entry.name), path);
      } else if (entry.isFile()) {
        files.add(path);
      } else {
        fail("executor_v2_runtime_context_inventory_invalid");
      }
    }
  }
}

async function assertFileHash(root, relativePath, expectedHash, code) {
  if (typeof relativePath !== "string" || typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/u.test(expectedHash)) fail(code);
  const contents = await readSafeFile(root, relativePath, code);
  if (digest(contents) !== expectedHash) fail(code);
}

async function readSafeFile(root, relativePath, code) {
  if (typeof relativePath !== "string" || relativePath.startsWith("/") || relativePath.includes("\\") ||
      relativePath.split("/").some((part) => part === ".." || part === "")) fail(code);
  const rootRealPath = await realpath(root).catch(() => null);
  if (!rootRealPath) fail(code);
  const path = resolve(rootRealPath, relativePath);
  if (!path.startsWith(`${rootRealPath}${sep}`)) fail(code);
  const entry = await lstat(path).catch(() => null);
  if (!entry?.isFile() || entry.isSymbolicLink()) fail(code);
  const realPath = await realpath(path);
  if (!realPath.startsWith(`${rootRealPath}${sep}`)) fail(code);
  try { return await readFile(path); }
  catch { fail(code); }
}

async function requireDirectory(path, code) {
  const entry = await lstat(path).catch(() => null);
  if (!entry?.isDirectory() || entry.isSymbolicLink()) fail(code);
}

function validateInputs(workerDist, coreDist, contextRoot, coreVersion) {
  for (const path of [workerDist, coreDist, contextRoot]) if (typeof path !== "string" || path.length === 0) fail("executor_v2_runtime_input_invalid");
  if (typeof coreVersion !== "string" || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/u.test(coreVersion)) {
    fail("executor_v2_runtime_input_invalid");
  }
}

function jsonEquals(bytes, expected) {
  try { return JSON.stringify(JSON.parse(bytes.toString("utf8"))) === JSON.stringify(expected); }
  catch { return false; }
}

function isFileList(value) {
  return Array.isArray(value) && value.every((item) => isRecord(item) && typeof item.file === "string" && typeof item.sha256 === "string");
}
function sameStrings(actual, expected) { return Array.isArray(actual) && Array.isArray(expected) && actual.join("\0") === expected.join("\0"); }
function isRecord(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function digest(bytes) { return createHash("sha256").update(bytes).digest("hex"); }
function fail(code) { throw new Error(code); }
