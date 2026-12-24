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
  ps)
    [ -f "$STUB_DIR/ps-fail" ] && { echo "Cannot connect" >&2; exit 1; }
    if [[ "$*" == *service=* ]]; then
      want=$(printf '%s\\n' "$@" | sed -n 's/.*\\.service=//p')
      for id in $(cat "$STUB_DIR/ps-ids.txt"); do [ "$(cat "$STUB_DIR/svc-$id")" = "$want" ] && echo "$id"; done
    else
      cat "$STUB_DIR/ps-ids.txt"
    fi ;;
  inspect)
    id="\${*: -1}"; fmt="$3"
    case "$fmt" in
      *Labels*) cat "$STUB_DIR/svc-$id" ;;
      *State.Running*) s "running-$id" true ;;
      *RestartCount*)
        if [ -f "$STUB_DIR/flap-$id" ]; then
          n=$(cat "$STUB_DIR/flap-$id.n" 2>/dev/null || echo 0); echo $((n + 1)) > "$STUB_DIR/flap-$id.n"; echo "$n"
        else echo 0; fi ;;
      *State.Health*) if [ -f "$STUB_DIR/nohc-$id" ]; then echo running; else s "status-$id" healthy; fi ;;
    esac ;;
  compose)
    sub="$6"; svc="\${*: -1}"
    echo "compose:$sub:$svc" >> "$STUB_LOG"
    case "$sub" in
      ps) echo "cid-$svc" ;;
      stop)
          # Escritura justo antes de parar: debe llegar al volcado que se hace después de parar.
          for f in "$STUB_DIR"/svc-*; do
            [ "$(cat "$f")" = "$svc" ] || continue
            cid=$(basename "$f"); cid=\${cid#svc-}
            echo '{"log":"late-marker\\n","stream":"stdout","time":"2026-12-24T04:29:59.000000001Z"}' >> "$STUB_CONTAINERS/$cid/$cid-json.log"
          done
          exit 0 ;;
      start) exit 0 ;;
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
  const holdDir = join(root, "hold-protegido");
  for (const d of [containers, state, nginx, stub, bin, holdDir]) mkdirSync(d, { recursive: true });
  chmodSync(holdDir, 0o700);
  const key = join(root, "key.pem");
  const cert = join(root, "cert.pem");
  const gen = spawnSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
    "-subj", "/CN=e2-test", "-keyout", key, "-out", cert, "-days", "2"], { encoding: "utf8" });
  assert.equal(gen.status, 0, gen.stderr);
  writeFileSync(join(bin, "docker"), DOCKER_STUB);
  chmodSync(join(bin, "docker"), 0o755);
  // La puerta «vuelca»: guarda lo que hay en los json-file en ese momento (para comprobar qué llegó al volcado).
  writeFileSync(join(root, "gate.sh"), `#!/usr/bin/env bash\necho gate >> "$STUB_LOG"\ncat "$STUB_CONTAINERS"/*/*-json.log* >> "$STUB_DIR/seen.txt" 2>/dev/null\nexit $(cat "$STUB_DIR/gate-rc" 2>/dev/null || echo 0)\n`);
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
    DS_LOG_JSON_FAIL_BYTES: "52428800",
    DS_LOG_RECREATE_COMPOSE_FILE: join(root, "compose.yaml"),
    DS_LOG_RECREATE_SERVICES: "development-security-api development-security-web",
    DS_LOG_RECREATE_NGINX_SERVICE: "development-security-web",
    DS_LOG_RECREATE_WINDOW_UTC_HOURS: "4-5",
    DS_LOG_RECREATE_HEALTH_TIMEOUT_S: "1",
    DS_LOG_RECREATE_STABLE_S: "1",
    DS_LOG_RECREATE_GATE: join(root, "gate.sh"),
    DS_LOG_HOLD_DIR: holdDir,
    DS_LOG_DUMP_CERT_FILE: cert,
  };
  for (const id of [API, DB, WEB, JOB, THIRD]) mkdirSync(join(containers, id), { recursive: true });
  return { root, containers, state, nginx, stub, env, holdDir, cert, key, calls: () => (existsSync(env.STUB_LOG) ? readFileSync(env.STUB_LOG, "utf8") : "") };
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

test("comprobación de tamaño: un json-file controlado por encima de DS_LOG_JSON_FAIL_BYTES hace fallar", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(NEW_ISO)}\n${jl(NEW_ISO)}\n`);
  const r = run(CHECK, [], { ...s.env, DS_LOG_JSON_FAIL_BYTES: "10" });
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stdout, / oversize=1 /u);
  const ok = run(CHECK, [], { ...s.env, DS_LOG_JSON_FAIL_BYTES: "100000000" });
  assert.equal(ok.status, 0, ok.stdout);
  assert.match(ok.stdout, / oversize=0 /u);
});

test("comprobación de tamaño: sin DS_LOG_JSON_FAIL_BYTES la comprobación no arranca (sin valor por defecto)", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(NEW_ISO)}\n`);
  const env = { ...s.env };
  delete env.DS_LOG_JSON_FAIL_BYTES;
  const r = run(CHECK, [], env);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /DS_LOG_JSON_FAIL_BYTES/u);
});

// Fallos del riesgo RO (§21): nada de recrear ocurre si falta una variable o si la base de datos tiene líneas viejas.
test("recreate-cycle: sin DS_LOG_JSON_FAIL_BYTES falla antes de cualquier llamada que cambie contenedores", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(OLD_ISO)}\n`);
  const env = { ...s.env };
  delete env.DS_LOG_JSON_FAIL_BYTES;
  const r = run(CYCLE, ["over-age"], env);
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stderr, /DS_LOG_JSON_FAIL_BYTES/u);
  assert.doesNotMatch(s.calls(), /\b(up|rm|stop|restart)\b/u);
});

test("recreate-cycle plan: con líneas viejas en la base de datos devuelve 8 y no cambia ningún contenedor", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, DB), `${jl(OLD_ISO)}\n`);
  const r = cycle(s, "plan");
  assert.equal(r.status, 8, r.stderr);
  assert.doesNotMatch(s.calls(), /\b(up|rm|stop|restart)\b/u);
});

test("recreate-cycle plan: sin líneas viejas devuelve 0 y no cambia ningún contenedor", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(NEW_ISO)}\n`);
  const r = cycle(s, "plan");
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(s.calls(), /\b(up|rm|stop|restart)\b/u);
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
  assert.deepEqual(ups, ["development-security-api", "development-security-web"]);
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

test("base de datos: nunca se recrea; si está en la lista la configuración se rechaza (rc 2) sin efectos", (t) => {
  const s = setup(t);
  const r = cycle({ ...s, env: { ...s.env, DS_LOG_RECREATE_SERVICES: "development-security-database development-security-api" } });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /database_never_recreated/u);
  assert.equal(s.calls(), "");
});

test("base de datos: con líneas de más de 30 días no se recrea ni se retira (rc 8, explícito)", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, DB), '{"log":"x\\n","stream":"stderr","time":"2026-09-01T00:00:00.000000000Z"}\n');
  const r = cycle(s, "over-age");
  assert.equal(r.status, 8, r.stdout + r.stderr);
  assert.match(r.stderr, /database_over_age service=development-security-database/u);
  assert.doesNotMatch(s.calls(), /^(compose:up|rm )/mu);
});

test("volcado: el proyecto de compose sale de DS_LOG_DUMP_PROJECT y no está fijado en el script", () => {
  const src = readFileSync(join(LOGDUMP, "dump.sh"), "utf8");
  assert.doesNotMatch(src, /--project-name desarrollo-seguro/u);
  assert.match(src, /--project-name "\$DS_LOG_DUMP_PROJECT"/u);
  assert.match(src, /require_env DS_LOG_DUMP_DIR[\s\S]*?DS_LOG_DUMP_PROJECT/u);
});

// E-1 (revisión dotese-sec): cada servicio se para, se vuelca y solo después se recrea. Lo escrito justo antes de
// parar debe llegar al volcado. Si la puerta falla tras parar, el servicio se vuelve a arrancar sin recrearlo.
const order = (s) => s.calls().split("\n").filter((l) => /^compose:(stop|up):|^gate$|^compose:start:/u.test(l));
test("E-1: cada servicio se para, se vuelca y después se recrea (en ese orden, servicio a servicio)", (t) => {
  const s = setup(t);
  const r = cycle(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(order(s), [
    "compose:stop:development-security-api", "gate", "compose:up:development-security-api",
    "compose:stop:development-security-web", "gate", "compose:up:development-security-web",
  ]);
});

test("E-1: lo escrito justo antes de parar llega al volcado (no se pierde entre puerta y recreación)", (t) => {
  const s = setup(t);
  const r = cycle(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(readFileSync(join(s.stub, "seen.txt"), "utf8"), /late-marker/u);
});

test("E-1: si la puerta falla tras parar, el servicio vuelve a arrancar sin recrearlo y no se borra nada (rc 3)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.stub, "gate-rc"), "1");
  const r = cycle(s);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.ok(order(s).includes("compose:start:development-security-api"), "debe rearrancar lo parado");
  assert.doesNotMatch(s.calls(), /^compose:up:/mu);
  assert.doesNotMatch(s.calls(), /^rm /mu);
});

// E-5 (revisión dotese-sec): sin healthcheck, «running» no basta si el contenedor se reinicia en bucle.
test("E-5: un servicio sin healthcheck que reinicia en bucle no se da por sano (rc 5)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.stub, `nohc-cid-development-security-api`), "1");
  writeFileSync(join(s.stub, `flap-cid-development-security-api`), "1");
  const r = cycle(s);
  assert.equal(r.status, 5, r.stdout + r.stderr);
  assert.doesNotMatch(s.calls(), /compose:up:development-security-web/u);
});

test("E-5: un servicio sin healthcheck estable sí se da por bueno (rc 0)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.stub, `nohc-cid-development-security-api`), "1");
  const r = cycle(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

// Legal hold (dictamen 31, norma 32): NO se rechaza la recreación. Los registros del caso se aíslan en una copia
// protegida cifrada antes de recrear; el resto se rota/recrea con normalidad.
const HOLD_LINE = (from, to, services = "development-security-api", lifted = "-") =>
  ["h1", "CASO-1", services, from, to, "reclamacion", "2026-12-01T00:00:00Z", "dev", "2027-03-01", lifted, "-"].join("\t") + "\n";
const copiesOf = (s) => {
  const d = join(s.holdDir, "h1");
  return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".cms")) : [];
};

// Hallazgo de la prueba real con la imagen API (E2-dump-real): el spool era de root 0700 y el contenedor corre como
// `node` (uid 1000): EACCES al escribir records.tsv. El volcado debe entregar el spool al usuario de la imagen.
test("volcado: el spool se entrega al usuario del contenedor (DS_LOG_DUMP_SPOOL_UID obligatorio)", () => {
  const src = readFileSync(join(LOGDUMP, "dump.sh"), "utf8");
  assert.match(src, /DS_LOG_DUMP_SPOOL_UID/u, "la variable debe ser obligatoria");
  assert.match(src, /chown "\$DS_LOG_DUMP_SPOOL_UID" "\$P"/u);
});

// Segundo hallazgo de la prueba real (E2-dump-real, dump 2): prev-watermark se copia como root 600 y el contenedor
// (uid 1000) no puede leerlo: EACCES, el volcado incremental falla siempre desde la segunda pasada.
test("volcado: el watermark previo se entrega al usuario del contenedor (segunda pasada)", () => {
  const src = readFileSync(join(LOGDUMP, "dump.sh"), "utf8");
  assert.match(src, /cp "\$WM" "\$P\/prev-watermark"\n\s*chown "\$DS_LOG_DUMP_SPOOL_UID" "\$P\/prev-watermark"/u);
});

test("legal hold: los registros del caso se aíslan cifrados y se recrea con normalidad (rc 0)", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(OLD_ISO)}\n${jl("2026-11-15T10:00:00.000000001Z")}\n`);
  writeFileSync(join(s.state, "holds.tsv"), HOLD_LINE("2026-08-01", "2026-10-01"));
  const r = cycle(s, "over-age");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(s.calls(), /compose:up:development-security-api/u);
  const files = copiesOf(s);
  assert.equal(files.length, 1, "una copia protegida por hold y contenedor" + r.stdout + r.stderr);
  const plain = spawnSync("openssl", ["cms", "-decrypt", "-inform", "DER", "-in", join(s.holdDir, "h1", files[0]), "-recip", s.cert, "-inkey", s.key], { encoding: "utf8" });
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.stdout, `${jl(OLD_ISO)}\n`, "solo las líneas del caso (en el rango), no las demás");
  const reg = readFileSync(join(s.holdDir, "h1", "copies.tsv"), "utf8");
  assert.match(reg, /\tdevelopment-security-api\t[0-9a-f]{64}\t1\t/u);
  assert.match(readFileSync(join(s.holdDir, "access.tsv"), "utf8"), /\tcreated\th1\t/u);
});

test("legal hold: si la copia protegida no se puede crear, no se recrea ni se borra nada (rc 9)", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.state, "holds.tsv"), HOLD_LINE("2026-08-01", "2026-10-01"));
  const r = cycle({ ...s, env: { ...s.env, DS_LOG_DUMP_CERT_FILE: join(s.root, "no-existe.pem") } }, "over-age");
  assert.equal(r.status, 9, r.stdout + r.stderr);
  assert.doesNotMatch(s.calls(), /^(compose:up|rm )/mu);
  assert.ok(existsSync(logOf(s, API)), "el log activo sigue en su sitio");
});

test("legal hold: sin registros del caso en el rango no hay copia y lo demás se elimina con normalidad", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.state, "holds.tsv"), HOLD_LINE("2025-01-01", "2025-02-01"));
  const r = cycle(s, "over-age");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(copiesOf(s).length, 0);
  assert.match(s.calls(), /compose:up:development-security-api/u);
});

test("legal hold: al levantarlo, hold.sh borra la copia protegida y lo anota en el acceso", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, API), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.state, "holds.tsv"), HOLD_LINE("2026-08-01", "2026-10-01"));
  assert.equal(cycle(s, "over-age").status, 0);
  assert.equal(copiesOf(s).length, 1);
  const r = run(join(LOGDUMP, "hold.sh"), ["lift", "h1", "responsable"], s.env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(!existsSync(join(s.holdDir, "h1")) || readdirSync(join(s.holdDir, "h1")).length === 0, "copias borradas");
  assert.match(readFileSync(join(s.holdDir, "access.tsv"), "utf8"), /\tdeleted\th1\t/u);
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
  const r = cycle({ ...s, env: { ...s.env, DS_LOG_RECREATE_SERVICES: "development-security-web" } }, "over-age");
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
  assert.match(nginx, /error_log \/var\/log\/nginx-ds\/error\.pipe warn;/u);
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

// Dictamen 34 (A4): copiar y aislar el error_log activo ANTES de rotarlo; el hold fija categorías.
// Fila de 12 columnas: ... liftedAt liftedBy categorias.
const HOLD_ROW = (services, categories) =>
  ["h1", "CASO-1", services, "2026-08-01", "2026-10-01", "reclamacion", "2026-12-01T00:00:00Z", "dev", "2027-03-01", "-", "-", categories].join("\t") + "\n";
const NGINX_LINE = "2026/12/20 10:00:00 [error] 1#1: client: 203.0.113.9, request: \"GET /app/x\"\n";
const nginxCopiesOf = (s) => copiesOf(s).filter((f) => f.startsWith("development-security-web-cid-developm"));

test("dictamen 34 A4: el error_log activo de nginx se copia cifrado ANTES de archivarlo si un hold lo cubre", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, WEB), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.nginx, "error.log"), NGINX_LINE);
  writeFileSync(join(s.state, "holds.tsv"), HOLD_ROW("development-security-web", "error_nginx"));
  const r = cycle(s, "over-age");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const files = nginxCopiesOf(s);
  assert.equal(files.length, 1, "una copia cifrada del error_log activo");
  const plain = spawnSync("openssl", ["cms", "-decrypt", "-inform", "DER", "-in", join(s.holdDir, "h1", files[0]), "-recip", s.cert, "-inkey", s.key], { encoding: "utf8" });
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.stdout, NGINX_LINE, "la copia contiene el error_log activo completo");
  const archived = readdirSync(s.nginx).filter((f) => /^error\.log\.[0-9TZ]+$/u.test(f));
  assert.equal(archived.length, 1, "el activo se archiva después de la copia");
});

test("dictamen 34 A4: si la copia del error_log de nginx falla, no se archiva ni se recrea nada (rc 9)", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, WEB), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.nginx, "error.log"), NGINX_LINE);
  writeFileSync(join(s.state, "holds.tsv"), HOLD_ROW("development-security-web", "error_nginx"));
  const r = cycle({ ...s, env: { ...s.env, DS_LOG_DUMP_CERT_FILE: join(s.root, "no-existe.pem") } }, "over-age");
  assert.equal(r.status, 9, r.stdout + r.stderr);
  assert.ok(existsSync(join(s.nginx, "error.log")), "el error_log activo sigue en su sitio");
  assert.doesNotMatch(s.calls(), /compose:up:development-security-web/u);
});

test("dictamen 34 A4: un hold limitado a json no copia el error_log de nginx", (t) => {
  const s = setup(t);
  writeFileSync(logOf(s, WEB), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.nginx, "error.log"), NGINX_LINE);
  writeFileSync(join(s.state, "holds.tsv"), HOLD_ROW("development-security-web", "json"));
  const r = cycle(s, "over-age");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(nginxCopiesOf(s).length, 0, "categoría json no cubre error_nginx");
});

test("dictamen 34 A4: hold.sh place exige 10 argumentos y categorías de la lista cerrada, y las guarda", (t) => {
  const s = setup(t);
  const args = ["h9", "CASO-9", "development-security-web", "2026-08-01", "2026-10-01", "reclamacion", "responsable", "2027-03-01"];
  const ok = run(join(LOGDUMP, "hold.sh"), ["place", ...args, "error_nginx,json"], s.env);
  assert.equal(ok.status, 0, ok.stderr);
  const row = readFileSync(join(s.state, "holds.tsv"), "utf8").trim().split("\t");
  assert.equal(row.length, 12);
  assert.equal(row[11], "error_nginx,json");
  const bad = run(join(LOGDUMP, "hold.sh"), ["place", "h8", ...args.slice(1), "tarta"], s.env);
  assert.notEqual(bad.status, 0, "categoría fuera de la lista cerrada");
  const short = run(join(LOGDUMP, "hold.sh"), ["place", ...args], s.env);
  assert.notEqual(short.status, 0, "sin categorías no se coloca el hold");
});

test("reconciliación con nodo/U1: una sola configuración de nginx (error a tubería filtrada, access_log off) y un único anclaje json-file", () => {
  const conf = readFileSync(NGINX_CONF, "utf8");
  assert.match(conf, /^\s*access_log off;/mu);
  assert.doesNotMatch(conf, /error_log\s+\/dev\/(stdout|stderr)/u, "nada de error_log a stdout/stderr (U1 y E2 coinciden en no sacar IP por stdout)");
  assert.match(conf, /error_log\s+\/var\/log\/nginx-ds\/error\.pipe\s+warn;/u);
  const compose = readFileSync(COMPOSE, "utf8");
  assert.equal((compose.match(/^x-[a-z-]*logging:/gmu) || []).length, 1, "un único anclaje de logging json-file");
  assert.doesNotMatch(compose, /x-json-file-logging/u, "el anclaje 10m×3 de nodo/U1 no se fusiona: gobierna x-ds-json-logging");
});

// Dictamen LH1, 8.c: la conservación excepcional por decisión interna se llama «conservación preventiva interna»
// (motivo propio, no deber_legal). El motivo deber_legal exige norma, requerimiento u orden documentados fuera del sistema.
test("dictamen LH1 8.c: hold.sh acepta el motivo conservacion_preventiva para una conservación preventiva interna", (t) => {
  const s = setup(t);
  const args = ["h10", "CASO-10", "development-security-web", "2026-08-01", "2026-10-01", "conservacion_preventiva", "responsable", "2027-03-01", "error_nginx"];
  const r = run(join(LOGDUMP, "hold.sh"), ["place", ...args], s.env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const row = readFileSync(join(s.state, "holds.tsv"), "utf8").trim().split("\t");
  assert.equal(row[5], "conservacion_preventiva");
});

// Dictamen LH1 8.a–8.c: documentación de minimización del registro, del hold por líneas y de la conservación interna,
// con los residuales explícitos. Copia idéntica del dictamen en agentic-guidelines.
test("dictamen LH1 8.a–8.c: documento de minimización y hold, con residuales, y copia idéntica del dictamen", () => {
  const doc = readFileSync(join(ROOT, "doc", "legal-hold-and-minimization.md"), "utf8");
  for (const marker of ["8.a", "8.b", "8.c", "conservacion_preventiva", "Residual", "deber_legal", "URI", "referer", "user-agent"]) {
    assert.ok(doc.includes(marker), `falta «${marker}» en doc/legal-hold-and-minimization.md`);
  }
  assert.ok(existsSync(join(ROOT, "agentic-guidelines", "desarrollo-seguro", "legal-dictamen-lh1.md")), "falta la copia del dictamen LH1");
});
