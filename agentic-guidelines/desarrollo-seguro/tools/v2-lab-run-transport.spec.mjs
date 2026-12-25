// Prueba sin red: el driver del laboratorio debe pasar la bandera de hechos de transporte al procesador V2
// (igual que el registro de producción). Sin esta conexión la pasada «encendida» no ejercita la bandera.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const source = await readFile(join(HERE, "v2-lab-run.mjs"), "utf8");

test("el driver lee DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED con el resolutor del worker", () => {
  assert.match(source, /resolvePublicAuditV2TransportFactsEnabled\(process\.env\)/u);
  assert.match(source, /"public-audit-v2-worker-config\.js"/u);
});

test("el procesador del laboratorio recibe transportFactsEnabled desde esa bandera", () => {
  assert.match(source, /transportFactsEnabled:\s*flagsResolved\.transportFacts/u);
});
