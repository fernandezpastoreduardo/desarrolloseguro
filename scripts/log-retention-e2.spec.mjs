// Condiciones E.3 del dictamen 29 cubiertas en el repositorio (lote 2, E2; persistent-logs-dump.md §20).
// Solo fixtures en directorios temporales y un docker de mentira en PATH: nunca se toca /var/lib/docker,
// ningún compose real ni journald de este equipo.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOGDUMP = join(ROOT, "scripts", "log-dump");
const CHECK = join(LOGDUMP, "check-retention.sh");
const CYCLE = join(LOGDUMP, "recreate-cycle.sh");
const JOURNALD_DIR = join(ROOT, "deploy", "journald");
const JOURNALD_TEMPLATE = join(JOURNALD_DIR, "development-security-journald.conf");
const JOURNALD_APPLY = join(JOURNALD_DIR, "apply-journald.sh");
const COMPOSE = join(ROOT, "compose.production.yaml");
const NGINX_CONF = join(ROOT, "docker", "nginx-development-security.conf");
const DEPLOY = join(ROOT, "scripts", "deploy-development-security-analysis.sh");
const PROJECT = "desarrollo-seguro";
const NOW = Date.parse("2026-12-24T04:30:00Z") / 1000; // dentro de la ventana 04-05 UTC
const DB = "d".repeat(64);
const API = "a".repeat(64);
const WEB = "e".repeat(64);
const JOB = "j".repeat(64); // contenedor del proyecto parado (perfil no activo)
const THIRD = "t".repeat(64); // contenedor ajeno al proyecto (no controlado)
const jl = (time) => JSON.stringify({ log: "x\n", stream: "stdout", time });
const ngx = (stamp, msg = "algo") => `${stamp} [warn] 1#1: ${msg}`;
const OLD_ISO = "2026-09-01T10:00:00.000000001Z";
const NEW_ISO = "2026-12-20T10:00:00.000000001Z";

// Docker de mentira: registra cada llamada y responde según fixtures en STUB_DIR.
const DOCKER_STUB = `#!/usr/bin/env bash
echo "$*" >> "$STUB_LOG"
s() { [ -f "$STUB_DIR/$1" ] && cat "$STUB_DIR/$1" || echo "$2"; }
case "$1" in
  ps) [ -f "$STUB_DIR/ps-fail" ] && { echo "Cannot connect" >&2; exit 1; }; cat "$STUB_DIR/ps-ids.txt" ;;
  inspect)
    id="\${*: -1}"; fmt="$3"
    case "$fmt" in
      *Labels*) cat "$STUB_DIR/svc-$id" ;;
      *State.Running*) s "running-$id" true ;;
      *State.Health*) s "status-$id" healthy ;;
    esac ;;
  compose)
    sub="$6"; svc="\${*: -1}"
    echo "compose:$sub:$svc" >> "$STUB_LOG"
    case "$sub" in
      ps) echo "cid-$svc" ;;
      up) [ -f "$STUB_DIR/up-fail-$svc" ] && exit 1
          # Recrear un servicio descarta la carpeta de logs de sus contenedores (como dockerd al hacer docker rm).
          for f in "$STUB_DIR"/svc-*; do
            [ "$(cat "$f")" = "$svc" ] || continue
            cid=$(basename "$f"); cid=\${cid#svc-}
            rm -f "$STUB_CONTAINERS/$cid"/*-json.log*
          done
          exit 0 ;;
      *) exit 0 ;;
    esac ;;
  rm) rm -rf "$STUB_CONTAINERS/$2"; exit 0 ;;
  *) exit 0 ;;
esac
`;

function setup(t, { ids = [API, DB, WEB], controlled = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "e2-retention-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const containers = join(root, "containers");
  const state = join(root, "state");
  const nginx = join(root, "nginx-error");
  const stub = join(root, "stub");
  const bin = join(root, "bin");
  for (const d of [containers, state, nginx, stub, bin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(bin, "docker"), DOCKER_STUB);
  chmodSync(join(bin, "docker"), 0o755);
  writeFileSync(join(root, "gate.sh"), `#!/usr/bin/env bash\necho gate >> "$STUB_LOG"\nexit $(cat "$STUB_DIR/gate-rc" 2>/dev/null || echo 0)\n`);
  chmodSync(join(root, "gate.sh"), 0o755);
  writeFileSync(join(stub, "ps-ids.txt"), (controlled ? ids : []).join("\n") + "\n");
  writeFileSync(join(stub, `svc-${API}`), "development-security-api");
  writeFileSync(join(stub, `svc-${DB}`), "development-security-database");
  writeFileSync(join(stub, `svc-${WEB}`), "development-security-web");
  writeFileSync(join(stub, `svc-${JOB}`), "development-security-processor-auditor");
  writeFileSync(join(stub, `svc-${THIRD}`), "tercero");
  writeFileSync(join(stub, `running-${JOB}`), "false");
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    STUB_DIR: stub,
    STUB_CONTAINERS: containers,
    STUB_LOG: join(root, "calls.log"),
    DS_LOG_DUMP_DOCKER_LOG_DIR: containers,
    DS_LOG_DUMP_STATE_DIR: state,
    DS_LOG_DUMP_NOW: String(NOW),
    DS_LOG_DUMP_PROJECT: PROJECT,
    DS_LOG_NGINX_ERROR_DIR: nginx,
    DS_LOG_RECREATE_COMPOSE_FILE: join(root, "compose.yaml"),
    DS_LOG_RECREATE_SERVICES: "development-security-database development-security-api development-security-web",
    DS_LOG_RECREATE_NGINX_SERVICE: "development-security-web",
    DS_LOG_RECREATE_WINDOW_UTC_HOURS: "4-5",
    DS_LOG_RECREATE_HEALTH_TIMEOUT_S: "1",
    DS_LOG_RECREATE_GATE: join(root, "gate.sh"),
  };
  for (const id of [API, DB, WEB, JOB, THIRD]) mkdirSync(join(containers, id), { recursive: true });
  return { root, containers, state, nginx, stub, env, calls: () => (existsSync(env.STUB_LOG) ? readFileSync(env.STUB_LOG, "utf8") : "") };
}
const run = (script, args, env) => spawnSync("bash", [script, ...args], { env, encoding: "utf8" });
const check = (s) => run(CHECK, [], s.env);
const cycle = (s, mode = "full") => run(CYCLE, [mode], s.env);
const logOf = (s, id, file = `${id}-json.log`) => join(s.containers, id, file);

test("comprobación: una línea de un contenedor controlado con más de 30 días hace fallar", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(OLD_ISO)}\n${jl(NEW_ISO)}\n`);
  const r = check(s);
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stdout, / old=1 /u);
});

test("comprobación: los contenedores ajenos al proyecto quedan excluidos y no cuentan", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, THIRD), `${jl(OLD_ISO)}\nsin marca\n`);
  writeFileSync(logOf(s, API), `${jl(NEW_ISO)}\n`);
  const r = check(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // Excluidos: el ajeno (THIRD) y el parado del proyecto que no es de la lista (JOB) no son contenedores controlados.
  assert.match(r.stdout, /excluded=2 /u);
  assert.match(r.stdout, / old=0 unknown=0 /u);
});

test("comprobación: el error_log de nginx con más de 30 días hace fallar", (t) => {
  const s = setup(t);
  writeFileSync(join(s.nginx, "error.log"), `${ngx("2026/09/01 10:00:00")}\n`);
  const r = check(s);
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stdout, / ngx_old=1 /u);
});

test("comprobación: una línea de nginx sin fecha reconocible hace fallar (fail-closed)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.nginx, "error.log.20261220T000000Z"), "línea sin fecha\n");
  const r = check(s);
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stdout, / ngx_unknown=1 /u);
});

test("comprobación: si docker no lista los contenedores, aborta (no cuenta ceros)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.stub, "ps-fail"), "");
  const r = check(s);
  assert.notEqual(r.status, 0, r.stdout);
  assert.doesNotMatch(r.stdout, /retention-check status=ok/u);
});

test("recreación completa: fuera de la ventana no hace nada (rc 4)", (t) => {
  const s = setup(t);
  const r = cycle({ ...s, env: { ...s.env, DS_LOG_DUMP_NOW: String(Date.parse("2026-12-24T12:00:00Z") / 1000) } });
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.equal(s.calls(), "");
});

test("recreación completa: si el periodo de 7 días no ha pasado, no recrea", (t) => {
  const s = setup(t);
  writeFileSync(join(s.state, "recreate.tsv"), `${NOW - 86400}\tok\n`);
  const r = cycle(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /reason=period/u);
  assert.doesNotMatch(s.calls(), /compose:up/u);
});

test("recreación completa: si el volcado falla no recrea nada ni archiva nginx (rc 3)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.stub, "gate-rc"), "1");
  writeFileSync(join(s.nginx, "error.log"), `${ngx("2026/12/20 10:00:00")}\n`);
  const r = cycle(s);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.doesNotMatch(s.calls(), /compose:up/u);
  assert.ok(existsSync(join(s.nginx, "error.log")), "no debe archivar si el volcado falla");
});

test("recreación completa: orden fijo, archiva nginx antes de recrearlo y deja el estado y la comprobación", (t) => {
  const s = setup(t);
  writeFileSync(join(s.nginx, "error.log"), `${ngx("2026/12/20 10:00:00")}\n`);
  const r = cycle(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ups = s.calls().split("\n").filter((l) => l.startsWith("compose:up:")).map((l) => l.split(":")[2]);
  assert.deepEqual(ups, ["development-security-database", "development-security-api", "development-security-web"]);
  assert.ok(readdirSync(s.nginx).some((f) => /^error\.log\.\d{8}T\d{6}Z$/u.test(f)), "debe quedar el archivo de nginx");
  assert.match(readFileSync(join(s.state, "recreate.tsv"), "utf8"), new RegExp(`^${NOW}\\t`, "u"));
  assert.match(r.stdout, /cycle=ok/u);
});

test("recreación completa: un servicio que no queda sano se revierte (se vuelve a levantar) y se detiene (rc 5)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.stub, `status-cid-development-security-api`), "unhealthy");
  const r = cycle(s);
  assert.equal(r.status, 5, r.stdout + r.stderr);
  const apiUps = s.calls().split("\n").filter((l) => l === "compose:up:development-security-api").length;
  assert.equal(apiUps, 2, "debe intentar la reversión");
  assert.doesNotMatch(s.calls(), /compose:up:development-security-web/u);
});

test("recreación completa: un legal hold activo impide recrear (rc 7)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.state, "holds.tsv"), ["h1", "CASO-1", "development-security-api", "2026-09-01", "2026-12-01", "incidencia", "2026-12-01T00:00:00Z", "dev", "2027-03-01", "-", "-"].join("\t") + "\n");
  const r = cycle(s);
  assert.equal(r.status, 7, r.stdout + r.stderr);
  assert.equal(s.calls(), "");
});

test("recreación por antigüedad: solo recrea los servicios con logs de más de 30 días y retira los parados", (t) => {
  const s = setup(t, { ids: [API, DB, WEB, JOB] });
  writeFileSync(logOf(s, API), `${jl(OLD_ISO)}\n`);
  writeFileSync(logOf(s, DB), `${jl(NEW_ISO)}\n`);
  writeFileSync(logOf(s, WEB), `${jl(NEW_ISO)}\n`);
  writeFileSync(logOf(s, JOB), `${jl(OLD_ISO)}\n`);
  const r = cycle(s, "over-age");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ups = s.calls().split("\n").filter((l) => l.startsWith("compose:up:")).map((l) => l.split(":")[2]);
  // Cascada: si el API se recrea, también el web posterior en la lista (dependencias).
  assert.deepEqual(ups, ["development-security-api", "development-security-web"]);
  assert.match(s.calls(), new RegExp(`^rm ${JOB}$`, "mu"));
  assert.match(r.stdout, /cycle=ok/u);
});

test("recreación por antigüedad: sin logs viejos no toca ningún contenedor", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(NEW_ISO)}\n`);
  const r = cycle(s, "over-age");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(s.calls(), /compose:up|^rm /mu);
});

test("recreación por antigüedad: un servicio controlado sin orden de recreación es un error explícito (rc 8)", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(OLD_ISO)}\n`);
  const r = cycle({ ...s, env: { ...s.env, DS_LOG_RECREATE_SERVICES: "development-security-database development-security-web" } }, "over-age");
  assert.equal(r.status, 8, r.stdout + r.stderr);
});

test("archivos de nginx: se eliminan por nombre los de más de 30 días y se conservan los recientes", (t) => {
  const s = setup(t);
  writeFileSync(join(s.nginx, "error.log.20260901T000000Z"), `${ngx("2026/09/01 10:00:00")}\n`);
  writeFileSync(join(s.nginx, "error.log.20261220T000000Z"), `${ngx("2026/12/20 10:00:00")}\n`);
  const r = cycle(s, "over-age");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(!existsSync(join(s.nginx, "error.log.20260901T000000Z")));
  assert.ok(existsSync(join(s.nginx, "error.log.20261220T000000Z")));
});

test("journald: sin la confirmación explícita no escribe nada en el destino (rc 2)", (t) => {
  const s = setup(t);
  const target = join(s.root, "journald", "development-security.conf");
  const r = spawnSync("bash", [JOURNALD_APPLY, "--apply"], {
    env: { ...s.env, DS_JOURNALD_TARGET: target, DS_JOURNALD_CONFIRM: "" },
    encoding: "utf8",
  });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.ok(!existsSync(target));
});

test("journald: la plantilla garantiza MaxRetentionSec + MaxFileSec ≤ 30 días y el aplicador la rechaza si no", (t) => {
  const s = setup(t);
  const tpl = readFileSync(JOURNALD_TEMPLATE, "utf8");
  assert.match(tpl, /^MaxRetentionSec=21d$/mu);
  assert.match(tpl, /^MaxFileSec=1d$/mu);
  const bad = join(s.root, "bad.conf");
  writeFileSync(bad, "[Journal]\nMaxRetentionSec=31d\nMaxFileSec=1d\n");
  const r = spawnSync("bash", [JOURNALD_APPLY, "--validate", bad], { env: s.env, encoding: "utf8" });
  assert.notEqual(r.status, 0, r.stdout);
});

test("compose y nginx: el error_log va a un volumen de la carpeta controlada, no a stderr", () => {
  const compose = readFileSync(COMPOSE, "utf8");
  const nginx = readFileSync(NGINX_CONF, "utf8");
  assert.match(compose, /\$\{DS_LOG_NGINX_ERROR_DIR:\?[^}]*\}:\/var\/log\/nginx-ds/u);
  assert.match(nginx, /error_log \/var\/log\/nginx-ds\/error\.log warn;/u);
  assert.doesNotMatch(nginx, /error_log \/dev\/stderr/u);
});

test("despliegue: exporta el proyecto, exige la carpeta de nginx y ejecuta la recreación por antigüedad y la comprobación al final", () => {
  const src = readFileSync(DEPLOY, "utf8");
  assert.match(src, /DS_LOG_NGINX_ERROR_DIR/u);
  assert.match(src, /export DS_LOG_DUMP_PROJECT="\$PROJECT_NAME"/u);
  const upIdx = src.lastIndexOf("up --detach --no-deps --wait");
  const cycleIdx = src.indexOf("scripts/log-dump/recreate-cycle.sh over-age");
  const checkIdx = src.indexOf("scripts/log-dump/check-retention.sh");
  assert.ok(upIdx > 0 && cycleIdx > upIdx, "la recreación por antigüedad va después de levantar los servicios");
  assert.ok(checkIdx > cycleIdx, "la comprobación va después de la recreación");
});
