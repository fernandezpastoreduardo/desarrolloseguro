// Formato real de `docker compose logs --timestamps` (compose 2.40): el prefijo es el nombre del contenedor
// («<servicio>-<n>  | <ts> <texto>»), no el nombre del servicio. Hallado con la prueba real del volcado (E2): sin
// normalizar, todas las líneas se descartaban como «forbidden».
import assert from "node:assert/strict";
import { test } from "node:test";
import { dumpText } from "./log-dump/redact-cli.mjs";

const EMPTY = { ts: null, seen: new Set() };
const LINE = "development-security-api-1  | 2026-12-24T16:41:47.946431433Z development_security_api_startup_failed category=config";

test("el prefijo del contenedor (servicio-n) se atribuye al servicio de la allowlist", () => {
  const r = dumpText(`${LINE}\n`, EMPTY);
  assert.equal(r.counters.dumped, 1, JSON.stringify(r.counters));
  assert.equal(r.counters.droppedForbidden, 0);
  const [row] = [...r.perDay.values()][0];
  assert.match(row, /"service":"development-security-api"/u);
});

test("un contenedor que no es de la allowlist sigue descartándose", () => {
  const r = dumpText("tercero-1  | 2026-12-24T16:41:47.946431433Z development_security_api_startup_failed category=config\n", EMPTY);
  assert.equal(r.counters.dumped, 0);
  assert.equal(r.counters.droppedForbidden, 1);
});

test("el nombre de servicio sin sufijo sigue aceptado (formato anterior)", () => {
  const r = dumpText("development-security-api  | 2026-12-24T16:41:47.946431433Z development_security_api_startup_failed category=config\n", EMPTY);
  assert.equal(r.counters.dumped, 1);
});
