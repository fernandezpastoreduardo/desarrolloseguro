// P4-3. Volcado de logs en el despliegue, fail-closed (persistent-logs-dump.md §3.3, §8, D5).
// Pruebas con dobles: el script del despliegue corre en un directorio temporal con etapas y `docker` simulados.
// Ninguna prueba ejecuta un despliegue real. El script exige root antes de cualquier efecto; si no lo es,
// la prueba se omite de forma explícita. Si existe /opt/desarrollo-seguro, también se omite: el script usa
// esa ruta fija y no se toca un host real.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEPLOY = join(HERE, "deploy-development-security-analysis.sh");
const REVISION = "a".repeat(40);
const STUB_STAGES = ["verify", "dump", "rotate"];
const LOG_DUMP_ENV = {
  DS_LOG_DUMP_DIR: "/dummy/dir",
  DS_LOG_DUMP_STATE_DIR: "/dummy/state",
  DS_LOG_DUMP_SPOOL_DIR: "/dummy/spool",
  DS_LOG_DUMP_CERT_FILE: "/dummy/cert.pem",
  DS_LOG_DUMP_COMPOSE_FILE: "compose.production.yaml",
  DS_LOG_DUMP_API_IMAGE: "desarrolloseguro-api:local",
  DS_LOG_DUMP_ENTRY: "scripts/log-dump/redact-cli.mjs",
  DS_LOG_DUMP_DOCKER_LOG_DIR: "/dummy/containers",
  DS_LOG_RECREATE_SERVICES: "development-security-api development-security-web",
  DS_LOG_HOLD_DIR: "/srv/desarrollo-seguro-holds-test",
  DS_LOG_RECREATE_NGINX_SERVICE: "development-security-web",
  DS_LOG_RECREATE_HEALTH_TIMEOUT_S: "1",
  DS_LOG_RECREATE_STABLE_S: "1",
  DS_LOG_DUMP_SPOOL_UID: "1000",
  DS_LOG_RECREATE_WINDOW_UTC_HOURS: "3-4",
};
const skipReason = () => {
  if (typeof process.getuid === "function" && process.getuid() !== 0) return "requiere root: el script lo exige antes de cualquier efecto";
  if (existsSync("/opt/desarrollo-seguro")) return "existe /opt/desarrollo-seguro: el script usaría esa ruta fija";
  return false;
};

// Entorno: copia del script, etapas y `docker` como dobles que registran cada llamada en `calls.log`.
function setup(t, { failStage = "", omitEnv = "" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "deploy-logdump-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const calls = join(root, "calls.log");
  writeFileSync(calls, "");
  mkdirSync(join(root, "scripts", "log-dump"), { recursive: true });
  const record = (name) => `#!/usr/bin/env bash\necho "${name} $*" >> "${calls}"\n` +
    (failStage === name ? "exit 1\n" : "exit 0\n");
  writeFileSync(join(root, "scripts", "deploy-development-security-analysis.sh"), readFileSync(DEPLOY));
  for (const n of ["create-development-security-egress-network.sh", "configure-development-security-egress-firewall.sh"]) {
    writeFileSync(join(root, "scripts", n), record(n.includes("egress-network") ? "egress" : "firewall"), { mode: 0o755 });
  }
  for (const stage of [...STUB_STAGES, "recreate-cycle", "check-retention", "pre-replace"]) {
    writeFileSync(join(root, "scripts", "log-dump", `${stage}.sh`), record(stage), { mode: 0o755 });
  }
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "docker"), `#!/usr/bin/env bash\necho "docker $*" >> "${calls}"\nexit 0\n`, { mode: 0o755 });
  // La carpeta de nginx se crea dentro de la prueba (el despliegue hace install -d sobre ella).
  const env = {
    ...process.env, PATH: `${bin}:${process.env.PATH}`, AUDIT_ALLOWED_NETWORKS: "10.0.0.0/8", ...LOG_DUMP_ENV,
    DS_LOG_NGINX_ERROR_DIR: join(root, "nginx-error"),
    DS_LOG_JSON_FAIL_BYTES: "52428800",
    DS_LOG_JSON_MAX_BYTES: "52428800",
    DS_LOG_JSON_ALERT_PCT: "80",
    DS_LOG_JSON_BUDGET_BYTES_PER_HOUR: "26214400",
  };
  for (const k of omitEnv ? [omitEnv] : []) delete env[k];
  return { root, calls, env };
}

const runDeploy = (s) => spawnSync("bash", ["scripts/deploy-development-security-analysis.sh", REVISION], { cwd: s.root, env: s.env, encoding: "utf8" });
const callsOf = (s) => readFileSync(s.calls, "utf8").trim().split("\n").filter(Boolean).map((l) => l.split(" ")[0]);

test("un fallo de verify (M6) detiene el despliegue antes de tocar docker", (t) => {
  const skip = skipReason(); if (skip) return t.skip(skip);
  const s = setup(t, { failStage: "verify" });
  const r = runDeploy(s);
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /development_security_log_dump_failed=verify/u);
  assert.deepEqual(callsOf(s), ["egress", "firewall", "verify"]);
});

test("un fallo de dump (M5) impide rotate y cualquier llamada a docker", (t) => {
  const skip = skipReason(); if (skip) return t.skip(skip);
  const s = setup(t, { failStage: "dump" });
  const r = runDeploy(s);
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /development_security_log_dump_failed=dump/u);
  assert.deepEqual(callsOf(s), ["egress", "firewall", "verify", "dump"]);
});

test("un fallo de rotate (M7) detiene el despliegue antes de recrear contenedores", (t) => {
  const skip = skipReason(); if (skip) return t.skip(skip);
  const s = setup(t, { failStage: "rotate" });
  const r = runDeploy(s);
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /development_security_log_dump_failed=rotate/u);
  assert.deepEqual(callsOf(s), ["egress", "firewall", "verify", "dump", "rotate"]);
});

test("sin variable de volcado el despliegue falla antes de cualquier etapa (sin valores por defecto)", (t) => {
  const skip = skipReason(); if (skip) return t.skip(skip);
  const s = setup(t, { omitEnv: "DS_LOG_DUMP_SPOOL_DIR" });
  const r = runDeploy(s);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /development_security_log_dump_config_missing=DS_LOG_DUMP_SPOOL_DIR/u);
  assert.deepEqual(callsOf(s), ["egress", "firewall"]);
});

test("con todas las etapas correctas, el orden es verify, dump, rotate y solo después el resto del despliegue", (t) => {
  const skip = skipReason(); if (skip) return t.skip(skip);
  const s = setup(t);
  const r = runDeploy(s);
  // El resto del script comprueba credenciales de auditoría en /opt y termina ahí (rc 2), antes de cualquier efecto.
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /development_security_processor_audit_credential_missing/u);
  assert.deepEqual(callsOf(s), ["egress", "firewall", "verify", "dump", "rotate"]);
});

// E-2 (revisión dotese-sec): antes del primer `up` que puede sustituir contenedores controlados debe ir
// pre-replace.sh (parar → volcar → copiar holds). Prueba estática: el despliegue real exige root y credenciales en /opt.
test("E-2: antes del primer up que puede sustituir contenedores controlados se para, vuelca y copia (pre-replace.sh)", () => {
  const src = readFileSync(DEPLOY, "utf8");
  const pre = src.indexOf("scripts/log-dump/pre-replace.sh");
  const firstUp = src.indexOf("up --detach --no-deps --wait development-security-runtime-coordinator");
  assert.ok(pre > 0, "el despliegue debe llamar a pre-replace.sh");
  assert.ok(firstUp > pre, "pre-replace.sh debe ir antes del primer up");
  const block = src.slice(pre, firstUp);
  for (const svc of ["development-security-worker", "development-security-api", "development-security-web"]) {
    assert.match(block, new RegExp(svc, "u"), `pre-replace debe cubrir ${svc}`);
  }
  assert.doesNotMatch(block, /development-security-database/u, "la base de datos nunca se recrea ni se para");
});

// Riesgo RO §21 (1): nginx escribe su error_log al FIFO del filtro. El filtro debe estar sano ANTES de web: sin FIFO,
// nginx crearía un fichero normal y escribiría IP sin filtrar. Prueba estática (el despliegue real exige root y /opt).
test("RO-1: el filtro de error_log arranca y se espera sano antes del up que incluye web", () => {
  const src = readFileSync(DEPLOY, "utf8");
  const filterUp = src.indexOf("up --detach --no-deps --wait development-security-error-filter");
  const webUp = src.indexOf("development-security-api development-security-worker");
  assert.ok(filterUp > 0, "falta el up del filtro de error_log");
  assert.ok(webUp > filterUp, "el filtro debe levantarse antes del up que incluye web");
  assert.doesNotMatch(src.slice(filterUp, webUp), /development-security-web/u);
});

// Riesgo RO §21 (4): el corte por antigüedad de la base de datos no debe fallar después de recrear la aplicación.
// El plan (recreate-cycle plan) se ejecuta antes de cualquier construcción o up: si la base de datos tiene líneas
// viejas, el despliegue se detiene con código 4 sin haber cambiado nada.
test("RO-4: el plan de retención se ejecuta antes de construir o levantar nada", () => {
  const src = readFileSync(DEPLOY, "utf8");
  const plan = src.indexOf("recreate-cycle.sh plan");
  const firstBuild = src.indexOf("docker build");
  assert.ok(plan > 0, "falta el plan de retención");
  assert.ok(plan < firstBuild, "el plan debe ir antes del primer docker build");
  assert.match(src.slice(plan, plan + 200), /exit 4/u);
});

// Riesgo RO §21 (3): todas las variables que json-log-watch-all.sh exige se validan antes de cualquier efecto.
test("RO-3: sin DS_LOG_JSON_MAX_BYTES el despliegue falla antes de cualquier efecto", (t) => {
  const skip = skipReason(); if (skip) return t.skip(skip);
  const s = setup(t, { omitEnv: "DS_LOG_JSON_MAX_BYTES" });
  const r = runDeploy(s);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /DS_LOG_JSON_MAX_BYTES/u);
  assert.deepEqual(callsOf(s), ["egress", "firewall"]);
});

test("la purga por antigüedad no forma parte del despliegue (sigue pendiente de decisión)", (t) => {
  const skip = skipReason(); if (skip) return t.skip(skip);
  const s = setup(t);
  runDeploy(s);
  assert.ok(!callsOf(s).includes("purge"));
});
