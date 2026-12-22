// CLI del pre-push: decide si quality:check se ejecuta y, si hace falta, lo ejecuta en el semáforo.
// Uso desde .husky/pre-push: node scripts/pre-push-gate.mjs < lineas-de-git

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decidePrePush, parsePushLines } from "./pre-push-decision.mjs";
import { inspectStamp, stampDirectory } from "./gate-stamp-store.mjs";
import {
  commitTree,
  currentGateFingerprint,
  gitCommonDirectory,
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

// Devuelve verifyCommit(sha) para decidePrePush. La huella se calcula una vez por push.
export function createCommitVerifier(cwd, now = Date.now()) {
  const commonDirectory = gitCommonDirectory(cwd);
  const fingerprint = commonDirectory === null ? null : fingerprintOrNull(cwd);
  return (sha) => {
    if (commonDirectory === null) return { valid: false, reason: "sin git-common-dir: no hay sellos que consultar" };
    if (fingerprint === null) return { valid: false, reason: "huella de gate no calculable" };
    const tree = commitTree(cwd, sha);
    if (tree === null) return { valid: false, reason: "árbol no disponible" };
    return inspectStamp(stampDirectory(commonDirectory), { tree, fingerprint, now });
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
