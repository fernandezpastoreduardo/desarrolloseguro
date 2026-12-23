// Prueba de integración con un repositorio git temporal real: pre-commit (escritura del sello),
// pre-push (salto o ejecución de quality:check), amend, lockfile, push con borrados y sin git.
// pnpm se sustituye por un binario falso que anota los subcomandos recibidos.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const REPOSITORY = resolve(fileURLToPath(new URL("..", import.meta.url)));
const ZERO = "0".repeat(40);

function sh(cwd, env, command, args, input) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8", input });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "ds-pre-push-gate-"));
  const repo = join(root, "repo");
  const bin = join(root, "bin");
  const log = join(root, "pnpm.log");
  mkdirSync(repo);
  mkdirSync(bin);
  for (const entry of ["scripts", ".husky", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
    cpSync(join(REPOSITORY, entry), join(repo, entry), { recursive: true });
  }
  writeFileSync(join(bin, "pnpm"), `#!/usr/bin/env sh\nprintf "%s\\n" "$*" >> "${log}"\nexit 0\n`);
  chmodSync(join(bin, "pnpm"), 0o755);
  const env = {
    ...process.env,
    PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
    TMPDIR: join(root, "tmp"),
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "test@example.invalid",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "test@example.invalid",
  };
  mkdirSync(env.TMPDIR);
  const git = (...args) => sh(repo, env, "git", ["-c", "commit.gpgsign=false", ...args]);
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "--no-verify", "-m", "base");
  const commands = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : []);
  const resetCommands = () => rmSync(log, { force: true });
  const head = () => git("rev-parse", "HEAD").stdout.trim();
  const stampDirectory = join(repo, ".git", "ds-gate-stamps");
  const stampCount = () => (existsSync(stampDirectory) ? (readdirOrEmpty(stampDirectory)).length : 0);
  const pushHook = (localSha, localRef = "refs/heads/main") =>
    sh(repo, env, "sh", [".husky/pre-push"], `${localRef} ${localSha} ${localRef} ${ZERO}\n`);
  const commit = (message, extraArgs = []) =>
    sh(repo, env, "git", ["-c", "core.hooksPath=.husky", "-c", "commit.gpgsign=false", "commit", "-q", ...extraArgs, "-m", message]);
  return { root, repo, env, git, commands, resetCommands, head, stampCount, pushHook, commit, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function readdirOrEmpty(directory) {
  return spawnSync("ls", ["-A", directory], { encoding: "utf8" }).stdout.split("\n").filter(Boolean);
}

test("commit con alcance full escribe sello y el push posterior omite quality:check", () => {
  const f = fixture();
  try {
    writeFileSync(join(f.repo, "scripts", "extra-check.mjs"), "export {};\n");
    f.git("add", "scripts/extra-check.mjs");
    const commit = f.commit("feat: script de prueba");
    assert.equal(commit.status, 0, commit.stderr);
    assert.deepEqual(f.commands(), ["quality:check"]);
    assert.equal(f.stampCount(), 1);

    f.resetCommands();
    const push = f.pushHook(f.head());
    assert.equal(push.status, 0, push.stderr);
    assert.deepEqual(f.commands(), ["migrations:check"]);
    assert.match(push.stdout, /sello válido/u);
  } finally {
    f.cleanup();
  }
});

test("sin sello el pre-push ejecuta quality:check completo", () => {
  const f = fixture();
  try {
    f.resetCommands();
    const push = f.pushHook(f.head());
    assert.equal(push.status, 0, push.stderr);
    assert.deepEqual(f.commands(), ["migrations:check", "quality:check"]);
  } finally {
    f.cleanup();
  }
});

test("cambiar el lockfile invalida el sello; revertirlo lo restablece", () => {
  const f = fixture();
  try {
    writeFileSync(join(f.repo, "scripts", "extra-check.mjs"), "export {};\n");
    f.git("add", "scripts/extra-check.mjs");
    assert.equal(f.commit("feat: script").status, 0);
    const lockfile = join(f.repo, "pnpm-lock.yaml");
    const original = readFileSync(lockfile, "utf8");

    writeFileSync(lockfile, `${original}\n# cambio de prueba\n`);
    f.resetCommands();
    assert.equal(f.pushHook(f.head()).status, 0);
    assert.deepEqual(f.commands(), ["migrations:check", "quality:check"]);

    writeFileSync(lockfile, original);
    f.resetCommands();
    assert.equal(f.pushHook(f.head()).status, 0);
    assert.deepEqual(f.commands(), ["migrations:check"]);
  } finally {
    f.cleanup();
  }
});

function commitCoreProbe(f, name = "probe.ts") {
  mkdirSync(join(f.repo, "apps", "desarrollo-seguro", "core"), { recursive: true });
  writeFileSync(join(f.repo, "apps", "desarrollo-seguro", "core", name), "export {};\n");
  f.git("add", `apps/desarrollo-seguro/core/${name}`);
  return f.commit(`feat: core ${name}`);
}

test("commit con alcance parcial escribe sello parcial; en main el push ejecuta quality:check", () => {
  const f = fixture();
  try {
    assert.equal(commitCoreProbe(f).status, 0);
    assert.equal(f.stampCount(), 1);
    f.resetCommands();
    assert.equal(f.pushHook(f.head()).status, 0);
    assert.deepEqual(f.commands(), ["migrations:check", "quality:check"]);
  } finally {
    f.cleanup();
  }
});

test("sello parcial acepta el push de una rama de agente cuyo diff cae en el paquete del sello", () => {
  const f = fixture();
  try {
    f.git("update-ref", "refs/remotes/origin/main", "HEAD");
    assert.equal(commitCoreProbe(f).status, 0);
    f.resetCommands();
    const push = sh(f.repo, f.env, "sh", [".husky/pre-push"], `refs/heads/feat/core ${f.head()} refs/heads/feat/core ${ZERO}\n`);
    assert.equal(push.status, 0, push.stderr);
    assert.deepEqual(f.commands(), ["migrations:check"]);
    assert.match(push.stdout, /sello válido/u);
  } finally {
    f.cleanup();
  }
});

test("sello parcial sin base calculable (sin origin/main) ejecuta quality:check", () => {
  const f = fixture();
  try {
    assert.equal(commitCoreProbe(f).status, 0);
    f.resetCommands();
    const push = sh(f.repo, f.env, "sh", [".husky/pre-push"], `refs/heads/feat/core ${f.head()} refs/heads/feat/core ${ZERO}\n`);
    assert.equal(push.status, 0, push.stderr);
    assert.deepEqual(f.commands(), ["migrations:check", "quality:check"]);
    assert.match(push.stdout, /base/u);
  } finally {
    f.cleanup();
  }
});

test("sello parcial de un paquete no acepta un push que toca otro paquete", () => {
  const f = fixture();
  try {
    f.git("update-ref", "refs/remotes/origin/main", "HEAD");
    assert.equal(commitCoreProbe(f).status, 0);
    mkdirSync(join(f.repo, "apps", "desarrollo-seguro", "api"), { recursive: true });
    writeFileSync(join(f.repo, "apps", "desarrollo-seguro", "api", "x.ts"), "export {};\n");
    f.git("add", "apps/desarrollo-seguro/api/x.ts");
    assert.equal(f.commit("feat: api").status, 0);
    f.resetCommands();
    const push = sh(f.repo, f.env, "sh", [".husky/pre-push"], `refs/heads/feat/mix ${f.head()} refs/heads/feat/mix ${ZERO}\n`);
    assert.equal(push.status, 0, push.stderr);
    assert.deepEqual(f.commands(), ["migrations:check", "quality:check"]);
  } finally {
    f.cleanup();
  }
});

test("amend que solo cambia el mensaje mantiene el sello del mismo árbol", () => {
  const f = fixture();
  try {
    writeFileSync(join(f.repo, "scripts", "extra-check.mjs"), "export {};\n");
    f.git("add", "scripts/extra-check.mjs");
    assert.equal(f.commit("feat: script").status, 0);
    assert.equal(f.commit("feat: script renombrado", ["--amend"]).status, 0);
    f.resetCommands();
    assert.equal(f.pushHook(f.head()).status, 0);
    assert.deepEqual(f.commands(), ["migrations:check"]);
  } finally {
    f.cleanup();
  }
});

test("un push que solo borra refs no ejecuta quality:check", () => {
  const f = fixture();
  try {
    f.resetCommands();
    const push = sh(f.repo, f.env, "sh", [".husky/pre-push"], `(delete) ${ZERO} refs/heads/old ${f.head()}\n`);
    assert.equal(push.status, 0, push.stderr);
    assert.deepEqual(f.commands(), ["migrations:check"]);
  } finally {
    f.cleanup();
  }
});

test("sin git-common-dir el pre-push ejecuta quality:check completo", () => {
  const f = fixture();
  try {
    const plain = join(f.root, "plain");
    mkdirSync(plain);
    for (const entry of ["scripts", ".husky", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
      cpSync(join(f.repo, entry), join(plain, entry), { recursive: true });
    }
    f.resetCommands();
    const push = sh(plain, f.env, "sh", [".husky/pre-push"], `refs/heads/main ${"1".repeat(40)} refs/heads/main ${ZERO}\n`);
    assert.equal(push.status, 0, push.stderr);
    assert.deepEqual(f.commands(), ["migrations:check", "quality:check"]);
    assert.match(push.stdout, /sin git-common-dir/u);
  } finally {
    f.cleanup();
  }
});
