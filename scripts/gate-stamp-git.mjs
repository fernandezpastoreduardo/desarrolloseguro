// Adaptador de git para los sellos. Todas las llamadas usan argumentos separados (sin shell).

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { GATE_INPUT_FILES, computeFingerprint, isGateInputPath } from "./gate-stamp-model.mjs";

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  return { ok: result.status === 0, status: result.status, stdout: result.stdout ?? "" };
}

function firstLine(output) {
  return output.trim().split("\n")[0] ?? "";
}

// Directorio común del repositorio (compartido por worktrees), o null si no hay git o no es repo.
export function gitCommonDirectory(cwd) {
  const result = git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (!result.ok) return null;
  const path = firstLine(result.stdout);
  return path && isAbsolute(path) ? path : null;
}

export function repositoryRoot(cwd) {
  const result = git(cwd, ["rev-parse", "--show-toplevel"]);
  return result.ok ? firstLine(result.stdout) : null;
}

// Árbol del índice (lo que va a contener el próximo commit), o null si no se puede calcular.
export function indexTree(cwd) {
  const result = git(cwd, ["write-tree"]);
  return result.ok ? firstLine(result.stdout) : null;
}

// Ancestro común de dos commits, o null si no existe (ref ausente, sin historia común o sin git).
export function mergeBaseOf(cwd, left, right) {
  const result = git(cwd, ["merge-base", left, right]);
  return result.ok ? firstLine(result.stdout) : null;
}

// Lista separada por NUL (salida con -z): rutas literales, sin comillas ni recorte de espacios.
function nulSeparatedPaths(output) {
  return output.split("\0").filter(Boolean);
}

// Ficheros que cambian entre base y tip (sin detección de renombrados), o null si git no puede calcularlo.
export function changedFilesBetween(cwd, base, tip) {
  const result = git(cwd, ["diff", "--name-only", "-z", "--no-renames", base, tip]);
  if (!result.ok) return null;
  return nulSeparatedPaths(result.stdout);
}

// Ficheros del índice que cambiaría el próximo commit, o null si git no puede leerlos.
// Sin detección de renombrados: un git mv de paquete a doc/ aparece como borrado en el paquete y alta en doc/.
export function stagedFiles(cwd) {
  const result = git(cwd, ["diff", "--cached", "-z", "--name-only", "--no-renames", "--diff-filter=ACMRD"]);
  if (!result.ok) return null;
  return nulSeparatedPaths(result.stdout);
}

// Árbol de un commit, o null si el objeto no existe o no es un commit.
export function commitTree(cwd, sha) {
  const result = git(cwd, ["rev-parse", "--verify", "--quiet", `${sha}^{tree}`]);
  return result.ok ? firstLine(result.stdout) : null;
}

// true si no hay diferencias entre el árbol de trabajo y el índice en ficheros versionados.
export function workingTreeMatchesIndex(cwd) {
  const result = git(cwd, ["diff", "--quiet"]);
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  throw new Error("git diff --quiet no pudo ejecutarse");
}

function readWorkingFile(root, path) {
  try {
    return readFileSync(join(root, path));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

// Huella del gate con el contenido del árbol de trabajo: ficheros fijos del gate más los
// package.json versionados. Un fichero ausente cuenta como ausente.
export function currentGateFingerprint(root) {
  const listed = git(root, ["ls-files", "-z"]);
  if (!listed.ok) throw new Error("git ls-files no pudo ejecutarse");
  const paths = new Set(GATE_INPUT_FILES);
  for (const path of listed.stdout.split("\0")) {
    if (path && isGateInputPath(path)) paths.add(path);
  }
  const files = [];
  for (const path of paths) {
    files.push({ path, content: readWorkingFile(root, path) });
  }
  return computeFingerprint({ nodeVersion: process.version, files });
}
