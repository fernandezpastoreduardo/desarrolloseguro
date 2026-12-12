import { constants } from "node:fs";
import { mkdir, open, readFile, readdir, realpath, writeFile, lstat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

const REQUIRED_PACKAGES = ["playwright", "playwright-core"];
const REQUIRED_VERSION = "1.65.0";
const EXPECTED_PACKAGE_TREE_HASHES = Object.freeze({
  playwright: "a623daab4c7001d903e67802bfa968be9d80558e76df9852320b8d08e952a294",
  "playwright-core": "9b8405c602df821a519017e4aab4e1e86e5c0e1a4866f3e0f0698f3075d9568e",
});
const EXPECTED_LOCK_INTEGRITY = Object.freeze({
  playwright: "sha512-F3AMWcR44qMBt4kq+6Kb6mX7bjGXshktKFOPULd7reED6ZJWevjbNRqysP7q+AATE9kdPEZBibex1BYsvpVoeA==",
  "playwright-core": "sha512-vNSKgH6YqtN7cdT/L334zo0a+YwkrpicyrHJlWWPIm/Q+Nn2SWInil01oT0mbu96U4GgoRtCYQD9CzJQgju+lA==",
});

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export async function chromiumSmokePackageTreeSha256(directory) {
  const hash = createHash("sha256");
  const root = await realpath(directory);
  const inside = (path) => path === root || path.startsWith(`${root}/`);
  async function visit(current, relative = "") {
    const entries = await readdir(current, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const path = join(current, entry.name);
      const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!inside(await realpath(path))) throw new Error("chromium_smoke_package_path_escape");
        hash.update(`dir\0${childRelative}\0`);
        await visit(path, childRelative);
      } else if (entry.isFile()) {
        if (!inside(await realpath(path))) throw new Error("chromium_smoke_package_path_escape");
        hash.update(`file\0${childRelative}\0`);
        const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          if (!(await handle.stat()).isFile()) throw new Error("chromium_smoke_package_file_invalid");
          hash.update(await handle.readFile());
        } finally {
          await handle.close();
        }
        hash.update("\0");
      } else if (entry.isSymbolicLink()) {
        throw new Error("chromium_smoke_package_symlink_rejected");
      } else {
        throw new Error("chromium_smoke_package_entry_unsupported");
      }
    }
  }
  await visit(directory);
  return hash.digest("hex");
}

async function copyPackageTree(sourceDirectory, destinationDirectory) {
  const root = await realpath(sourceDirectory);
  const inside = (path) => path === root || path.startsWith(`${root}/`);
  async function copyDirectory(source, destination) {
    await mkdir(destination, { recursive: false, mode: 0o700 });
    for (const entry of (await readdir(source, { withFileTypes: true })).sort((left, right) => left.name.localeCompare(right.name))) {
      const sourcePath = join(source, entry.name);
      const destinationPath = join(destination, entry.name);
      const status = await lstat(sourcePath);
      if (status.isSymbolicLink()) throw new Error("chromium_smoke_package_symlink_rejected");
      if (status.isDirectory()) {
        if (!inside(await realpath(sourcePath))) throw new Error("chromium_smoke_package_path_escape");
        await copyDirectory(sourcePath, destinationPath);
      } else if (status.isFile()) {
        if (!inside(await realpath(sourcePath))) throw new Error("chromium_smoke_package_path_escape");
        const file = await open(sourcePath, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          if (!(await file.stat()).isFile()) throw new Error("chromium_smoke_package_file_invalid");
          await writeFile(destinationPath, await file.readFile(), { flag: "wx", mode: status.mode & 0o777 });
        } finally {
          await file.close();
        }
      } else {
        throw new Error("chromium_smoke_package_entry_unsupported");
      }
    }
  }
  await copyDirectory(sourceDirectory, destinationDirectory);
}

async function findStorePackage(storeDirectory, packageName) {
  const linkName = packageName === "playwright" ? "playwright" : "playwright-core";
  const packageLinks = resolve(storeDirectory, "links/@", linkName, REQUIRED_VERSION);
  const entries = await readdir(packageLinks, { withFileTypes: true });
  const matches = entries.filter((entry) => entry.isDirectory() && /^[a-f0-9]{40,64}$/u.test(entry.name));
  if (matches.length !== 1) throw new Error("chromium_smoke_package_store_ambiguous");
  const packagePath = resolve(packageLinks, matches[0].name, "node_modules", packageName);
  const realPackagePath = await realpath(packagePath);
  const realLinkRoot = await realpath(resolve(packageLinks, matches[0].name));
  if (!realPackagePath.startsWith(`${realLinkRoot}/`)) throw new Error("chromium_smoke_package_path_escape");
  return realPackagePath;
}

function lockIntegrity(lockText, packageName) {
  const escapedName = packageName.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const expression = new RegExp(`^  ${escapedName}@${REQUIRED_VERSION}:\\n    resolution: \\{integrity: (sha512-[A-Za-z0-9+/]+=*)\\}`, "mu");
  const match = expression.exec(lockText);
  if (!match) throw new Error("chromium_smoke_lock_integrity_missing");
  return match[1];
}

export async function createChromiumSmokePlaywrightBundle({ repositoryRoot, workerDirectory, pnpmStoreDirectory }) {
  const root = resolve(repositoryRoot);
  const worker = resolve(workerDirectory);
  const store = resolve(pnpmStoreDirectory);
  const lockText = await readFile(resolve(root, "pnpm-lock.yaml"), "utf8");
  const workerPackage = JSON.parse(await readFile(resolve(worker, "package.json"), "utf8"));
  if (workerPackage.dependencies?.playwright !== REQUIRED_VERSION) throw new Error("chromium_smoke_playwright_version_mismatch");

  const packages = {};
  for (const packageName of REQUIRED_PACKAGES) {
    const sourcePath = await findStorePackage(store, packageName);
    const metadata = JSON.parse(await readFile(resolve(sourcePath, "package.json"), "utf8"));
    if (metadata.name !== packageName || metadata.version !== REQUIRED_VERSION) throw new Error("chromium_smoke_package_version_mismatch");
    if (packageName === "playwright" && metadata.dependencies?.["playwright-core"] !== REQUIRED_VERSION) throw new Error("chromium_smoke_playwright_core_mismatch");
    packages[packageName] = {
      sourcePath,
      lockIntegrity: lockIntegrity(lockText, packageName),
      version: metadata.version,
      treeSha256: await chromiumSmokePackageTreeSha256(sourcePath),
    };
    if (packages[packageName].lockIntegrity !== EXPECTED_LOCK_INTEGRITY[packageName] || packages[packageName].treeSha256 !== EXPECTED_PACKAGE_TREE_HASHES[packageName]) throw new Error("chromium_smoke_package_identity_mismatch");
  }
  const manifest = Object.freeze({
    packageVersions: Object.freeze(Object.fromEntries(REQUIRED_PACKAGES.map((name) => [name, packages[name].version]))),
    lockfileSha256: sha256(lockText),
    packages: Object.freeze(Object.fromEntries(REQUIRED_PACKAGES.map((name) => [name, Object.freeze({ lockIntegrity: packages[name].lockIntegrity, treeSha256: packages[name].treeSha256 })]))),
  });

  return Object.freeze({
    manifest,
    async copyToContext(contextDirectory) {
      const nodeModules = resolve(contextDirectory, "node_modules");
      await mkdir(nodeModules, { recursive: false, mode: 0o700 });
      for (const packageName of REQUIRED_PACKAGES) {
        await copyPackageTree(packages[packageName].sourcePath, resolve(nodeModules, packageName));
      }
      const copiedManifest = await inspectChromiumSmokePlaywrightBundle({ packageDirectory: nodeModules, lockfileSha256: manifest.lockfileSha256 });
      for (const packageName of REQUIRED_PACKAGES) {
        if (copiedManifest.packages[packageName].treeSha256 !== manifest.packages[packageName].treeSha256) throw new Error("chromium_smoke_package_copy_hash_mismatch");
      }
      await writeFile(resolve(contextDirectory, "playwright-bundle-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx", mode: 0o600 });
      return {
        packageVersions: copiedManifest.packageVersions,
        treeHashes: Object.fromEntries(REQUIRED_PACKAGES.map((name) => [name, copiedManifest.packages[name].treeSha256])),
      };
    },
  });
}

export async function inspectChromiumSmokePlaywrightBundle({ packageDirectory, lockfileSha256 }) {
  const root = resolve(packageDirectory);
  const packages = {};
  for (const packageName of REQUIRED_PACKAGES) {
    const directory = resolve(root, packageName);
    const metadata = JSON.parse(await readFile(resolve(directory, "package.json"), "utf8"));
    if (metadata.name !== packageName || metadata.version !== REQUIRED_VERSION) throw new Error("chromium_smoke_bundled_package_invalid");
    packages[packageName] = { treeSha256: await chromiumSmokePackageTreeSha256(directory) };
  }
  return { packageVersions: Object.fromEntries(REQUIRED_PACKAGES.map((name) => [name, REQUIRED_VERSION])), packages, lockfileSha256 };
}
