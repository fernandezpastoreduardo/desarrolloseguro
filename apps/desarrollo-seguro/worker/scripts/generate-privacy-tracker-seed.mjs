#!/usr/bin/env node
// Genera src/privacy-tracker-seed-v1-data.ts a partir de un fichero hosts ya descargado.
// Uso (desde apps/desarrollo-seguro/worker):
//   node scripts/generate-privacy-tracker-seed.mjs <ruta-tracking.txt> [ruta-salida.ts]
// No realiza ninguna petición de red: la descarga se hace a mano y se pasa como argumento.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { normalizeHostsText, renderSeedModule, sha256Hex } from "./privacy-tracker-seed-normalizer.mjs";

/**
 * Origen de la semilla. `sha256` fija el contenido verificado del fichero `tracking.txt` descargado el 2026-12-16:
 * si el fichero cambia, el script se niega a generar hasta revisar la nueva lista y actualizar este valor.
 */
export const SEED_SOURCE = {
  sourceUrl: "https://github.com/blocklistproject/Lists",
  rawUrl: "https://raw.githubusercontent.com/blocklistproject/Lists/master/tracking.txt",
  downloadedAt: "2026-12-16",
  sha256: "f1de1c81739ce2480b1dea890e9be6a1212008b19318b585102cc64e7013b0f1",
  licenseNote: {
    license: "Unlicense (LICENSE del repositorio blocklistproject/Lists)",
    note: "La cabecera del fichero descargado indica «License: MIT»; se conserva como aviso de origen.",
  },
};

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUTPUT = resolve(SCRIPT_DIR, "../src/privacy-tracker-seed-v1-data.ts");

/**
 * Genera el módulo a partir de los bytes exactos del fichero. Lanza `sha256_mismatch` si el contenido no es el
 * verificado: no escribe nada y no normaliza un fichero desconocido.
 */
export function buildSeedModuleFromBytes(bytes, source = SEED_SOURCE) {
  const actual = sha256Hex(bytes);
  if (actual !== source.sha256) {
    throw new Error(`sha256_mismatch: esperado ${source.sha256}, obtenido ${actual}`);
  }
  const { domains, stats } = normalizeHostsText(bytes.toString("utf8"));
  return { module: renderSeedModule({ domains, ...source }), stats };
}

function main(argv) {
  const [inputPath, outputPath = DEFAULT_OUTPUT] = argv;
  if (!inputPath) {
    process.stderr.write("Uso: node scripts/generate-privacy-tracker-seed.mjs <ruta-tracking.txt> [ruta-salida.ts]\n");
    process.exitCode = 1;
    return;
  }
  const { module, stats } = buildSeedModuleFromBytes(readFileSync(inputPath));
  writeFileSync(outputPath, module, "utf8");
  process.stdout.write(`${JSON.stringify({ output: outputPath, ...stats }, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
