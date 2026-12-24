// Pruebas de módulo del volcado de logs (M1 allowlist, M2 redact-line, M3 partition).
// Sin Docker, sin openssl, sin dependencias externas. Ver agentic-guidelines/desarrollo-seguro/persistent-logs-dump.md §4 y §12.1.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ALLOWED_SERVICES, SCAN_JOB_ERROR_CODES, SCAN_JOB_OUTCOMES, SCAN_JOB_PROCESSING_STAGES, SCAN_FAILURE_CODES, SCHEDULER_CATEGORIES, DIAGNOSTIC_CODES, DIAGNOSTIC_STAGES } from "./log-dump/allowlist.mjs";
import { redactLine } from "./log-dump/redact-line.mjs";
import { utcDayOf } from "./log-dump/partition.mjs";

const WORKER = "development-security-worker";
const SCHED = "development-security-retention-scheduler";
const API = "development-security-api";
const JOB = "0123abcd-ef01-2345-6789-abcdef012345";
const FORBIDDEN_OUT = ["?", "#", "@", "://", "Authorization", "Cookie", "Set-Cookie", "token", "secret", "password", "Bearer", "/home/", "/opt/", "/var/"];

const outcome = (extra = {}) => JSON.stringify({ type: "scan_job_outcome", outcome: "completed", durationMs: 12, ...extra });

test("M1 lista cerrada: los servicios y tipos son los de §2.1", () => {
  assert.deepEqual([...ALLOWED_SERVICES].sort(), [API, SCHED, "development-security-certification-scheduler", WORKER].sort());
  assert.ok(!ALLOWED_SERVICES.includes("development-security-web"), "nginx no entra");
  assert.ok(!ALLOWED_SERVICES.includes("development-security-database"), "PostgreSQL no entra");
});

test("M1 cruza las listas con el código fuente (no se inventan valores)", () => {
  const read = (p) => readFileSync(new URL(`../apps/desarrollo-seguro/${p}`, import.meta.url), "utf8");
  const worker = read("worker/src/scan-job-telemetry.ts");
  assert.deepEqual([...SCAN_JOB_OUTCOMES].sort(), strings(worker, "SCAN_JOB_OUTCOMES").sort());
  assert.deepEqual([...SCAN_JOB_ERROR_CODES].sort(), strings(worker, "SCAN_JOB_ERROR_CODES").sort());
  assert.deepEqual([...SCAN_JOB_PROCESSING_STAGES].sort(), strings(worker, "SCAN_JOB_PROCESSING_STAGES").sort());
  assert.deepEqual([...SCAN_FAILURE_CODES].sort(), strings(read("core/src/scan-failure-codes.ts"), "SCAN_FAILURE_CODES").sort());
  assert.deepEqual([...SCHEDULER_CATEGORIES].sort(), strings(read("persistence/src/scheduler-notification.ts"), "SCHEDULER_NOTIFICATION_CATEGORIES").sort());
  assert.deepEqual([...DIAGNOSTIC_CODES].sort(), strings(read("core/src/scan-failure-diagnostic.ts"), "SCAN_FAILURE_DIAGNOSTIC_CODES").sort());
  assert.deepEqual([...DIAGNOSTIC_STAGES].sort(), strings(read("core/src/scan-failure-diagnostic.ts"), "SCAN_FAILURE_DIAGNOSTIC_STAGES").sort());
});

function strings(source, name) {
  const at = source.indexOf(name);
  assert.ok(at >= 0, `no encuentro ${name} en el código fuente`);
  const open = source.indexOf("[", at);
  const close = source.indexOf("]", open);
  return [...source.slice(open, close).matchAll(/"([^"]+)"/gu)].map((m) => m[1]);
}

test("M2 cada tipo permitido pasa y se proyectan solo sus campos", () => {
  const r = redactLine(outcome({ extra: "x" }), WORKER);
  assert.equal(r.ok, true);
  assert.deepEqual(r.record, { type: "scan_job_outcome", outcome: "completed", durationMs: 12 });
});

test("M2 scan_job_failure conserva stage y code del diagnóstico", () => {
  const line = JSON.stringify({
    type: "scan_job_failure", outcome: "failed", failureCode: SCAN_FAILURE_CODES[0], durationMs: 3,
    failureDiagnostic: { stage: DIAGNOSTIC_STAGES[0], code: DIAGNOSTIC_CODES[0], privateMessage: "descartar" },
  });
  const r = redactLine(line, WORKER);
  assert.equal(r.ok, true);
  assert.deepEqual(r.record.failureDiagnostic, { stage: DIAGNOSTIC_STAGES[0], code: DIAGNOSTIC_CODES[0] });
});

test("M2 tipo no permitido se descarta con categoría unknown_type", () => {
  assert.deepEqual(redactLine(JSON.stringify({ type: "scan_job_debug", durationMs: 1 }), WORKER), { ok: false, reason: "unknown_type" });
});

test("M2 JSON malformado se descarta sin reparar", () => {
  assert.deepEqual(redactLine('{"type":"scan_job_outcome",', WORKER), { ok: false, reason: "invalid" });
});

test("M2 texto no allowlisted se descarta", () => {
  assert.deepEqual(redactLine("hola mundo", WORKER), { ok: false, reason: "invalid" });
});

test("M2 línea de texto allowlisted: arranque del worker, línea exacta", () => {
  const r = redactLine("scan_worker_startup_or_shutdown_failed", WORKER);
  assert.equal(r.ok, true);
  assert.deepEqual(r.record, { type: "scan_worker_startup_or_shutdown_failed" });
});

test("M2 arranque de la API con categoría token válida y otra cosa descartada", () => {
  const ok = redactLine("development_security_api_startup_failed category=database_url_missing", API);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.record, { type: "development_security_api_startup_failed", category: "database_url_missing" });
  assert.equal(redactLine("development_security_api_startup_failed category=/etc/passwd", API).ok, false);
});

test("M2 mensajes constantes de la API (Nest) se reducen al mensaje", () => {
  const line = "[Nest] 42  - 12/24/2026, 10:00:00 AM   ERROR [PublicScanService] PUBLIC_SCAN_READ_FAILED";
  const r = redactLine(line, API);
  assert.equal(r.ok, true);
  assert.deepEqual(r.record, { type: "public_scan_failure", message: "PUBLIC_SCAN_READ_FAILED" });
  assert.equal(redactLine("[Nest] 42 ERROR [PublicScanService] algo distinto", API).ok, false);
});

test("M2 evento del programador: categoría cerrada, observedAt y affectedCount", () => {
  const line = JSON.stringify({ event: "ds_scheduler_notification", category: SCHEDULER_CATEGORIES[0], observedAt: "2026-12-24T10:00:00.000Z", affectedCount: 3, extra: 1 });
  const r = redactLine(line, SCHED);
  assert.equal(r.ok, true);
  assert.deepEqual(r.record, { event: "ds_scheduler_notification", category: SCHEDULER_CATEGORIES[0], observedAt: "2026-12-24T10:00:00.000Z", affectedCount: 3 });
  assert.deepEqual(redactLine(line.replace(SCHEDULER_CATEGORIES[0], "otra"), SCHED), { ok: false, reason: "bad_value" });
});

test("M2 hostname inválido descarta la línea", () => {
  const line = outcome({ type: "scan_job_error", code: SCAN_JOB_ERROR_CODES[0], stage: SCAN_JOB_PROCESSING_STAGES[0], hostname: "Bad_Host" });
  assert.deepEqual(redactLine(line, WORKER), { ok: false, reason: "bad_value" });
});

test("M2 jobId se trunca a 8 caracteres hexadecimales", () => {
  const line = JSON.stringify({ type: "scan_job_error", code: SCAN_JOB_ERROR_CODES[0], stage: SCAN_JOB_PROCESSING_STAGES[0], hostname: "ejemplo.org", profileVersion: "v1", jobId: JOB, durationMs: 5 });
  const r = redactLine(line, WORKER);
  assert.equal(r.ok, true);
  assert.equal(r.record.jobId, "0123abcd");
});

test("M2 exception: se elimina stack y causa; name y message sin material prohibido", () => {
  const base = { type: "scan_job_error", code: SCAN_JOB_ERROR_CODES[0], stage: SCAN_JOB_PROCESSING_STAGES[0], durationMs: 1 };
  const r = redactLine(JSON.stringify({ ...base, exception: { name: "TypeError", message: "fallo al leer", stack: "at Module._load (node:internal)", cause: { name: "E" } } }), WORKER);
  assert.equal(r.ok, true);
  assert.deepEqual(r.record.exception, { name: "TypeError", message: "fallo al leer" });
});

test("M2 exception con URL o token descarta la línea entera", () => {
  const base = { type: "scan_job_error", code: SCAN_JOB_ERROR_CODES[0], stage: SCAN_JOB_PROCESSING_STAGES[0], durationMs: 1 };
  assert.deepEqual(redactLine(JSON.stringify({ ...base, exception: { name: "E", message: "https://x.test/a" } }), WORKER), { ok: false, reason: "forbidden" });
  assert.deepEqual(redactLine(JSON.stringify({ ...base, exception: { name: "E", message: "token caducado" } }), WORKER), { ok: false, reason: "forbidden" });
});

test("M2 material prohibido en cualquier valor descarta la línea (token, URL, cookie, ruta)", () => {
  for (const bad of ["Bearer abc", "a?b", "x#y", "user@host", "/home/usuario", "Cookie: a", "password=1", "/opt/app"]) {
    const line = JSON.stringify({ type: "scan_job_error", code: SCAN_JOB_ERROR_CODES[0], stage: SCAN_JOB_PROCESSING_STAGES[0], durationMs: 1, profileVersion: bad });
    assert.equal(redactLine(line, WORKER).ok, false, `debería descartar ${bad}`);
  }
});

test("M2 valor fuera de la lista cerrada descarta la línea", () => {
  assert.deepEqual(redactLine(outcome({ outcome: "inventado" }), WORKER), { ok: false, reason: "bad_value" });
});

test("M2 las salidas nunca contienen material prohibido", () => {
  const lines = [
    outcome(),
    JSON.stringify({ type: "scan_job_error", code: SCAN_JOB_ERROR_CODES[0], stage: SCAN_JOB_PROCESSING_STAGES[0], hostname: "ejemplo.org", jobId: JOB, durationMs: 1, exception: { name: "E", message: "ok" } }),
  ];
  for (const line of lines) {
    const r = redactLine(line, WORKER);
    if (!r.ok) continue;
    const out = JSON.stringify(r.record);
    for (const f of FORBIDDEN_OUT) assert.ok(!out.includes(f), `salida con ${f}`);
  }
});

test("M3 partición por día UTC: 23:59:59.999Z va al día; 00:00:00.000Z al siguiente", () => {
  assert.equal(utcDayOf("2026-12-24T23:59:59.999999999Z"), "2026-12-24");
  assert.equal(utcDayOf("2026-12-25T00:00:00.000000000Z"), "2026-12-25");
  assert.equal(utcDayOf("2026-12-24T10:00:00Z"), "2026-12-24");
});

test("M3 marca temporal sin Z o malformada se rechaza", () => {
  assert.equal(utcDayOf("2026-12-24T10:00:00+01:00"), null);
  assert.equal(utcDayOf("ayer"), null);
});
