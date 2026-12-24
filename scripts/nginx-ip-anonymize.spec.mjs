// Dictamen 32 (abogado): las IP de los errores de nginx se truncan ANTES de escribir a disco (IPv4: último octeto a 0;
// IPv6: /48). Prueba del filtro puro; el cableado con nginx y el cifrado en reposo se prueban aparte.
import assert from "node:assert/strict";
import { test } from "node:test";
import { anonymizeLine } from "./log-dump/anonymize-ip.mjs";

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

test("una línea sin IP no cambia", () => {
  const l = '2026/12/24 10:00:00 [warn] 1#1: upstream timed out, request: "GET /app/ HTTP/1.1"';
  assert.equal(anonymizeLine(l), l);
});

test("la hora y los números de versión no se confunden con IP", () => {
  const l = "2026/12/24 10:00:00 [warn] nginx/1.30.0 pid 1234";
  assert.equal(anonymizeLine(l), l);
});
