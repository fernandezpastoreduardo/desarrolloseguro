import { createHash } from "node:crypto";
import { lstat, open, readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { verifyChromiumSmokePlaywrightBundle } from "./chromium-smoke-v2/verify-playwright-bundle.mjs";

const ROOT = "/workspace";
const ENTRYPOINT = "/workspace/apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js";
const EXPECTED_TOP = ["apps", "node_modules", "playwright-bundle-manifest.json", "public-audit-executor-v2-image-manifest.json", "public-audit-executor-v2-runtime-manifest.json", "scripts"];

async function verifyContextManifest() {
  const manifest = JSON.parse(await readFile(join(ROOT, "public-audit-executor-v2-image-manifest.json"), "utf8"));
  if (manifest.formatVersion !== 2 || manifest.image !== "desarrolloseguro-public-audit-executor-v2" ||
      manifest.baseImage !== "mcr.microsoft.com/playwright:v1.65.0-noble@sha256:9beb546099e11f52d62e505537914870e01a67e0e6b00ae41da4775324e73dbe" ||
      manifest.entrypoint !== "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js") throw new Error("executor_v2_image_context_manifest_invalid");
  const actualTop = await readdir(ROOT);
  if (!sameStrings(actualTop, EXPECTED_TOP)) throw new Error("executor_v2_image_context_inventory_invalid");
  const actual = {};
  const actualDirectories = [];
  async function visit(directory) {
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(directory, entry.name);
      const relativePath = relative(ROOT, path).split(sep).join("/");
      if (relativePath === "public-audit-executor-v2-image-manifest.json") continue;
      const status = await lstat(path);
      if (status.isSymbolicLink()) throw new Error("executor_v2_image_context_symlink_invalid");
      if (status.isDirectory()) {
        actualDirectories.push(relativePath);
        await visit(path);
      }
      else if (status.isFile()) {
        const handle = await open(path, "r");
        try {
          if (!(await handle.stat()).isFile()) throw new Error("executor_v2_image_context_entry_invalid");
          actual[relativePath] = createHash("sha256").update(await handle.readFile()).digest("hex");
        } finally { await handle.close(); }
      } else throw new Error("executor_v2_image_context_entry_invalid");
    }
  }
  await visit(ROOT);
  const imageFiles = Object.fromEntries(Object.entries(manifest.files).filter(([path]) => path !== "Dockerfile.executor-v2"));
  const imageDirectories = manifest.directories.filter((path) => path !== "Dockerfile.executor-v2");
  if (!sameStrings(Object.keys(actual), Object.keys(imageFiles)) ||
      !sameStrings(actualDirectories, imageDirectories)) throw new Error("executor_v2_image_context_inventory_invalid");
  for (const [path, hash] of Object.entries(imageFiles)) if (actual[path] !== hash) throw new Error("executor_v2_image_context_hash_invalid");
  return manifest;
}

/** Verifies the pinned package trees and every curated context byte, then imports the compiled V2 entrypoint. */
export async function verifyLabExecutorV2Image({
  verifyPlaywright = verifyChromiumSmokePlaywrightBundle,
  verifyContext = verifyContextManifest,
  importModule = (path) => import(pathToFileURL(path).href),
} = {}) {
  try {
    await verifyContext();
    await verifyPlaywright(ROOT);
    const module = await importModule(ENTRYPOINT);
    if (typeof module.runPublicAuditCaptureExecutorEntrypointV2 !== "function") throw new Error("executor_v2_entrypoint_export_invalid");
    return { stage: "executor_v2_image", code: "executor_v2_image_verified", accepted: true };
  } catch {
    return { stage: "executor_v2_image", code: "executor_v2_image_verification_failed", accepted: false };
  }
}

function sameStrings(actual, expected) {
  const sortedActual = [...actual].sort();
  const sortedExpected = [...expected].sort();
  return sortedActual.length === sortedExpected.length && sortedActual.every((value, index) => value === sortedExpected[index]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verifyLabExecutorV2Image().then((result) => {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    if (!result.accepted) process.exitCode = 1;
  }).catch(() => {
    process.stdout.write('{"stage":"executor_v2_image","code":"executor_v2_image_verification_failed","accepted":false}\n');
    process.exitCode = 1;
  });
}
