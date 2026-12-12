import { createRequire } from "node:module";
import { readFile, realpath } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
import process from "node:process";
import { chromiumSmokePackageTreeSha256 } from "./playwright-bundle.mjs";

export async function verifyChromiumSmokePlaywrightBundle(bundleDirectory = dirname(fileURLToPath(import.meta.url))) {
  const packageRoot = resolve(bundleDirectory, "node_modules");
  const actualPackageRoot = await realpath(packageRoot);
  const requireFromBundle = createRequire(resolve(bundleDirectory, "verify-playwright-bundle.cjs"));
  const manifest = JSON.parse(await readFile(resolve(bundleDirectory, "playwright-bundle-manifest.json"), "utf8"));
  const imageBundle = resolve(bundleDirectory) === dirname(fileURLToPath(import.meta.url));
  const playwrightModule = imageBundle ? await import("playwright") : await import(pathToFileURL(requireFromBundle.resolve("playwright")).href);
  const playwrightCoreModule = imageBundle ? await import("playwright-core") : await import(pathToFileURL(requireFromBundle.resolve("playwright-core")).href);
  if (typeof (playwrightModule.chromium ?? playwrightModule.default?.chromium)?.launch !== "function" || typeof (playwrightCoreModule.chromium ?? playwrightCoreModule.default?.chromium)?.launch !== "function") throw new Error("chromium_smoke_playwright_import_invalid");
  for (const name of ["playwright", "playwright-core"]) {
    const entry = requireFromBundle.resolve(name);
    if (!entry.startsWith(resolve(actualPackageRoot, name))) throw new Error("chromium_smoke_package_resolution_invalid");
    const metadata = JSON.parse(await readFile(resolve(actualPackageRoot, name, "package.json"), "utf8"));
    if (metadata.version !== "1.65.0" || metadata.name !== name) throw new Error("chromium_smoke_package_version_invalid");
    const actualHash = await chromiumSmokePackageTreeSha256(resolve(actualPackageRoot, name));
    if (actualHash !== manifest.packages?.[name]?.treeSha256) throw new Error("chromium_smoke_package_hash_invalid");
  }
  return { verified: true, code: "playwright_bundle_verified" };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verifyChromiumSmokePlaywrightBundle().then(() => {
    process.stdout.write('{"stage":"playwright_bundle","code":"playwright_bundle_verified","accepted":true}\n');
  }).catch(() => {
    process.stdout.write('{"stage":"playwright_bundle","code":"playwright_bundle_invalid","accepted":false}\n');
    process.exitCode = 1;
  });
}
