// Escritura del sello tras un gate del pre-commit que ha pasado (completo o parcial).
// La decisión (stampRefusalReason) es pura; esta capa reúne el estado de git y escribe el fichero.

import { buildPartialStamp, buildStamp, STAMP_SCOPE, STAMP_SCOPE_PARTIAL, stampRefusalReason } from "./gate-stamp-model.mjs";
import { readStampFile, stampDirectory, writeStamp } from "./gate-stamp-store.mjs";
import {
  currentGateFingerprint,
  gitCommonDirectory,
  indexTree,
  repositoryRoot,
  workingTreeMatchesIndex,
} from "./gate-stamp-git.mjs";

// Árbol del índice antes del gate: es el que el gate valida y el que se comparará después.
export function captureTree(cwd) {
  return indexTree(cwd);
}

// Un sello parcial nunca sustituye a un sello completo del mismo (árbol, huella).
function fullStampExists(directory, { tree, fingerprint }) {
  const file = readStampFile(directory, { tree, fingerprint });
  return file.status === "ok" && file.stamp?.scope === STAMP_SCOPE;
}

// scope: { kind: "full" } o { kind: "packages", packages: [...] }; isolatedRetries: registro de repeticiones aisladas.
// Devuelve { recorded, reason, path }. Una condición que impide escribir devuelve su motivo; un error de escritura también.
export function recordGateStamp({ cwd, scope, treeBefore, isolatedRetries = [], now = Date.now() }) {
  try {
    const commonDirectory = gitCommonDirectory(cwd);
    const treeAfter = indexTree(cwd);
    const refusal = stampRefusalReason({
      scopeKind: scope.kind,
      treeBefore,
      treeAfter,
      workingTreeClean: commonDirectory !== null && treeAfter !== null && workingTreeMatchesIndex(cwd),
      commonDirectory,
    });
    if (refusal !== null) return { recorded: false, reason: refusal, path: null };

    const fingerprint = currentGateFingerprint(repositoryRoot(cwd));
    const directory = stampDirectory(commonDirectory);
    if (scope.kind === STAMP_SCOPE_PARTIAL && fullStampExists(directory, { tree: treeAfter, fingerprint })) {
      return { recorded: false, reason: "ya existe un sello completo para este árbol; no se sobrescribe", path: null };
    }
    const base = { tree: treeAfter, fingerprint, nodeVersion: process.version, createdAt: now, isolatedRetries };
    const stamp =
      scope.kind === STAMP_SCOPE
        ? buildStamp(base)
        : buildPartialStamp({ ...base, packages: scope.packages });
    const path = writeStamp(directory, stamp, fingerprint);
    return { recorded: true, reason: null, path };
  } catch (error) {
    return { recorded: false, reason: `no se pudo escribir el sello: ${error.message}`, path: null };
  }
}
