// Política de límites de logs (decisión D6 y D9, persistent-logs-dump.md §13 y §14 H1/H2):
// - cada contenedor de compose.production.yaml usa json-file con max-size 50m y max-file 5;
// - nginx de la web no escribe access_log (access_log off), y error_log sigue en stderr.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const compose = readFileSync(join(ROOT, "compose.production.yaml"), "utf8");
const nginx = readFileSync(join(ROOT, "docker", "nginx-development-security.conf"), "utf8");

function serviceBlocks(text) {
  const lines = text.split("\n");
  const start = lines.indexOf("services:");
  assert.ok(start >= 0, "falta services:");
  const blocks = new Map();
  let current = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\S/u.test(line)) break; // siguiente clave de primer nivel (networks, volumes, x-...)
    const header = /^ {2}([a-z][a-z0-9-]*):\s*$/u.exec(line);
    if (header) {
      current = header[1];
      blocks.set(current, []);
    } else if (current !== null) {
      blocks.get(current).push(line);
    }
  }
  return blocks;
}

test("compose: anclaje json-file con max-size 50m y max-file 5 (D9)", () => {
  assert.match(compose, /^x-ds-json-logging: &ds-json-logging\n {2}driver: json-file\n {2}options:\n {4}max-size: "50m"\n {4}max-file: "5"\s*$/mu);
});

test("compose: todos los contenedores del proyecto usan el anclaje de logs", () => {
  const blocks = serviceBlocks(compose);
  const containers = [...blocks].filter(([, body]) => body.some((l) => /^ {4}(image|build):/u.test(l)));
  assert.ok(containers.length >= 8, `solo ${containers.length} contenedores detectados`);
  for (const [name, body] of containers) {
    assert.ok(body.some((l) => l === "    logging: *ds-json-logging"), `${name} sin logging acotado`);
  }
});

test("compose: ningún servicio define logging distinto del anclaje", () => {
  for (const [name, body] of serviceBlocks(compose)) {
    for (const l of body) {
      if (/^ {4}logging:/u.test(l)) assert.equal(l, "    logging: *ds-json-logging", `${name} redefine logging`);
    }
  }
});

test("nginx de la web: access_log off, error_log en fichero con rotación por edad (no stderr)", () => {
  assert.match(nginx, /^ {4}access_log off;$/mu);
  assert.ok(!/access_log \/dev\/stdout/u.test(nginx), "no debe quedar access_log a stdout");
  // E.3 condición 3/4 (persistent-logs-dump.md §20): el error_log sale del json-file a un volumen gestionado.
  assert.match(nginx, /^ {4}error_log \/var\/log\/nginx-ds\/error\.log warn;$/mu);
  assert.ok(!/error_log \/dev\/stderr/u.test(nginx), "el error_log ya no debe ir a stderr");
});
