// Pruebas del adaptador git de los sellos con repositorios temporales (sin red, sin Docker).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import {
  changedFilesBetween,
  commitTree,
  currentGateFingerprint,
  gitCommonDirectory,
  indexTree,
  mergeBaseOf,
  repositoryRoot,
  workingTreeMatchesIndex,
} from "./gate-stamp-git.mjs";

// Si el proceso corre dentro de un hook de git, estas variables apuntarían al repositorio real.
for (const variable of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) {
  delete process.env[variable];
}

const created = [];
after(() => {
  for (const directory of created) rmSync(directory, { recursive: true, force: true });
});

function tempDirectory() {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "gate-stamp-git-")));
  created.push(directory);
  return directory;
}

function git(cwd, ...args) {
  const result = spawnSync(
    "git",
    ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args],
    { cwd, encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} falló: ${result.stderr}`);
  return result.stdout.trim();
}

function createRepository() {
  const root = tempDirectory();
  git(root, "init", "-q");
  git(root, "symbolic-ref", "HEAD", "refs/heads/main");
  return root;
}

function write(root, path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function commitAll(root, message) {
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", message);
  return git(root, "rev-parse", "HEAD");
}

test("fuera de un repositorio no hay directorio común ni raíz", () => {
  const outside = tempDirectory();
  assert.equal(gitCommonDirectory(outside), null);
  assert.equal(repositoryRoot(outside), null);
  assert.equal(indexTree(outside), null);
});

test("en un repositorio devuelve la raíz y el directorio común absolutos", () => {
  const root = createRepository();
  write(root, "a.txt", "a\n");
  commitAll(root, "base");
  assert.equal(repositoryRoot(root), root);
  assert.equal(gitCommonDirectory(root), join(root, ".git"));
  const subdirectory = join(root, "dir");
  mkdirSync(subdirectory);
  assert.equal(repositoryRoot(subdirectory), root);
});

test("en un worktree el directorio común es el del repositorio principal", () => {
  const root = createRepository();
  write(root, "a.txt", "a\n");
  commitAll(root, "base");
  const worktree = join(tempDirectory(), "wt");
  git(root, "worktree", "add", "-q", "-b", "feature", worktree);
  const realWorktree = realpathSync(worktree);
  assert.equal(gitCommonDirectory(realWorktree), join(root, ".git"));
  assert.equal(repositoryRoot(realWorktree), realWorktree);
});

test("indexTree sigue al índice: cambia al añadir un fichero y coincide con write-tree", () => {
  const root = createRepository();
  write(root, "a.txt", "a\n");
  commitAll(root, "base");
  const before = indexTree(root);
  write(root, "b.txt", "b\n");
  git(root, "add", "b.txt");
  const after = indexTree(root);
  assert.notEqual(after, before);
  assert.equal(after, git(root, "write-tree"));
});

test("workingTreeMatchesIndex distingue árbol limpio de cambios sin preparar", () => {
  const root = createRepository();
  write(root, "a.txt", "a\n");
  commitAll(root, "base");
  assert.equal(workingTreeMatchesIndex(root), true);
  write(root, "a.txt", "cambio\n");
  assert.equal(workingTreeMatchesIndex(root), false);
});

test("commitTree devuelve el árbol de un commit y null si el objeto no existe", () => {
  const root = createRepository();
  write(root, "a.txt", "a\n");
  const head = commitAll(root, "base");
  assert.equal(commitTree(root, head), git(root, "rev-parse", "HEAD^{tree}"));
  assert.equal(commitTree(root, "0".repeat(40)), null);
  assert.equal(commitTree(root, "referencia-inexistente"), null);
});

test("mergeBaseOf devuelve el punto de bifurcación y null para refs ausentes", () => {
  const root = createRepository();
  write(root, "a.txt", "a\n");
  const base = commitAll(root, "base");
  git(root, "checkout", "-q", "-b", "feature");
  write(root, "f.txt", "f\n");
  commitAll(root, "feature");
  git(root, "checkout", "-q", "main");
  write(root, "m.txt", "m\n");
  commitAll(root, "main avanza");
  assert.equal(mergeBaseOf(root, "feature", "main"), base);
  assert.equal(mergeBaseOf(root, "feature", "origin/main"), null);
});

test("changedFilesBetween lista modificados, borrados, añadidos y renombrados como borrado+alta", () => {
  const root = createRepository();
  write(root, "a.txt", "a\n");
  write(root, "c.txt", "c\n");
  write(root, "d.txt", "d\n");
  const base = commitAll(root, "base");
  write(root, "a.txt", "a2\n");
  unlinkSync(join(root, "c.txt"));
  git(root, "mv", "d.txt", "e.txt");
  write(root, "dir/b.txt", "b\n");
  const tip = commitAll(root, "tip");
  assert.deepEqual(changedFilesBetween(root, base, tip), ["a.txt", "c.txt", "d.txt", "dir/b.txt", "e.txt"]);
  assert.equal(changedFilesBetween(root, base, "referencia-inexistente"), null);
});

// Hallazgo pendiente: changedFilesBetween usa `git diff --name-only` sin -z; git cita las rutas no ASCII
// (p. ej. "docs/\303\261andu.md" entre comillas) y la lista deja de contener la ruta real.
test(
  "changedFilesBetween devuelve rutas no ASCII tal cual",
  { todo: "BUG: git diff --name-only sin -z cita rutas no ASCII; falta -z en gate-stamp-git.mjs" },
  () => {
    const root = createRepository();
    write(root, "a.txt", "a\n");
    const base = commitAll(root, "base");
    write(root, "docs/ñandú.md", "x\n");
    const tip = commitAll(root, "tip");
    assert.deepEqual(changedFilesBetween(root, base, tip), ["docs/ñandú.md"]);
  },
);

test("la huella de gate cambia con ficheros de entrada y no con documentación", () => {
  const root = createRepository();
  write(root, "package.json", "{}\n");
  write(root, "apps/web/package.json", "{\"name\":\"web\"}\n");
  write(root, "scripts/pre-commit-scope.mjs", "export {};\n");
  write(root, "doc/readme.md", "uno\n");
  commitAll(root, "base");
  const baseline = currentGateFingerprint(root);
  assert.equal(currentGateFingerprint(root), baseline, "la huella es determinista");

  write(root, "doc/readme.md", "dos\n");
  assert.equal(currentGateFingerprint(root), baseline, "la documentación no forma parte de la huella");

  write(root, "scripts/pre-commit-scope.mjs", "export const x = 1;\n");
  const changedScript = currentGateFingerprint(root);
  assert.notEqual(changedScript, baseline);

  write(root, "scripts/pre-commit-scope.mjs", "export {};\n");
  assert.equal(currentGateFingerprint(root), baseline, "restaurar el contenido restaura la huella");

  write(root, "apps/web/package.json", "{\"name\":\"web\",\"private\":true}\n");
  assert.notEqual(currentGateFingerprint(root), baseline, "un package.json versionado cuenta");
});

test("un fichero de entrada borrado cambia la huella frente a presente", () => {
  const root = createRepository();
  write(root, "package.json", "{}\n");
  write(root, "scripts/pre-commit-scope.mjs", "export {};\n");
  commitAll(root, "base");
  const present = currentGateFingerprint(root);
  unlinkSync(join(root, "scripts/pre-commit-scope.mjs"));
  assert.notEqual(currentGateFingerprint(root), present);
});
