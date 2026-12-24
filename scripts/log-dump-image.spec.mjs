// P4-4. La imagen de la API lleva el módulo M4 del volcado (persistent-logs-dump.md §3.2 y H12).
// M4 corre con `node` dentro de la imagen de la API en un contenedor sin red. Solo necesita sus cuatro módulos ESM;
// los scripts de shell del volcado se ejecutan en el host como root y no entran en la imagen.
// La construcción real de la imagen se demuestra aparte (nodo-p4-*, borrada por nombre); esta prueba fija el contrato.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const M4_MODULES = ["allowlist.mjs", "partition.mjs", "redact-line.mjs", "redact-cli.mjs"];

function productionStage() {
  const text = readFileSync(join(ROOT, "Dockerfile"), "utf8");
  const start = text.indexOf("AS development-security-production\n");
  assert.ok(start >= 0, "falta la etapa development-security-production");
  const next = text.indexOf("\nFROM ", start);
  return text.slice(start, next < 0 ? undefined : next);
}

test("la etapa de producción de la API copia los cuatro módulos de M4 a scripts/log-dump", () => {
  const stage = productionStage();
  for (const m of M4_MODULES) {
    assert.ok(stage.includes(`scripts/log-dump/${m}`), `falta COPY de ${m}`);
  }
  assert.match(stage, /\/workspace\/scripts\/log-dump\/\s*$/mu, "el destino debe ser /workspace/scripts/log-dump/");
});

test("los módulos de M4 copiados existen en el repositorio", () => {
  for (const m of M4_MODULES) {
    assert.ok(existsSync(join(ROOT, "scripts", "log-dump", m)), `no existe scripts/log-dump/${m}`);
  }
});

test("la imagen no copia los scripts de shell del volcado (solo se ejecutan en el host)", () => {
  assert.ok(!/scripts\/log-dump\/[\w-]+\.sh/u.test(productionStage()));
});
