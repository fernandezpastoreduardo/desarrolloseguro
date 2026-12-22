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

// Lee y valida el sello de (tree, fingerprint). Un fichero ausente y un JSON inválido tienen motivo propio.
export function inspectStamp(directory, { tree, fingerprint, now }) {
  const path = join(directory, stampFileName({ tree, fingerprint }));
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { ...checkStamp(null, { tree, fingerprint, now }), tree };
    throw error;
  }
  let stamp;
  try {
    stamp = JSON.parse(raw);
  } catch {
    return { valid: false, reason: "sello corrupto: JSON no válido", tree };
  }
  return { ...checkStamp(stamp, { tree, fingerprint, now }), tree };
}
