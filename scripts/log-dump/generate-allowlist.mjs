// Genera allowlist.mjs a partir de las listas cerradas del código fuente (no se escriben valores a mano).
// Uso (en el worktree): node scripts/log-dump/generate-allowlist.mjs
// La prueba scripts/log-dump-redact.spec.mjs vuelve a comprobar la igualdad con el fuente.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = join(ROOT, "apps", "desarrollo-seguro");

export function listFrom(source, name) {
  const at = source.indexOf(name);
  if (at < 0) throw new Error(`no encuentro ${name}`);
  const open = source.indexOf("[", at);
  const close = source.indexOf("]", open);
  return [...source.slice(open, close).matchAll(/"([^"]+)"/gu)].map((m) => m[1]);
}

const worker = readFileSync(join(SRC, "worker/src/scan-job-telemetry.ts"), "utf8");
const sets = {
  ALLOWED_SCAN_JOB_OUTCOMES: listFrom(worker, "SCAN_JOB_OUTCOMES"),
  ALLOWED_SCAN_JOB_ERROR_CODES: listFrom(worker, "SCAN_JOB_ERROR_CODES"),
  ALLOWED_SCAN_JOB_PROCESSING_STAGES: listFrom(worker, "SCAN_JOB_PROCESSING_STAGES"),
  ALLOWED_SCAN_FAILURE_CODES: listFrom(readFileSync(join(SRC, "core/src/scan-failure-codes.ts"), "utf8"), "SCAN_FAILURE_CODES"),
  ALLOWED_SCHEDULER_CATEGORIES: listFrom(readFileSync(join(SRC, "persistence/src/scheduler-notification.ts"), "utf8"), "SCHEDULER_NOTIFICATION_CATEGORIES"),
  ALLOWED_DIAGNOSTIC_CODES: listFrom(readFileSync(join(SRC, "core/src/scan-failure-diagnostic.ts"), "utf8"), "SCAN_FAILURE_DIAGNOSTIC_CODES"),
  ALLOWED_DIAGNOSTIC_STAGES: listFrom(readFileSync(join(SRC, "core/src/scan-failure-diagnostic.ts"), "utf8"), "SCAN_FAILURE_DIAGNOSTIC_STAGES"),
};

const body = Object.entries(sets)
  .map(([k, v]) => `export const ${k} = Object.freeze(${JSON.stringify(v, null, 2).replace(/\n/gu, "\n")});`)
  .join("\n\n");

const out = `// GENERADO por scripts/log-dump/generate-allowlist.mjs a partir del código fuente. No editar a mano.
// Servicios de docker compose que entran en el volcado (persistent-logs-dump.md §2.1).
export const ALLOWED_SERVICES = Object.freeze([
  "development-security-worker",
  "development-security-retention-scheduler",
  "development-security-certification-scheduler",
  "development-security-api",
]);



${body}

export const SCAN_JOB_OUTCOMES = ALLOWED_SCAN_JOB_OUTCOMES;
export const SCAN_JOB_ERROR_CODES = ALLOWED_SCAN_JOB_ERROR_CODES;
export const SCAN_JOB_PROCESSING_STAGES = ALLOWED_SCAN_JOB_PROCESSING_STAGES;
export const SCAN_FAILURE_CODES = ALLOWED_SCAN_FAILURE_CODES;
export const SCHEDULER_CATEGORIES = ALLOWED_SCHEDULER_CATEGORIES;
export const DIAGNOSTIC_CODES = ALLOWED_DIAGNOSTIC_CODES;
export const DIAGNOSTIC_STAGES = ALLOWED_DIAGNOSTIC_STAGES;
`;
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), "allowlist.mjs"), out, "utf8");
console.log("allowlist.mjs escrito");
