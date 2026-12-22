import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const ENVIRONMENT_FILE = resolve("scripts/hook-pnpm-environment.sh");
const HOOK_FILES = [".husky/pre-commit", ".husky/pre-push"].map((path) => resolve(path));
const VARIABLE = "PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN";

// Ejecuta un comando de shell con el entorno de los hooks cargado, sin heredar la variable del proceso padre.
function runWithHookEnvironment(command, cwd) {
  const env = { ...process.env };
  delete env[VARIABLE];
  delete env[VARIABLE.toLowerCase()];
  return spawnSync("sh", ["-c", `. "${ENVIRONMENT_FILE}" && ${command}`], {
    cwd,
    encoding: "utf8",
    env,
  });
}

async function projectWith(manifest) {
  const directory = await mkdtemp(join(tmpdir(), "ds-hook-pnpm-env-"));
  await writeFile(join(directory, "package.json"), JSON.stringify(manifest));
  await writeFile(join(directory, "pnpm-workspace.yaml"), "packages: []\n");
  return directory;
}

test("the hook environment sets verify-deps-before-run to error", () => {
  const result = runWithHookEnvironment(`printf %s "$${VARIABLE}"`, process.cwd());
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "error");
});

test("both hooks load the hook environment before any command that can run pnpm", async () => {
  for (const hookPath of HOOK_FILES) {
    const lines = (await readFile(hookPath, "utf8")).split("\n");
    const sourceIndex = lines.findIndex((line) => line.includes("scripts/hook-pnpm-environment.sh"));
    const firstCommandIndex = lines.findIndex((line) => /(^|\s)(pnpm|node)\s/.test(line));
    assert.notEqual(sourceIndex, -1, `${hookPath} must load the hook environment`);
    assert.notEqual(firstCommandIndex, -1, `${hookPath} must run a command`);
    assert.ok(sourceIndex < firstCommandIndex, `${hookPath} loads the environment after its first command`);
  }
});

test("a manifest with uninstalled dependencies fails without installing", async () => {
  const directory = await projectWith({
    name: "hook-env-mismatch",
    version: "1.0.0",
    private: true,
    packageManager: "pnpm@12.5.1",
    scripts: { hi: "echo RAN" },
    dependencies: { "is-even": "1.0.0" },
  });
  try {
    const result = runWithHookEnvironment("pnpm run hi", directory);
    const output = `${result.stdout}${result.stderr}`;
    assert.notEqual(result.status, 0, output);
    assert.match(output, /ERR_PNPM_VERIFY_DEPS_BEFORE_RUN|pnpm install/, output);
    assert.doesNotMatch(output, /RAN/);
    assert.equal(existsSync(join(directory, "node_modules")), false, "the hook must not create node_modules");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
