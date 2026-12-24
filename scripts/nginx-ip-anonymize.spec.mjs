// Dictamen 32 (abogado): las IP de los errores de nginx se truncan ANTES de escribir a disco (IPv4: último octeto a 0;
// IPv6: /48). Prueba del filtro puro; el cableado con nginx y el cifrado en reposo se prueban aparte.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { anonymizeLine } from "./log-dump/anonymize-ip.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

test("IPv4 del cliente: el último octeto pasa a 0", () => {
  assert.equal(
    anonymizeLine('2026/12/24 10:00:00 [error] 1#1: *7 connect() failed, client: 203.0.113.45, server: _, request: "GET / HTTP/1.1"'),
    '2026/12/24 10:00:00 [error] 1#1: *7 connect() failed, client: 203.0.113.0, server: _, request: "GET / HTTP/1.1"',
  );
});

test("IPv4 de un upstream con puerto: también se trunca", () => {
  assert.equal(anonymizeLine("upstream: https://10.0.0.5:3001/api"), "upstream: https://10.0.0.0:3001/api");
});

test("IPv6: se conservan los tres primeros grupos (/48)", () => {
  assert.equal(anonymizeLine("client: 2001:db8:abcd:12::1, server: _"), "client: 2001:db8:abcd::, server: _");
});

test("IPv6 sin «::» en el prefijo (2001:db8::1) se trunca a /48 con formato válido", () => {
  assert.equal(anonymizeLine("client: 2001:db8::1, server: _"), "client: 2001:db8:0::, server: _");
});

test("IPv6 de enlace local con zona: /48 y la zona no se pierde", () => {
  assert.equal(anonymizeLine("client: fe80::1%eth0, server: _"), "client: fe80:0:0::%eth0, server: _");
});

test("IPv6 de ocho grupos completos: /48", () => {
  assert.equal(
    anonymizeLine("client: 2001:0db8:0000:0012:0000:0000:0000:0001, server: _"),
    "client: 2001:0db8:0000::, server: _",
  );
});

test("IPv4 mapeada en IPv6 (::ffff:a.b.c.d): no queda ningún octeto del cliente", () => {
  const out = anonymizeLine("client: ::ffff:203.0.113.45, server: _");
  assert.equal(out, "client: ::ffff:203.0.113.0, server: _");
  assert.doesNotMatch(out, /113\.45|203\.0\.113\.45/u);
});

test("IPv4 pegada a texto o con puerto: se trunca toda IP de la línea", () => {
  assert.equal(
    anonymizeLine("a 192.0.2.7:443 b 198.51.100.9, c 203.0.113.200"),
    "a 192.0.2.0:443 b 198.51.100.0, c 203.0.113.0",
  );
});

test("IPv4 seguida de punto final o IPv6 al final de frase: se trunca igualmente", () => {
  assert.equal(anonymizeLine("client: 203.0.113.45. server: _"), "client: 203.0.113.0. server: _");
  assert.equal(anonymizeLine("client 2001:db8::1. x"), "client 2001:db8:0::. x");
});

test("el filtro de flujo transforma línea a línea por stdout y no añade salto a la última línea", () => {
  const input = 'client: 203.0.113.45, a\nclient: 2001:db8::1, b\nsin salto final client: 198.51.100.77';
  const run = spawnSync(process.execPath, [join(HERE, "log-dump", "anonymize-stream.mjs")], {
    input,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(
    run.stdout,
    "client: 203.0.113.0, a\nclient: 2001:db8:0::, b\nsin salto final client: 198.51.100.0",
  );
});

test("con fichero de salida: tras mover el fichero (rotación de recreate-cycle) escribe en uno nuevo, no en el archivado", () => {
  const dir = mkdtempSync(join(tmpdir(), "e2-stream-"));
  try {
    const out = join(dir, "error.log");
    const script = join(HERE, "log-dump", "anonymize-stream.mjs");
    const first = spawnSync(process.execPath, [script, out], { input: "client: 203.0.113.45, a\n", encoding: "utf8" });
    assert.equal(first.status, 0, first.stderr);
    renameSync(out, `${out}.20261224T000000Z`);
    const second = spawnSync(process.execPath, [script, out], { input: "client: 198.51.100.9, b\n", encoding: "utf8" });
    assert.equal(second.status, 0, second.stderr);
    assert.equal(readFileSync(out, "utf8"), "client: 198.51.100.0, b\n");
    assert.equal(readFileSync(`${out}.20261224T000000Z`, "utf8"), "client: 203.0.113.0, a\n");
    assert.equal(statSync(out).mode & 0o777, 0o640);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("el filtro de flujo sale con error (no escribe nada sin filtrar) ante una entrada no UTF-8", () => {
  const run = spawnSync(process.execPath, [join(HERE, "log-dump", "anonymize-stream.mjs")], {
    input: Buffer.from([0x63, 0x6c, 0xff, 0xfe, 0x0a]),
  });
  assert.notEqual(run.status, 0);
  assert.equal(run.stdout.length, 0);
});

test("una línea sin IP no cambia", () => {
  const l = '2026/12/24 10:00:00 [warn] 1#1: upstream timed out, request: "GET /app/ HTTP/1.1"';
  assert.equal(anonymizeLine(l), l);
});

test("la hora y los números de versión no se confunden con IP", () => {
  const l = "2026/12/24 10:00:00 [warn] nginx/1.30.0 pid 1234";
  assert.equal(anonymizeLine(l), l);
});
