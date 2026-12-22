// Escritura del sello tras un quality:check completo del pre-commit.
// La decisión (stampRefusalReason) es pura; esta capa reúne el estado de git y escribe el fichero.

import { buildStamp, stampRefusalReason } from "./gate-stamp-model.mjs";
import { stampDirectory, writeStamp } from "./gate-stamp-store.mjs";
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

// Tras un gate que ha pasado. Devuelve { recorded, reason, path }. Una condición que impide
// escribir devuelve su motivo; un error de escritura también se devuelve, no se oculta.
export function recordFullGateStamp({ cwd, scopeKind, treeBefore, now = Date.now() }) {
  try {
    const commonDirectory = gitCommonDirectory(cwd);
    const treeAfter = indexTree(cwd);
    const refusal = stampRefusalReason({
      scopeKind,
      treeBefore,
      treeAfter,
      workingTreeClean: commonDirectory !== null && treeAfter !== null && workingTreeMatchesIndex(cwd),
      commonDirectory,
    });
    if (refusal !== null) return { recorded: false, reason: refusal, path: null };

    const fingerprint = currentGateFingerprint(repositoryRoot(cwd));
    const stamp = buildStamp({ tree: treeAfter, fingerprint, nodeVersion: process.version, createdAt: now });
    const path = writeStamp(stampDirectory(commonDirectory), stamp, fingerprint);
    return { recorded: true, reason: null, path };
  } catch (error) {
    return { recorded: false, reason: `no se pudo escribir el sello: ${error.message}`, path: null };
  }
}
