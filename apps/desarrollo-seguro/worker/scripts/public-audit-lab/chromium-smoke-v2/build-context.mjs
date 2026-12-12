import { copyFile, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createChromiumSmokePlaywrightBundle } from "./playwright-bundle.mjs";

const DOCKERFILE_RELATIVE_PATH = "scripts/public-audit-lab/images/Dockerfile.chromium-smoke-v2";
const SOURCE_RELATIVE_PATH = "scripts/public-audit-lab/chromium-smoke-v2";

export async function createChromiumSmokeBuildContext({ repositoryRoot, workerDirectory, pnpmStoreDirectory }) {
  const root = await import("node:fs/promises").then(({ mkdtemp }) => mkdtemp(join(tmpdir(), "public-audit-smoke-v2-context-")));
  let contextOwned = true;
  try {
    const dockerfile = (await readFile(resolve(workerDirectory, DOCKERFILE_RELATIVE_PATH), "utf8")).trimEnd();
    const dockerfilePath = resolve(root, "Dockerfile.chromium-smoke-v2");
    await import("node:fs/promises").then(({ writeFile }) => writeFile(dockerfilePath, `${dockerfile}\n`, { flag: "wx", mode: 0o600 }));

    const bundle = await createChromiumSmokePlaywrightBundle({ repositoryRoot, workerDirectory, pnpmStoreDirectory });
    await bundle.copyToContext(root);

    const sourceDirectory = resolve(workerDirectory, SOURCE_RELATIVE_PATH);
    const copiedSourceDirectory = resolve(root, SOURCE_RELATIVE_PATH);
    await mkdir(copiedSourceDirectory, { recursive: true, mode: 0o700 });
    const entries = await readdir(sourceDirectory, { withFileTypes: true });
    if (entries.length === 0 || entries.some((entry) => !entry.isFile() || !entry.name.endsWith(".mjs"))) throw new Error("chromium_smoke_source_inventory_invalid");
    for (const entry of entries) await copyFile(resolve(sourceDirectory, entry.name), resolve(copiedSourceDirectory, entry.name));
    if (entries.some((entry) => entry.name === "playwright-bundle-manifest.json")) throw new Error("chromium_smoke_source_manifest_collision");

    return Object.freeze({
      root,
      dockerfilePath,
      dockerfile,
      sourceFiles: entries.length,
      manifest: bundle.manifest,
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
