// CLI del pre-push: decide si quality:check se ejecuta y, si hace falta, lo ejecuta en el semáforo.
// Uso desde .husky/pre-push: node scripts/pre-push-gate.mjs < lineas-de-git

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decidePrePush, isZeroSha, parsePushLines } from "./pre-push-decision.mjs";
import { inspectStamp, stampDirectory } from "./gate-stamp-store.mjs";
import { STAMP_SCOPE, STAMP_SCOPE_PARTIAL, checkPartialStamp } from "./gate-stamp-model.mjs";
import { assessPartialStamp } from "./gate-stamp-partial.mjs";
import {
  changedFilesBetween,
  commitTree,
  currentGateFingerprint,
  gitCommonDirectory,
  mergeBaseOf,
  repositoryRoot,
} from "./gate-stamp-git.mjs";

// Si la huella no se puede calcular, no hay sello válido: el pre-push ejecuta el gate completo.
function fingerprintOrNull(cwd) {
  try {
    const root = repositoryRoot(cwd);
    return root === null ? null : currentGateFingerprint(root);
  } catch {
    return null;
  }
}

// Base del push para el sello parcial: merge-base con la rama remota existente o, si es nueva, con origin/main.
function pushBase(cwd, sha, push) {
  return isZeroSha(push.remoteSha) ? mergeBaseOf(cwd, sha, "origin/main") : mergeBaseOf(cwd, sha, push.remoteSha);
}

// Sello parcial: solo vale si assessPartialStamp lo acepta para el diff real del push (git-hooks.md, regla 21).
function verifyPartial({ cwd, sha, push, tree, fingerprint, now, stamp }) {
  const verdict = checkPartialStamp(stamp, { tree, fingerprint, now });
  if (!verdict.valid) return { valid: false, reason: verdict.reason, tree };
  const base = push === undefined ? null : pushBase(cwd, sha, push);
  const diffFiles = base === null ? null : changedFilesBetween(cwd, base, sha);
  const assessment = assessPartialStamp({
    verdict,
    remoteRef: push?.remoteRef ?? "",
    base,
    diffFiles,
  });
  if (!assessment.accepted) return { valid: false, reason: assessment.reason, tree };
  return { valid: true, tree, scope: STAMP_SCOPE_PARTIAL, reason: assessment.reason };
}

// Devuelve verifyCommit(sha, push) para decidePrePush. La huella se calcula una vez por push.
export function createCommitVerifier(cwd, now = Date.now()) {
  const commonDirectory = gitCommonDirectory(cwd);
  const fingerprint = commonDirectory === null ? null : fingerprintOrNull(cwd);
  return (sha, push) => {
    if (commonDirectory === null) return { valid: false, reason: "sin git-common-dir: no hay sellos que consultar" };
    if (fingerprint === null) return { valid: false, reason: "huella de gate no calculable" };
    const tree = commitTree(cwd, sha);
    if (tree === null) return { valid: false, reason: "árbol no disponible" };
    const directory = stampDirectory(commonDirectory);
    const full = inspectStamp(directory, { tree, fingerprint, now });
    if (full.valid) return { ...full, scope: STAMP_SCOPE };
    if (full.stamp?.scope !== STAMP_SCOPE_PARTIAL) return full;
    return verifyPartial({ cwd, sha, push, tree, fingerprint, now, stamp: full.stamp });
  };
}

export function runPrePush(stdinText, cwd = process.cwd()) {
  const decision = decidePrePush(parsePushLines(stdinText), createCommitVerifier(cwd));
  for (const message of decision.messages) process.stdout.write(`${message}\n`);
  if (!decision.runGate) return 0;
  const result = spawnSync("node", ["scripts/heavy-gate.mjs", "--", "pnpm", "quality:check"], {
    cwd,
    stdio: "inherit",
  });
  return result.status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = runPrePush(readFileSync(0, "utf8"));
}
