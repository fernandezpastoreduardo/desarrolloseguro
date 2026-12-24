import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { changedFilesBetween, stagedFiles } from "./gate-stamp-git.mjs";
import { selectPreCommitScope } from "./pre-commit-scope.mjs";

// Un hook de git exporta GIT_DIR y GIT_INDEX_FILE del repositorio real. Se eliminan para que
// todo git de estas pruebas actúe solo sobre el repositorio temporal.
for (const name of ["GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_PREFIX"]) {
  delete process.env[name];
}

// Rutas con acentos, espacios y comillas: una salida de git sin -z las devuelve entrecomilladas.
const TRICKY = ["doc/café ñandú.md", "apps/desarrollo-seguro/core/src/a b.ts", 'doc/di"ff.md'];

function git(cwd, args) {
  const result = spawnSync("git", ["-c", "commit.gpgsign=false", "-c", "user.name=prueba", "-c", "user.email=prueba@localhost", ...args], {
    cwd,
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} falló: ${result.stderr}`);
  return result.stdout;
}

// Repositorio temporal en el directorio temporal del sistema, borrado al terminar la prueba.
function withRepository(run) {
  const root = mkdtempSync(join(tmpdir(), "ds-gate-git-"));
  try {
    git(root, ["init", "-q"]);
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function commitFiles(root, files, message) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  git(root, ["add", "--", ...Object.keys(files)]);
  git(root, ["commit", "-q", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]).trim();
}

test("changedFilesBetween devuelve rutas literales con acentos, espacios y comillas", () => {
  withRepository((root) => {
    const base = commitFiles(root, { "README.md": "base\n" }, "base");
    const tip = commitFiles(
      root,
      Object.fromEntries(TRICKY.map((path) => [path, "contenido\n"])),
      "cambios con nombres difíciles",
    );
    assert.deepEqual(changedFilesBetween(root, base, tip).sort(), [...TRICKY].sort());
  });
});

test("stagedFiles devuelve rutas literales del índice con acentos, espacios y comillas", () => {
  withRepository((root) => {
    commitFiles(root, { "README.md": "base\n" }, "base");
    for (const path of TRICKY) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), "nuevo\n");
    }
    git(root, ["add", "--", ...TRICKY]);
    assert.deepEqual(stagedFiles(root).sort(), [...TRICKY].sort());
  });
});

test("stagedFiles no detecta renombrados: un git mv de paquete a doc/ aparece como borrado y alta", () => {
  withRepository((root) => {
    commitFiles(root, { "apps/desarrollo-seguro/core/src/notas.ts": "export {};\n" }, "base");
    mkdirSync(join(root, "doc"));
    git(root, ["mv", "apps/desarrollo-seguro/core/src/notas.ts", "doc/notas café.md"]);
    const staged = stagedFiles(root);
    assert.deepEqual(staged.sort(), ["apps/desarrollo-seguro/core/src/notas.ts", "doc/notas café.md"]);
    assert.deepEqual(selectPreCommitScope(staged), { kind: "packages", packages: ["core"] });
  });
});
