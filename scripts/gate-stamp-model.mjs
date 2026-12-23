// Modelo puro de los sellos de gate: contenido, huella, nombre y validez.
// Sin E/S: la lectura de ficheros y de git vive en gate-stamp-git.mjs y gate-stamp-store.mjs.
// Especificación: agentic-guidelines/desarrollo-seguro/git-hooks.md («Sello de gate» y «Sello parcial y reintento aislado»).

import { createHash } from "node:crypto";

export const STAMP_SCHEMA = 1;
export const STAMP_GATE = "quality:check";
export const STAMP_SCOPE = "full";
export const STAMP_SCOPE_PARTIAL = "packages";
export const STAMP_DIRECTORY_NAME = "ds-gate-stamps";
export const STAMP_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const STAMP_CLOCK_SKEW_MS = 5 * 60 * 1000;

// Ficheros fijos que definen el gate y sus hooks. Los package.json versionados se añaden aparte.
export const GATE_INPUT_FILES = [
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "package.json",
  ".husky/pre-commit",
  ".husky/pre-push",
  "scripts/hook-pnpm-environment.sh",
  "scripts/run-pre-commit-quality.mjs",
  "scripts/heavy-gate.mjs",
  "scripts/pre-commit-scope.mjs",
  "scripts/gate-stamp-model.mjs",
  "scripts/gate-stamp-store.mjs",
  "scripts/gate-stamp-git.mjs",
  "scripts/gate-stamp-recorder.mjs",
  "scripts/gate-stamp-partial.mjs",
  "scripts/pre-push-decision.mjs",
  "scripts/pre-push-gate.mjs",
  "scripts/test-retry-policy.mjs",
  "scripts/test-retry-log.mjs",
  "scripts/vitest-run-with-retry.mjs",
];

const PACKAGE_JSON_PATTERN = /(^|\/)package\.json$/u;
const PACKAGE_NAME_PATTERN = /^[a-z][a-z0-9-]*$/u;

export function isGateInputPath(path) {
  return GATE_INPUT_FILES.includes(path) || PACKAGE_JSON_PATTERN.test(path);
}

// files: [{ path, content }] con content en Buffer/string o null si el fichero no existe.
export function computeFingerprint({ nodeVersion, files }) {
  const hash = createHash("sha256");
  hash.update(`node:${nodeVersion}\n`);
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    const contentHash =
      file.content === null
        ? "absent"
        : createHash("sha256").update(file.content).digest("hex");
    hash.update(`${file.path}\0${contentHash}\n`);
  }
  return hash.digest("hex");
}

export function stampFileName({ tree, fingerprint }) {
  return `${tree}-${fingerprint.slice(0, 24)}.json`;
}

export function buildStamp({ tree, fingerprint, nodeVersion, createdAt, isolatedRetries = [] }) {
  return {
    schema: STAMP_SCHEMA,
    gate: STAMP_GATE,
    scope: STAMP_SCOPE,
    tree,
    fingerprint,
    nodeVersion,
    createdAt,
    isolatedRetries,
  };
}

// Sello parcial: packages es el alcance del pre-commit (sin dependientes), ordenado y sin duplicados.
export function buildPartialStamp({ tree, fingerprint, nodeVersion, createdAt, packages, isolatedRetries = [] }) {
  return {
    schema: STAMP_SCHEMA,
    gate: STAMP_GATE,
    scope: STAMP_SCOPE_PARTIAL,
    tree,
    fingerprint,
    nodeVersion,
    createdAt,
    isolatedRetries,
    packages: [...new Set(packages)].sort(),
  };
}

// Devuelve { valid: true } o { valid: false, reason } con un motivo legible para el pre-push.
export function checkStamp(stamp, { tree, fingerprint, now }) {
  const common = commonProblem(stamp, { tree, fingerprint, now });
  if (common !== null) return invalid(common);
  if (stamp.scope !== STAMP_SCOPE) return invalid("sello no válido: alcance distinto de full");
  return { valid: true };
}

// Validez de un sello parcial: mismos controles comunes y el alcance packages bien formado.
// Devuelve { valid: true, packages } para usar el alcance en la decisión del pre-push.
export function checkPartialStamp(stamp, { tree, fingerprint, now }) {
  const common = commonProblem(stamp, { tree, fingerprint, now });
  if (common !== null) return invalid(common);
  if (stamp.scope !== STAMP_SCOPE_PARTIAL) return invalid("sello no válido: alcance distinto de packages");
  if (!Array.isArray(stamp.packages) || stamp.packages.length === 0) {
    return invalid("sello corrupto: packages debe ser una lista no vacía");
  }
  if (!stamp.packages.every((name) => typeof name === "string" && PACKAGE_NAME_PATTERN.test(name))) {
    return invalid("sello corrupto: packages contiene nombres no válidos");
  }
  for (let index = 1; index < stamp.packages.length; index += 1) {
    if (stamp.packages[index - 1] >= stamp.packages[index]) {
      return invalid("sello corrupto: packages debe estar ordenado y sin duplicados");
    }
  }
  return { valid: true, packages: [...stamp.packages] };
}

// Motivo por el que no se escribe sello tras el gate; null si sí se puede escribir.
export function stampRefusalReason({ scopeKind, treeBefore, treeAfter, workingTreeClean, commonDirectory }) {
  if (scopeKind !== STAMP_SCOPE && scopeKind !== STAMP_SCOPE_PARTIAL) {
    return `alcance ${scopeKind}: el gate no es completo ni parcial, no se escribe sello`;
  }
  if (commonDirectory === null) return "sin git-common-dir: no hay dónde guardar el sello";
  if (treeBefore === null || treeAfter === null) return "no se pudo calcular el árbol del índice";
  if (treeBefore !== treeAfter) return "el índice cambió durante el gate";
  if (!workingTreeClean) return "hay cambios sin preparar en ficheros versionados";
  return null;
}

function commonProblem(stamp, { tree, fingerprint, now }) {
  if (stamp === null || stamp === undefined) return "sin sello para este árbol y esta huella";
  if (typeof stamp !== "object" || Array.isArray(stamp)) return "sello corrupto: no es un objeto";
  if (stamp.schema !== STAMP_SCHEMA) return `sello corrupto: schema ${String(stamp.schema)} no soportado`;
  if (stamp.gate !== STAMP_GATE) return "sello corrupto: gate distinto de quality:check";
  if (stamp.tree !== tree) return "sello corrupto: el árbol no coincide con el nombre del fichero";
  if (stamp.fingerprint !== fingerprint) return "huella de gate distinta (cambiaron gates, hooks o lockfile)";
  if (!Array.isArray(stamp.isolatedRetries)) return "sello corrupto: isolatedRetries no es una lista";
  if (!Number.isFinite(stamp.createdAt)) return "sello corrupto: createdAt no es un número";
  if (stamp.createdAt - now > STAMP_CLOCK_SKEW_MS) return "sello corrupto: fecha futura";
  if (now - stamp.createdAt > STAMP_MAX_AGE_MS) return "sello caducado (más de 7 días)";
  return null;
}

function invalid(reason) {
  return { valid: false, reason };
}
