import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { evaluateHooksPath, readHooksPath } from "./check-hooks-path.mjs";

const SCRIPT = resolve("scripts/check-hooks-path.mjs");

// Entorno sin variables GIT_* heredadas (un hook puede fijarlas).
function cleanEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
  return env;
}

function git(cwd, args) {
  return spawnSync("git", args, { cwd, encoding: "utf8", env: cleanEnv() });
}

async function temporaryRepository() {
  const dir = await mkdtemp(join(tmpdir(), "ds-hookspath-"));
  assert.equal(git(dir, ["init", "-q"]).status, 0);
  return dir;
}

test("acepta exactamente .husky", () => {
  assert.equal(evaluateHooksPath(".husky").ok, true);
});

test("rechaza ausencia de valor, ruta absoluta, barra final y otro directorio", () => {
  for (const value of [undefined, "/ruta/al/checkout/.husky", ".husky/", "./.husky", ".git/hooks", ""]) {
    const verdict = evaluateHooksPath(value);
    assert.equal(verdict.ok, false, `debe rechazar ${JSON.stringify(value)}`);
    assert.match(verdict.message, /git config core\.hooksPath \.husky/);
    assert.match(verdict.message, /valor actual/);
  }
});

test("readHooksPath devuelve undefined si la clave no existe y el valor configurado si existe", async () => {
  const dir = await temporaryRepository();
  try {
    assert.equal(readHooksPath(dir), undefined);
    assert.equal(git(dir, ["config", "core.hooksPath", ".husky"]).status, 0);
    assert.equal(readHooksPath(dir), ".husky");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("el CLI sale con 0 si core.hooksPath es .husky y con 1 con mensaje accionable si no lo es", async () => {
  const dir = await temporaryRepository();
  try {
    const missing = spawnSync("node", [SCRIPT], { cwd: dir, encoding: "utf8", env: cleanEnv() });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /sin valor/);

    git(dir, ["config", "core.hooksPath", "/otro/sitio"]);
    const wrong = spawnSync("node", [SCRIPT], { cwd: dir, encoding: "utf8", env: cleanEnv() });
    assert.equal(wrong.status, 1);
    assert.match(wrong.stderr, /\/otro\/sitio/);

    git(dir, ["config", "core.hooksPath", ".husky"]);
    const right = spawnSync("node", [SCRIPT], { cwd: dir, encoding: "utf8", env: cleanEnv() });
    assert.equal(right.status, 0);
    assert.match(right.stdout, /core\.hooksPath = \.husky/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
