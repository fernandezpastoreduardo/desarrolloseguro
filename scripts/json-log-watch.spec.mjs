// Vigilancia del json-file de Docker (E-5, segunda parte; persistent-logs-dump.md §20.6).
// Supuesto declarado (no medido todavía en el VPS): volumen normal ≤ 10 MB/h por contenedor. Con max-size 50m, el
// margen es 5x: el fichero activo no debería rotar entre dos volcados horarios. El control MIDE la tasa entre
// muestras y alerta si rota entre muestras, si la tasa supera el presupuesto (25 MB/h) o si el fichero activo llega al 80%.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { evaluate, readSample } from "./log-dump/json-log-watch.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MB = 1024 * 1024;
const LIMITS = { maxSizeBytes: 50 * MB, alertPct: 80, budgetBytesPerHour: 25 * MB };
const T0 = Date.parse("2026-12-24T10:00:00Z");
const HOUR = 3600 * 1000;

test("primera muestra: sin alertas y sin tasa (no hay muestra anterior)", () => {
  const r = evaluate({ ...LIMITS, now: T0, sample: { active: 1 * MB, rotated: 0 }, prev: null });
  assert.deepEqual(r.alerts, []);
  assert.equal(r.ratePerHour, null);
});

test("tasa medida entre muestras horarias por debajo del presupuesto: sin alerta", () => {
  const prev = { at: T0, active: 1 * MB, rotated: 0 };
  const r = evaluate({ ...LIMITS, now: T0 + HOUR, sample: { active: 11 * MB, rotated: 0, total: 11 * MB }, prev });
  assert.equal(r.ratePerHour, 10 * MB);
  assert.deepEqual(r.alerts, []);
});

test("tasa por encima del presupuesto (25 MB/h): alerta con la tasa medida", () => {
  const prev = { at: T0, active: 1 * MB, rotated: 0 };
  const r = evaluate({ ...LIMITS, now: T0 + HOUR, sample: { active: 31 * MB, rotated: 0 }, prev });
  assert.equal(r.ratePerHour, 30 * MB);
  assert.equal(r.alerts.length, 1);
  assert.match(r.alerts[0], /tasa 30\.0 MB\/h > presupuesto 25\.0 MB\/h/u);
});

test("fichero activo al 80% o más del límite: alerta de cercanía", () => {
  const r = evaluate({ ...LIMITS, now: T0, sample: { active: 40 * MB, rotated: 0 }, prev: null });
  assert.equal(r.alerts.length, 1);
  assert.match(r.alerts[0], /activo al 80% del límite/u);
});

test("rotación entre dos muestras: alerta (el volcado horario no cubrió el volumen)", () => {
  const prev = { at: T0, active: 45 * MB, rotated: 0 };
  const r = evaluate({ ...LIMITS, now: T0 + HOUR, sample: { active: 2 * MB, rotated: 1 }, prev });
  assert.ok(r.alerts.some((a) => /rotó entre muestras/u.test(a)), JSON.stringify(r.alerts));
});

test("desaparición de ficheros rotados entre muestras: alerta (posible pérdida antes del volcado)", () => {
  const prev = { at: T0, active: 2 * MB, rotated: 4 };
  const r = evaluate({ ...LIMITS, now: T0 + HOUR, sample: { active: 2 * MB, rotated: 3 }, prev });
  assert.ok(r.alerts.some((a) => /se borraron ficheros rotados/u.test(a)), JSON.stringify(r.alerts));
});

test("readSample mide el activo y los rotados <log>.1..N en disco", () => {
  const dir = mkdtempSync(join(tmpdir(), "e2-json-"));
  try {
    const base = join(dir, "c-json.log");
    writeFileSync(base, "x".repeat(100));
    writeFileSync(`${base}.1`, "y".repeat(50));
    writeFileSync(`${base}.2`, "z".repeat(25));
    assert.deepEqual(readSample(base), { active: 100, rotated: 2, total: 175 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: estado persistido, rc 3 con alerta y rc 0 sin alerta", () => {
  const dir = mkdtempSync(join(tmpdir(), "e2-json-cli-"));
  try {
    const base = join(dir, "c-json.log");
    const state = join(dir, "state.json");
    const script = join(HERE, "log-dump", "json-log-watch.mjs");
    writeFileSync(base, "x".repeat(1024));
    const args = [script, state, base, String(LIMITS.maxSizeBytes), "80", String(LIMITS.budgetBytesPerHour)];
    const first = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(first.status, 0, first.stderr);
    const saved = JSON.parse(readFileSync(state, "utf8"));
    assert.equal(saved[base].active, 1024);
    writeFileSync(base, "x".repeat(40 * MB));
    const second = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(second.status, 3, second.stdout);
    assert.match(second.stdout, /activo al 80% del límite/u);
    assert.equal(statSync(state).isFile(), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
