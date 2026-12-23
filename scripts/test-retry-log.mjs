// Registro temporal de repeticiones aisladas aprobadas (git-hooks.md, regla 24).
// El pre-commit crea el fichero fuera del repositorio, lo pasa en DS_GATE_RETRY_LOG y copia sus
// registros en isolatedRetries del sello. Un registro por línea, en JSON.

import { appendFileSync, existsSync, readFileSync } from "node:fs";

export const RETRY_LOG_ENV = "DS_GATE_RETRY_LOG";

export function appendRetryRecord(path, record) {
  appendFileSync(path, `${JSON.stringify(record)}\n`, "utf8");
}

export function readRetryRecords(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line));
}
