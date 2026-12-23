// Prueba de agentic-guidelines/desarrollo-seguro/tools/ds-prep-worktree.sh: la reescritura de
// .pnpm-workspace-state-v1.json cambia la ruta absoluta del checkout principal por la del worktree,
// con y sin la cadena «desarrolloseguro.worktrees» en la ruta, y con metacaracteres en la ruta.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const PREP = resolve("agentic-guidelines/desarrollo-seguro/tools/ds-prep-worktree.sh");
const IDENTITY = {
  GIT_AUTHOR_NAME: "Prueba",
  GIT_AUTHOR_EMAIL: "prueba@example.invalid",
  GIT_COMMITTER_NAME: "Prueba",
  GIT_COMMITTER_EMAIL: "prueba@example.invalid",
};

function cleanEnv() {
  const env = { ...process.env, ...IDENTITY };
  for (const key of Object.keys(env)) {
    if (key.startsWith("GIT_") && !(key in IDENTITY)) delete env[key];
  }
  return env;
}

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: cleanEnv() });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
}

// Checkout principal en <root>/main con commit, dependencias falsas y un estado de pnpm
// que apunta a su ruta absoluta (como tras un pnpm install original).
async function fixture(main) {
  await mkdir(join(main, "node_modules"), { recursive: true });
  for (const pkg of ["core", "persistence", "worker"]) {
    const bin = join(main, "apps", "desarrollo-seguro", pkg, "node_modules", ".bin");
    await mkdir(bin, { recursive: true });
    const tsc = join(bin, "tsc");
    await writeFile(tsc, "#!/bin/sh\nexit 0\n");
    await chmod(tsc, 0o755);
  }
  // Paquetes versionados (el script enlaza sus node_modules y compila dist en cada uno).
  for (const pkg of ["core", "persistence", "worker"]) {
    await writeFile(join(main, "apps", "desarrollo-seguro", pkg, "package.json"), "{}\n");
  }
  git(main, ["-c", "init.defaultBranch=main", "init", "-q", "."]);
  git(main, ["add", "apps"]);
  git(main, ["commit", "-q", "-m", "fixture"]);
  const state = JSON.stringify({ root: main, extra: join(main, "node_modules", ".pnpm") });
  await writeFile(join(main, "node_modules", ".pnpm-workspace-state-v1.json"), state);
  return main;
}

// extra: variables adicionales (p. ej. DS_MAIN_CHECKOUT) para el script.
function prep(root, name, extra = {}) {
  const result = spawnSync("bash", [PREP, name, `fix/${name}`, "HEAD"], {
    encoding: "utf8",
    env: { ...cleanEnv(), DS_WORKTREES_ROOT: root, ...extra },
  });
  assert.equal(result.status, 0, `prep: ${result.stdout}\n${result.stderr}`);
  return join(root, name);
}

async function scenario(root, name) {
  const main = await fixture(join(root, "main"));
  const wt = prep(root, name);
  const rewritten = await readFile(join(wt, "node_modules", ".pnpm-workspace-state-v1.json"), "utf8");
  assert.equal(rewritten.includes(main), false, "no debe quedar la ruta del checkout principal");
  assert.equal(
    rewritten,
    JSON.stringify({ root: wt, extra: join(wt, "node_modules", ".pnpm") }),
  );
  return rewritten;
}

test("reescribe la ruta del checkout principal cuando la ruta contiene desarrolloseguro.worktrees", async () => {
  const base = await mkdtemp(join(tmpdir(), "ds-prep-wt-mac-"));
  try {
    const root = join(base, "Proyectos", "desarrolloseguro.worktrees");
    await mkdir(root, { recursive: true });
    await scenario(root, "tools-paths");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("reescribe la ruta del checkout principal en rutas sin desarrolloseguro.worktrees y con metacaracteres", async () => {
  const base = await mkdtemp(join(tmpdir(), "ds-prep-wt-linux-"));
  try {
    // Carpeta con &, ., [ y * para comprobar el escape de sed.
    const root = join(base, "srv", "ds-wt.&[x]*");
    await mkdir(root, { recursive: true });
    await scenario(root, "wt-a");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("usa DS_MAIN_CHECKOUT cuando el checkout principal está fuera de DS_WORKTREES_ROOT", async () => {
  const base = await mkdtemp(join(tmpdir(), "ds-prep-wt-main-"));
  try {
    // Como en WSL: install en <base>/srv/ds y worktrees en <base>/srv/ds-wt.
    const main = join(base, "srv", "ds");
    const root = join(base, "srv", "ds-wt");
    await mkdir(root, { recursive: true });
    await fixture(main);
    const wt = prep(root, "tools-main", { DS_MAIN_CHECKOUT: main });
    const rewritten = await readFile(join(wt, "node_modules", ".pnpm-workspace-state-v1.json"), "utf8");
    // /srv/ds es prefijo de /srv/ds-wt: se compara la ruta entrecomillada para no dar falsos positivos.
    assert.equal(rewritten.includes(JSON.stringify(main)), false, "no debe quedar la ruta del checkout principal");
    assert.equal(
      rewritten,
      JSON.stringify({ root: wt, extra: join(wt, "node_modules", ".pnpm") }),
    );
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
