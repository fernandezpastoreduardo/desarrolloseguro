import { createRequire } from "node:module";
import { readFile, realpath } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
import process from "node:process";
import { chromiumSmokePackageTreeSha256 } from "./playwright-package-tree-hash.mjs";

const PLAYWRIGHT_DIAGNOSTIC_CODES = new Set([
  "playwright_bundle_manifest_invalid",
  "playwright_bundle_import_invalid",
  "playwright_bundle_package_resolution_invalid",
  "playwright_bundle_package_version_invalid",
  "playwright_bundle_package_hash_invalid",
  "playwright_bundle_verification_invalid",
]);

function safeFailure(code) {
  return new Error(PLAYWRIGHT_DIAGNOSTIC_CODES.has(code) ? code : "playwright_bundle_verification_invalid");
}

export function reduceChromiumSmokePlaywrightDiagnostic(output) {
  if (typeof output !== "string" || output.length > 64 * 1024) return "playwright_bundle_verification_invalid";
  // eslint-disable-next-line no-control-regex -- Remove terminal escapes before parsing the bounded safe marker.
  const withoutAnsi = output.replace(/\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007]*(?:\u0007|\u001B\\))/gu, "");
  for (const line of withoutAnsi.split(/\r?\n/u)) {
    try {
      const value = JSON.parse(line);
      if (value?.stage === "playwright_bundle" && value.accepted === false && PLAYWRIGHT_DIAGNOSTIC_CODES.has(value.code)) return value.code;
    } catch { /* Ignore non-JSON child output; it never leaves this reducer. */ }
  }
  return "playwright_bundle_verification_invalid";
}

export function reduceChromiumSmokePlaywrightFailureCode(error) {
  const code = error instanceof Error ? error.message : "";
  return PLAYWRIGHT_DIAGNOSTIC_CODES.has(code) ? code : "playwright_bundle_verification_invalid";
}

export async function verifyChromiumSmokePlaywrightBundle(bundleDirectory = dirname(fileURLToPath(import.meta.url))) {
  let actualPackageRoot;
  let requireFromBundle;
  let manifest;
  try {
    actualPackageRoot = await realpath(resolve(bundleDirectory, "node_modules"));
    requireFromBundle = createRequire(resolve(bundleDirectory, "verify-playwright-bundle.cjs"));
    manifest = JSON.parse(await readFile(resolve(bundleDirectory, "playwright-bundle-manifest.json"), "utf8"));
  } catch { throw safeFailure("playwright_bundle_manifest_invalid"); }
  const imageBundle = resolve(bundleDirectory) === dirname(fileURLToPath(import.meta.url));
  let playwrightModule;
  let playwrightCoreModule;
  try {
    playwrightModule = imageBundle ? await import("playwright") : await import(pathToFileURL(requireFromBundle.resolve("playwright")).href);
    playwrightCoreModule = imageBundle ? await import("playwright-core") : await import(pathToFileURL(requireFromBundle.resolve("playwright-core")).href);
  } catch { throw safeFailure("playwright_bundle_import_invalid"); }
  if (typeof (playwrightModule.chromium ?? playwrightModule.default?.chromium)?.launch !== "function" || typeof (playwrightCoreModule.chromium ?? playwrightCoreModule.default?.chromium)?.launch !== "function") throw safeFailure("playwright_bundle_import_invalid");
  for (const name of ["playwright", "playwright-core"]) {
    try {
      const entry = requireFromBundle.resolve(name);
      if (!entry.startsWith(resolve(actualPackageRoot, name))) throw safeFailure("playwright_bundle_package_resolution_invalid");
    } catch { throw safeFailure("playwright_bundle_package_resolution_invalid"); }
    let metadata;
    try { metadata = JSON.parse(await readFile(resolve(actualPackageRoot, name, "package.json"), "utf8")); }
    catch { throw safeFailure("playwright_bundle_manifest_invalid"); }
    if (metadata.version !== "1.65.0" || metadata.name !== name) throw safeFailure("playwright_bundle_package_version_invalid");
    let actualHash;
    try { actualHash = await chromiumSmokePackageTreeSha256(resolve(actualPackageRoot, name)); }
    catch { throw safeFailure("playwright_bundle_package_hash_invalid"); }
    if (actualHash !== manifest.packages?.[name]?.treeSha256) throw safeFailure("playwright_bundle_package_hash_invalid");
  }
  return { verified: true, code: "playwright_bundle_verified" };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verifyChromiumSmokePlaywrightBundle().then(() => {
    process.stdout.write('{"stage":"playwright_bundle","code":"playwright_bundle_verified","accepted":true}\n');
  }).catch((error) => {
    const code = reduceChromiumSmokePlaywrightFailureCode(error);
    process.stdout.write(`${JSON.stringify({ stage: "playwright_bundle", code, accepted: false })}\n`);
    process.exitCode = 1;
  });
}
