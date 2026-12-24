// Prueba del procedimiento de activación de logging_collector (scripts/log-dump/db-logging-collector.sh) contra un
// PostgreSQL 19 EFÍMERO propio (imagen local pgvector/pgvector:0.8.7-pg19-trixie, sin publicar puertos, nombre
// nodo-e2-pg19-<TAG>, etiqueta com.desarrolloseguro.ephemeral=E2, borrado por nombre). Nunca toca la base de datos real.
// Ejecución (requiere Docker local; no forma parte de «pnpm test»): node --test scripts/db-logging-collector.integration.mjs
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts", "log-dump", "db-logging-collector.sh");
const IMAGE = "pgvector/pgvector:0.8.7-pg19-trixie";
const TAG = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const CONTAINER = `nodo-e2-pg19-${TAG}`;
const ALL_HOURS = "00-23";
let stateDir;

async function docker(...args) {
  return (await execFileAsync("docker", args, { maxBuffer: 16 * 1024 * 1024 })).stdout;
}

// Ejecuta el script con el entorno de prueba; devuelve {code, stdout, stderr}.
async function run(mode, extra = {}) {
  const env = {
    PATH: process.env.PATH,
    DS_DB_CONTAINER: CONTAINER,
    DS_DB_SUPERUSER: "postgres",
    DS_DB_STATE_DIR: stateDir,
    DS_DB_WINDOW_UTC_HOURS: ALL_HOURS,
    DS_DB_MAX_ACTIVE_SESSIONS: "5",
    DS_DB_MIN_FREE_KB: "102400",
    ...extra,
  };
  try {
    const r = await execFileAsync("sh", [SCRIPT, mode], { env, maxBuffer: 16 * 1024 * 1024 });
    return { code: 0, stdout: r.stdout, stderr: r.stderr };
  } catch (err) {
    return { code: err.code, stdout: err.stdout ?? "", stderr: err.stderr ?? "" };
  }
}

async function startedAt() {
  return (await docker("inspect", "-f", "{{.State.StartedAt}}", CONTAINER)).trim();
}

async function setting(name) {
  const out = await docker("exec", CONTAINER, "psql", "-X", "-U", "postgres", "-d", "postgres", "-qAt", "-c", `show ${name}`);
  return out.trim();
}

before(async () => {
  await docker("image", "inspect", IMAGE); // sin pull
  stateDir = mkdtempSync(join(tmpdir(), "nodo-e2-dbstate-"));
  await docker(
    "run", "-d", "--name", CONTAINER, "--label", "com.desarrolloseguro.ephemeral=E2",
    "-e", "POSTGRES_HOST_AUTH_METHOD=trust", IMAGE,
  );
  for (let i = 0; i < 90; i++) {
    const ok = await execFileAsync("docker", ["exec", CONTAINER, "pg_isready", "-U", "postgres", "-d", "postgres"]).then(() => true, () => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("PostgreSQL efímero no arrancó");
});

after(async () => {
  await execFileAsync("docker", ["rm", "-f", CONTAINER]).catch(() => {});
  if (stateDir) rmSync(stateDir, { recursive: true, force: true });
});

test("comprobaciones previas: PostgreSQL 19, logging_collector apagado, sin reinicio", async () => {
  assert.equal(Number(await setting("server_version_num")) >= 190000, true);
  const before = await startedAt();
  const r = await run("check");
  assert.equal(r.code, 0, r.stderr);
  assert.equal(await startedAt(), before, "check no debe reiniciar");
  assert.equal(await setting("logging_collector"), "off");
});

test("fuera de la ventana de baja carga: rechaza y no reinicia", async () => {
  const before = await startedAt();
  const closed = (new Date().getUTCHours() + 2) % 24;
  const window = `${String(closed).padStart(2, "0")}-${String(closed).padStart(2, "0")}`;
  const r = await run("apply", { DS_DB_WINDOW_UTC_HOURS: window, DS_DB_APPROVAL: "E2-test" });
  assert.equal(r.code, 4, r.stderr);
  assert.equal(await startedAt(), before);
  assert.equal(await setting("logging_collector"), "off");
});

test("sin aprobación del coordinador: rechaza y no reinicia", async () => {
  const before = await startedAt();
  const r = await run("apply");
  assert.equal(r.code, 6, r.stderr);
  assert.equal(await startedAt(), before);
});

test("apply con aprobación: un único reinicio, rotación por edad activa y sonda escrita en fichero", async () => {
  const before = await startedAt();
  const r = await run("apply", { DS_DB_APPROVAL: "E2-test" });
  assert.equal(r.code, 0, r.stderr);
  const after = await startedAt();
  assert.notEqual(after, before, "debe reiniciar una vez");
  assert.equal(await setting("logging_collector"), "on");
  assert.equal(await setting("log_rotation_age"), "1d");
  const probe = /E2-PROBE-[\w]+/u.exec(r.stdout)?.[0];
  assert.ok(probe, `el script debe imprimir la sonda: ${r.stdout}`);
  const datadir = (await setting("data_directory")).trim();
  const found = await docker("exec", CONTAINER, "sh", "-c", `grep -rl ${probe} ${datadir}/log`);
  assert.ok(found.trim().length > 0, "la sonda debe aparecer en un fichero de log");
});

test("segunda aplicación: rechaza (ya aplicado) y no reinicia otra vez", async () => {
  const before = await startedAt();
  const r = await run("apply", { DS_DB_APPROVAL: "E2-test" });
  assert.equal(r.code, 7, r.stderr);
  assert.equal(await startedAt(), before);
});

// Modo «quiet» (datos reales: PostgreSQL escribe al json-file, no a fichero): no registra conexiones ni desconexiones
// (que llevan la IP del cliente). Solo recarga la configuración: NO reinicia la base de datos.
test("quiet: desactiva log_connections y log_disconnections recargando la configuración, sin reinicio", async () => {
  await docker("exec", CONTAINER, "psql", "-X", "-U", "postgres", "-d", "postgres", "-qAt", "-c", "ALTER SYSTEM SET log_connections = on");
  await docker("exec", CONTAINER, "psql", "-X", "-U", "postgres", "-d", "postgres", "-qAt", "-c", "select pg_reload_conf()");
  assert.equal(await setting("log_connections"), "on");
  const before = await startedAt();
  const r = await run("quiet");
  assert.equal(r.code, 0, r.stderr);
  assert.equal(await startedAt(), before, "quiet no debe reiniciar");
  assert.equal(await setting("log_connections"), "off");
  assert.equal(await setting("log_disconnections"), "off");
});

test("revert: restaura los valores previos con un reinicio y vuelve a logging_collector off", async () => {
  const before = await startedAt();
  const r = await run("revert");
  assert.equal(r.code, 0, r.stderr);
  assert.notEqual(await startedAt(), before);
  assert.equal(await setting("logging_collector"), "off");
  assert.equal(await setting("log_destination"), "stderr");
});
