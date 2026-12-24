// Ventana de PostgreSQL (dictamen 34 A5; scripts/log-dump/db-window-recreate.sh). Solo fixtures en directorios temporales
// y un docker de mentira en PATH: nunca se toca ningún contenedor, compose ni host real.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOGDUMP = join(ROOT, "scripts", "log-dump");
const WINDOW = join(LOGDUMP, "db-window-recreate.sh");
const DB = "d".repeat(64);
const PROJECT = "desarrollo-seguro";
const IN_WINDOW = Date.parse("2026-12-24T03:30:00Z") / 1000;
const OUT_WINDOW = Date.parse("2026-12-24T10:00:00Z") / 1000;
const OLD_ISO = "2026-09-01T10:00:00.000000001Z";
const NEW_ISO = "2026-12-20T10:00:00.000000001Z";
const jl = (time) => JSON.stringify({ log: "x\n", stream: "stdout", time });

// Docker de mentira. «up --force-recreate» de la BD borra su json-file (como dockerd al recrear), salvo keep-logs.
const DOCKER_STUB = `#!/usr/bin/env bash
echo "$*" >> "$STUB_LOG"
case "$1" in
  ps) cat "$STUB_DIR/ids.txt" ;;
  inspect) if [ -f "$STUB_DIR/unhealthy" ]; then echo unhealthy; else echo healthy; fi ;;
  compose)
    sub="$6"; svc="\${*: -1}"
    echo "compose:$sub:$svc" >> "$STUB_LOG"
    case "$sub" in
      ps) echo "cid-$svc" ;;
      up)
        if [[ "$*" == *--force-recreate* ]] && [ ! -f "$STUB_DIR/keep-logs" ]; then rm -f "$STUB_CONTAINERS/${DB}"/*-json.log*; fi
        exit 0 ;;
      *) exit 0 ;;
    esac ;;
  *) exit 0 ;;
esac
`;

function setup(t, { now = IN_WINDOW } = {}) {
  const root = mkdtempSync(join(tmpdir(), "e2-dbwin-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const containers = join(root, "containers");
  const dbDir = join(containers, DB);
  const state = join(root, "state");
  const stub = join(root, "stub");
  const bin = join(root, "bin");
  const holdDir = join(root, "hold-protegido");
  for (const d of [dbDir, state, stub, bin, holdDir]) mkdirSync(d, { recursive: true });
  chmodSync(holdDir, 0o700);
  const key = join(root, "key.pem");
  const cert = join(root, "cert.pem");
  const gen = spawnSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
    "-subj", "/CN=e2-test", "-keyout", key, "-out", cert, "-days", "2"], { encoding: "utf8" });
  assert.equal(gen.status, 0, gen.stderr);
  writeFileSync(join(bin, "docker"), DOCKER_STUB);
  chmodSync(join(bin, "docker"), 0o755);
  writeFileSync(join(root, "gate.sh"), `#!/usr/bin/env bash\necho gate >> "$STUB_LOG"\nexit $(cat "$STUB_DIR/gate-rc" 2>/dev/null || echo 0)\n`);
  chmodSync(join(root, "gate.sh"), 0o755);
  const compose = join(root, "compose.yaml");
  writeFileSync(compose, "services: {}\n");
  writeFileSync(join(stub, "ids.txt"), `${DB}\n`);
  writeFileSync(join(state, "holds.tsv"), "");
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    STUB_DIR: stub,
    STUB_CONTAINERS: containers,
    STUB_LOG: join(root, "calls.log"),
    DS_LOG_DUMP_DOCKER_LOG_DIR: containers,
    DS_LOG_DUMP_STATE_DIR: state,
    DS_LOG_DUMP_PROJECT: PROJECT,
    DS_LOG_DUMP_NOW: String(now),
    DS_LOG_RECREATE_COMPOSE_FILE: compose,
    DS_LOG_RECREATE_GATE: join(root, "gate.sh"),
    DS_LOG_HOLD_DIR: holdDir,
    DS_LOG_DUMP_CERT_FILE: cert,
    DS_LOG_RECREATE_HEALTH_TIMEOUT_S: "3",
    DS_DB_WINDOW_UTC_HOURS: "3-4",
    DS_LOG_NGINX_ERROR_DIR: join(root, "nginx"),
  };
  delete env.DS_DB_CONFIRM;
  return { root, env, stub, dbDir, holdDir, cert, key, state,
    calls: () => (existsSync(join(root, "calls.log")) ? readFileSync(join(root, "calls.log"), "utf8") : "") };
}
const run = (s, args, extra = {}) => spawnSync("bash", [WINDOW, ...args], { env: { ...s.env, ...extra }, encoding: "utf8" });
const CONFIRM = { DS_DB_CONFIRM: "RECREAR-BD-VENTANA" };
const holdRow = (services, categories) =>
  ["h1", "CASO-1", services, "2026-08-01", "2026-10-01", "reclamacion", "2026-12-01T00:00:00Z", "dev", "2027-03-01", "-", "-", categories].join("\t") + "\n";

test("plan: inventario y comprobaciones previas sin efectos (rc 0, sin parada, sin estado)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.dbDir, `${DB}-json.log`), `${jl(OLD_ISO)}\n${jl(NEW_ISO)}\n`);
  const r = run(s, ["plan"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /db_window=plan cid=dddddddddddd lines=2 old=1 unknown=0/u);
  assert.doesNotMatch(s.calls(), /compose:(stop|up)/u);
  assert.ok(!existsSync(join(s.state, "db-window.tsv")), "plan no escribe estado");
});

test("apply sin confirmación explícita: rc 2 y nada que parar", (t) => {
  const s = setup(t);
  writeFileSync(join(s.dbDir, `${DB}-json.log`), `${jl(OLD_ISO)}\n`);
  const r = run(s, ["apply"]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.doesNotMatch(s.calls(), /compose:(stop|up)/u);
});

test("apply fuera de la ventana UTC: rc 4 y nada que parar", (t) => {
  const s = setup(t, { now: OUT_WINDOW });
  writeFileSync(join(s.dbDir, `${DB}-json.log`), `${jl(OLD_ISO)}\n`);
  const r = run(s, ["apply"], CONFIRM);
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.doesNotMatch(s.calls(), /compose:(stop|up)/u);
});

test("apply: para la BD, vuelca (puerta), copia los holds, recrea, comprueba edad y deja estado (rc 0)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.dbDir, `${DB}-json.log`), `${jl(OLD_ISO)}\n${jl(NEW_ISO)}\n`);
  writeFileSync(join(s.state, "holds.tsv"), holdRow("development-security-database", "json"));
  const r = run(s, ["apply"], CONFIRM);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const calls = s.calls().split("\n");
  const at = (re) => calls.findIndex((l) => re.test(l));
  const stopAt = at(/^compose:stop:/u), gateAt = at(/^gate$/u), upAt = at(/^compose:up:/u);
  assert.ok(stopAt >= 0 && gateAt > stopAt && upAt > gateAt, "orden: parar, volcar, recrear (sin escrituras entre medias)");
  const copies = readdirSync(join(s.holdDir, "h1")).filter((f) => f.endsWith(".cms"));
  assert.equal(copies.length, 1, "copia protegida de los holds de la BD");
  assert.equal(existsSync(join(s.dbDir, `${DB}-json.log`)), false, "la recreación acota el json-file");
  assert.match(readFileSync(join(s.state, "db-window.tsv"), "utf8"), /\tapply\tok\tdddddddddddd/u);
});

test("apply: si el volcado falla, revierte (vuelve a levantar la BD) y no recrea (rc 3)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.dbDir, `${DB}-json.log`), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.stub, "gate-rc"), "1");
  const r = run(s, ["apply"], CONFIRM);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.doesNotMatch(s.calls(), /--force-recreate/u);
  assert.match(s.calls(), /compose:up:/u, "reversión: se vuelve a levantar la BD");
  assert.ok(existsSync(join(s.dbDir, `${DB}-json.log`)), "las líneas siguen en su sitio");
});

test("apply: si la copia de holds no se crea, no se recrea nada (rc 9)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.dbDir, `${DB}-json.log`), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.state, "holds.tsv"), holdRow("development-security-database", "json"));
  const r = run(s, ["apply"], { ...CONFIRM, DS_LOG_DUMP_CERT_FILE: join(s.root, "no-existe.pem") });
  assert.equal(r.status, 9, r.stdout + r.stderr);
  assert.doesNotMatch(s.calls(), /--force-recreate/u);
  assert.ok(existsSync(join(s.dbDir, `${DB}-json.log`)));
});

// BD que no queda sana tras recrear → reversión y rc 5, sin registrar «ok». Cubre la mutación M9 (salud ignorada) de
// lote2/out/E2-mutaciones-db.log.
test("apply: si la BD no queda sana tras recrear, revierte y sale con rc 5", (t) => {
  const s = setup(t);
  writeFileSync(join(s.dbDir, `${DB}-json.log`), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.stub, "unhealthy"), "");
  const r = run(s, ["apply"], CONFIRM);
  assert.equal(r.status, 5, r.stdout + r.stderr);
  assert.match(s.calls(), /--force-recreate/u, "la recreación se intentó");
  assert.match(readFileSync(join(s.state, "db-window.tsv"), "utf8"), /\tapply\tunhealthy\t/u);
  assert.doesNotMatch(readFileSync(join(s.state, "db-window.tsv"), "utf8"), /\tapply\tok\t/u);
});

test("apply: si quedan líneas de más de 30 días tras recrear, rc 6 y se registra", (t) => {
  const s = setup(t);
  writeFileSync(join(s.dbDir, `${DB}-json.log`), `${jl(OLD_ISO)}\n`);
  writeFileSync(join(s.stub, "keep-logs"), "");
  const r = run(s, ["apply"], CONFIRM);
  assert.equal(r.status, 6, r.stdout + r.stderr);
  assert.match(readFileSync(join(s.state, "db-window.tsv"), "utf8"), /\tapply\tpost_check_failed\t/u);
});

test("rollback: vuelve a levantar la BD con la misma configuración del compose y lo registra", (t) => {
  const s = setup(t);
  const r = run(s, ["rollback"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(s.calls(), /compose:up:development-security-database/u);
  assert.doesNotMatch(s.calls(), /--force-recreate/u, "la reversión no recrea ni borra");
});

test("el despliegue no ejecuta la ventana de la BD: solo se lanza a mano desde el coordinador", () => {
  const deploy = readFileSync(join(ROOT, "scripts", "deploy-development-security-analysis.sh"), "utf8");
  assert.doesNotMatch(deploy, /db-window-recreate/u);
  const src = readFileSync(WINDOW, "utf8");
  assert.doesNotMatch(src, /docker (restart|rm|kill)|compose (restart|rm)/u, "nunca restart ni rm de la BD");
});
