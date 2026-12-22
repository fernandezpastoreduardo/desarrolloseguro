// Guarda de core.hooksPath: el valor debe ser exactamente ".husky".
// Uso: node scripts/check-hooks-path.mjs (desde la raíz del repositorio). Sale con 1 si no se cumple.

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const REQUIRED_HOOKS_PATH = ".husky";

// Función pura: decide si el valor leído de git cumple la regla.
export function evaluateHooksPath(value) {
  if (value === REQUIRED_HOOKS_PATH) {
    return { ok: true, message: `core.hooksPath = ${REQUIRED_HOOKS_PATH}` };
  }
  const shown = value === undefined ? "sin valor" : JSON.stringify(value);
  return {
    ok: false,
    message: [
      `core.hooksPath debe valer exactamente "${REQUIRED_HOOKS_PATH}" (valor actual: ${shown}).`,
      "No lo cambies desde un worktree de agente: avisa al desarrollador.",
      `El desarrollador lo corrige en el checkout principal con: git config core.hooksPath ${REQUIRED_HOOKS_PATH}`,
      "Los hooks de un worktree se pueden invocar con: git -c core.hooksPath=<worktree>/.husky <comando>",
    ].join("\n"),
  };
}

// Lee core.hooksPath del repositorio de cwd. Devuelve undefined si la clave no existe.
export function readHooksPath(cwd = process.cwd()) {
  const result = spawnSync("git", ["config", "--get", "core.hooksPath"], { cwd, encoding: "utf8" });
  if (result.status === 1) return undefined;
  if (result.status !== 0) {
    throw new Error(`No se pudo leer core.hooksPath: ${(result.stderr || "git config falló").trim()}`);
  }
  return result.stdout.replace(/\n$/, "");
}

function main() {
  const verdict = evaluateHooksPath(readHooksPath());
  if (verdict.ok) {
    console.log(verdict.message);
    return 0;
  }
  console.error(verdict.message);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
