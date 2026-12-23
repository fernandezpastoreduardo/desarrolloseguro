// Almacén de sellos en disco: escritura atómica y lectura con diagnóstico.
// Los sellos viven en <git-common-dir>/ds-gate-stamps/ y nunca en node_modules.

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { checkStamp, stampFileName } from "./gate-stamp-model.mjs";

export function stampDirectory(commonDirectory) {
  return join(commonDirectory, "ds-gate-stamps");
}

export function writeStamp(directory, stamp, fingerprint) {
  mkdirSync(directory, { recursive: true });
  const target = join(directory, stampFileName({ tree: stamp.tree, fingerprint }));
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify(stamp, null, 2)}\n`, { flag: "wx" });
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  return target;
}

// Lee el sello de (tree, fingerprint) sin validarlo: { status: "missing" }, { status: "corrupt" } o { status: "ok", stamp }.
export function readStampFile(directory, { tree, fingerprint }) {
  const path = join(directory, stampFileName({ tree, fingerprint }));
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { status: "missing" };
    throw error;
  }
  try {
    return { status: "ok", stamp: JSON.parse(raw) };
  } catch {
    return { status: "corrupt" };
  }
}

// Lee y valida el sello completo de (tree, fingerprint). Devuelve también el sello leído (o null)
// para que el pre-push pueda evaluar un sello parcial con su propia validación.
export function inspectStamp(directory, { tree, fingerprint, now }) {
  const file = readStampFile(directory, { tree, fingerprint });
  if (file.status === "missing") return { ...checkStamp(null, { tree, fingerprint, now }), tree, stamp: null };
  if (file.status === "corrupt") return { valid: false, reason: "sello corrupto: JSON no válido", tree, stamp: null };
  return { ...checkStamp(file.stamp, { tree, fingerprint, now }), tree, stamp: file.stamp };
}
