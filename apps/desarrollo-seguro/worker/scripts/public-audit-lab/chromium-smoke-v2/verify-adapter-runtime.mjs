import { createHash } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { URL } from "node:url";
import process from "node:process";

const EXPECTED_WORKER_MODULES = Object.freeze([
  "public-audit-capture-playwright-checkpoint-bridge-v2.js",
  "public-audit-capture-producer-v2.js",
  "public-audit-capture-playwright-cdp-adapter-v2.js",
  "public-audit-cdp-observation-v2.js",
  "public-audit-navigation-facts-capture-v2.js",
  "public-audit-capture-facts-row-budget-v2.js",
  "public-audit-capture-budget-ledger-v2.js",
]);
const EXPECTED_RUNTIME_SCRIPTS = Object.freeze([
  "browser-entrypoint.mjs", "build-stage.mjs", "chromium-scenarios.mjs", "fixture-entrypoint.mjs", "https-fixture.mjs", "nss-bootstrap.mjs",
  "playwright-package-tree-hash.mjs", "proxy-entrypoint.mjs", "proxy-policy.mjs", "proxy-server.mjs", "diagnostic-contract.mjs", "verify-adapter-runtime.mjs", "verify-playwright-bundle.mjs",
]);
const EXPECTED_CORE_FILES = Object.freeze(["dist/lab-entry.js", "dist/scan-policy.js", "dist/scan-target-url.js", "dist/security-header-evidence.js"]);
const SAFE_FAILURE_CODES = new Set([
  "chromium_smoke_adapter_runtime_manifest_invalid",
  "chromium_smoke_adapter_runtime_inventory_invalid",
  "chromium_smoke_adapter_runtime_symlink_invalid",
  "chromium_smoke_adapter_script_inventory_invalid",
  "chromium_smoke_adapter_script_hash_invalid",
  "chromium_smoke_adapter_worker_package_invalid",
  "chromium_smoke_adapter_worker_inventory_invalid",
  "chromium_smoke_adapter_worker_hash_invalid",
  "chromium_smoke_adapter_core_package_invalid",
  "chromium_smoke_adapter_core_entry_invalid",
  "chromium_smoke_adapter_core_inventory_invalid",
  "chromium_smoke_adapter_core_hash_invalid",
  "chromium_smoke_adapter_runtime_import_invalid",
]);

function digest(contents) {
  return createHash("sha256").update(contents).digest("hex");
}

async function collectJavaScriptFiles(directory, relativeDirectory = "") {
  const files = [];
  const entries = await readdir(resolve(directory, relativeDirectory), { withFileTypes: true });
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.isSymbolicLink()) throw new Error("chromium_smoke_adapter_runtime_symlink_invalid");
    const relative = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await collectJavaScriptFiles(directory, relative));
    else if (entry.isFile() && entry.name.endsWith(".js")) files.push(relative);
    else throw new Error("chromium_smoke_adapter_runtime_inventory_invalid");
  }
  return files;
}

export async function verifyChromiumSmokeAdapterRuntime(root = new URL(".", import.meta.url)) {
  const runtimeRoot = resolve(root instanceof URL ? root.pathname : root);
  const manifest = JSON.parse(await readFile(resolve(runtimeRoot, "public-audit-adapter-runtime-manifest.json"), "utf8"));
  if (manifest.formatVersion !== 1 || manifest.workerModuleType !== "module") throw new Error("chromium_smoke_adapter_runtime_manifest_invalid");
  const workerPackageBytes = await readFile(resolve(runtimeRoot, "adapter-runtime/package.json"));
  if (JSON.parse(workerPackageBytes.toString("utf8")).type !== "module" || digest(workerPackageBytes) !== manifest.workerPackage.sha256) {
    throw new Error("chromium_smoke_adapter_worker_package_invalid");
  }
  const nestedScriptDirectory = resolve(runtimeRoot, "scripts/public-audit-lab/chromium-smoke-v2");
  let scriptDirectory = runtimeRoot;
  try {
    const nestedEntries = await readdir(nestedScriptDirectory, { withFileTypes: true });
    if (nestedEntries.length > 0) scriptDirectory = nestedScriptDirectory;
  } catch { /* The Dockerfile flattens the curated script directory into image root. */ }
  const actualScripts = (await readdir(scriptDirectory)).filter((file) => file.endsWith(".mjs")).sort();
  const listedScripts = manifest.scripts.map(({ file }) => file).sort();
  if (actualScripts.join("\0") !== [...EXPECTED_RUNTIME_SCRIPTS].sort().join("\0") ||
      listedScripts.join("\0") !== actualScripts.join("\0")) throw new Error("chromium_smoke_adapter_script_inventory_invalid");
  for (const item of manifest.scripts) {
    if (digest(await readFile(resolve(scriptDirectory, item.file))) !== item.sha256) throw new Error("chromium_smoke_adapter_script_hash_invalid");
  }
  if (manifest.workerModules.map(({ file }) => file).join("\0") !== EXPECTED_WORKER_MODULES.join("\0")) throw new Error("chromium_smoke_adapter_worker_inventory_invalid");
  const workerDirectory = resolve(runtimeRoot, "adapter-runtime/worker");
  const actualWorkerFiles = (await readdir(workerDirectory)).sort();
  if (actualWorkerFiles.join("\0") !== [...EXPECTED_WORKER_MODULES].sort().join("\0")) throw new Error("chromium_smoke_adapter_worker_inventory_invalid");
  for (const item of manifest.workerModules) {
    if (digest(await readFile(resolve(workerDirectory, item.file))) !== item.sha256) throw new Error("chromium_smoke_adapter_worker_hash_invalid");
  }

  const coreRoot = resolve(runtimeRoot, "node_modules/@desarrolloseguro/core");
  const corePackageBytes = await readFile(resolve(coreRoot, "package.json"));
  const corePackage = JSON.parse(corePackageBytes.toString("utf8"));
  if (corePackage.name !== "@desarrolloseguro/core" || corePackage.version !== manifest.corePackage.version ||
      corePackage.type !== "module" || corePackage.exports?.["."] !== "./dist/lab-entry.js" ||
      digest(corePackageBytes) !== manifest.corePackage.sha256) throw new Error("chromium_smoke_adapter_core_package_invalid");
  const coreFiles = await collectJavaScriptFiles(resolve(coreRoot, "dist"));
  const listedCoreFiles = manifest.coreFiles.map(({ file }) => file.replace(/^dist\//u, "")).sort();
  if (manifest.coreFiles.map(({ file }) => file).join("\0") !== EXPECTED_CORE_FILES.join("\0") ||
      coreFiles.join("\0") !== listedCoreFiles.join("\0")) throw new Error("chromium_smoke_adapter_core_inventory_invalid");
  for (const item of manifest.coreFiles) {
    const filePath = resolve(coreRoot, item.file);
    if (!item.file.startsWith("dist/") || !filePath.startsWith(`${resolve(coreRoot, "dist")}/`) ||
        digest(await readFile(filePath)) !== item.sha256) {
      throw new Error("chromium_smoke_adapter_core_hash_invalid");
    }
  }
  const coreStats = await stat(resolve(coreRoot, "dist/lab-entry.js"));
  if (!coreStats.isFile()) throw new Error("chromium_smoke_adapter_core_entry_invalid");
  // Hash and inventory checks intentionally finish before importing worker/Core code.
  const [bridgeModule, producerModule, adapterModule, rowBudgetModule, ledgerModule, coreModule] = await Promise.all([
    import(pathToFileURL(resolve(workerDirectory, EXPECTED_WORKER_MODULES[0])).href),
    import(pathToFileURL(resolve(workerDirectory, EXPECTED_WORKER_MODULES[1])).href),
    import(pathToFileURL(resolve(workerDirectory, EXPECTED_WORKER_MODULES[2])).href),
    import(pathToFileURL(resolve(workerDirectory, EXPECTED_WORKER_MODULES[5])).href),
    import(pathToFileURL(resolve(workerDirectory, EXPECTED_WORKER_MODULES[6])).href),
    import(pathToFileURL(resolve(coreRoot, "dist/lab-entry.js")).href),
  ]);
  if (typeof coreModule.normalizeHostname !== "function" || typeof coreModule.parseScanTargetUrl !== "function" ||
      typeof coreModule.assessSecurityHeaders !== "function" ||
      typeof bridgeModule.createPublicAuditCapturePlaywrightCheckpointBridgeV2 !== "function" ||
      typeof producerModule.producePublicAuditCaptureCheckpointV2 !== "function" ||
      typeof adapterModule.createPublicAuditCapturePlaywrightCdpAdapterV2 !== "function" ||
      typeof rowBudgetModule.createPublicAuditCaptureFactsRowBudgetV2 !== "function" ||
      typeof ledgerModule.createPublicAuditCaptureBudgetLedgerV2 !== "function") throw new Error("chromium_smoke_adapter_runtime_import_invalid");
  return { verified: true, code: "adapter_runtime_verified" };
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  verifyChromiumSmokeAdapterRuntime().then(() => {}).catch((error) => {
    const code = error instanceof Error && SAFE_FAILURE_CODES.has(error.message)
      ? error.message
      : "chromium_smoke_adapter_runtime_import_invalid";
    process.stderr.write(`${code}\n`);
    process.exitCode = 1;
  });
}
