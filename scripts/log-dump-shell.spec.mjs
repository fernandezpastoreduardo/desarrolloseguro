// Pruebas de contrato de shell del volcado (M5 dump, M6 verify, M7 rotate, hold, run).
// Usan directorios temporales, un `docker` simulado en el PATH y openssl real.
// Las claves se generan en cada prueba; los datos son sintéticos. Ver persistent-logs-dump.md §12.1.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { ALLOWED_SERVICES, SCAN_JOB_ERROR_CODES, SCAN_JOB_PROCESSING_STAGES } from "./log-dump/allowlist.mjs";

const HERE = join(dirname(fileURLToPath(import.meta.url)), "log-dump");
const DUMP = join(HERE, "dump.sh");
const VERIFY = join(HERE, "verify.sh");
const ROTATE = join(HERE, "rotate.sh");
const HOLD = join(HERE, "hold.sh");
const RUN = join(HERE, "run.sh");
const ENTRY = join(HERE, "redact-cli.mjs");
const WORKER = "development-security-worker";
const API = "development-security-api";
const WEB = "development-security-web";
const DAY = "2026-12-24";
const NOW = Date.parse("2026-12-24T12:00:00Z") / 1000;
const DAY_S = 86400;
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

const FAKE_DOCKER = `#!/usr/bin/env node
import { appendFileSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const args = process.argv.slice(2);
appendFileSync(process.env.DS_FAKE_DOCKER_LOG, JSON.stringify(args) + "\\n");
if (args[0] === "ps") process.exit(0); // conjunto controlado vacío: ningún contenedor del proyecto en esta prueba
if (args[0] === "compose") {
  if (process.env.DS_FAKE_COMPOSE_RC) process.exit(Number(process.env.DS_FAKE_COMPOSE_RC));
  process.stdout.write(readFileSync(process.env.DS_FAKE_COMPOSE_OUT));
  process.exit(0);
}
if (args[0] === "run") {
  if (process.env.DS_FAKE_RUN_RC) { process.stdin.resume(); process.stdin.on("end", () => process.exit(Number(process.env.DS_FAKE_RUN_RC))); }
  else {
    const i = args.indexOf(process.env.DS_LOG_DUMP_API_IMAGE);
    const mount = args.find((a) => a.startsWith("type=bind"));
    const src = /src=([^,]+)/u.exec(mount)[1];
    const cmd = args.slice(i + 1).map((a) => (a === "/spool" ? src : a));
    const r = spawnSync(cmd[0], cmd.slice(1), { stdio: ["inherit", "inherit", "inherit"] });
    process.exit(r.status ?? 1);
  }
}
process.exit(2);
`;

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "logdump-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "dump");
  const state = join(root, "state");
  const spool = join(root, "spool");
  const bin = join(root, "bin");
  mkdirSync(join(root, "containers"), { mode: 0o700 });
  for (const d of [dir, state, spool, bin]) mkdirSync(d, { recursive: true, mode: 0o700 });
  for (const d of [dir, state, spool]) chmodSync(d, 0o700);
  const key = join(root, "key.pem");
  const cert = join(root, "cert.pem");
  const k = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "2", "-subj", "/CN=log-dump-test"], { encoding: "utf8" });
  assert.equal(k.status, 0, k.stderr);
  writeFileSync(join(bin, "docker"), FAKE_DOCKER, { mode: 0o755 });
  // El spool debe estar en tmpfs: en la prueba, `stat -f` finge tmpfs (no se puede montar tmpfs sin root).
  writeFileSync(join(bin, "stat"), '#!/usr/bin/env bash\nif [ "$1" = "-f" ]; then echo tmpfs; else exec /usr/bin/stat "$@"; fi\n', { mode: 0o755 });
  const compose = join(root, "compose.txt");
  writeFileSync(compose, "");
  return {
    root, dir, state, spool, bin, key, cert, compose,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      DS_LOG_DUMP_DIR: dir,
      DS_LOG_DUMP_STATE_DIR: state,
      DS_LOG_DUMP_SPOOL_DIR: spool,
      DS_LOG_DUMP_DOCKER_LOG_DIR: join(root, "containers"),
      DS_LOG_DUMP_PROJECT: "desarrollo-seguro",
      DS_LOG_NGINX_ERROR_DIR: join(root, "nginx-error"),
      DS_LOG_JSON_FAIL_BYTES: "52428800",
      DS_LOG_DUMP_CERT_FILE: cert,
      DS_LOG_DUMP_COMPOSE_FILE: "compose.production.yaml",
      DS_LOG_DUMP_API_IMAGE: "desarrolloseguro-api:test",
      DS_LOG_DUMP_ENTRY: ENTRY,
      DS_LOG_DUMP_NOW: String(NOW),
      DS_LOG_DUMP_SPOOL_UID: String(process.getuid()),
      DS_FAKE_COMPOSE_OUT: compose,
      DS_FAKE_DOCKER_LOG: join(root, "docker.log"),
    },
  };
}

const line = (service, ts, payload) => `${service}  | ${ts} ${payload}`;
const OUTCOME = JSON.stringify({ type: "scan_job_outcome", outcome: "completed", durationMs: 12 });
const ERROR = JSON.stringify({ type: "scan_job_error", code: SCAN_JOB_ERROR_CODES[0], stage: SCAN_JOB_PROCESSING_STAGES[0], hostname: "ejemplo.org", profileVersion: "v1", jobId: "0123abcd-ef01-2345-6789-abcdef012345", durationMs: 7 });
const fixtureA = () => [
  line(WORKER, `${DAY}T10:00:00.000000001Z`, OUTCOME),
  line(WORKER, `${DAY}T10:00:01.000000002Z`, ERROR),
  line(WORKER, `${DAY}T10:00:02.000000003Z`, JSON.stringify({ type: "scan_job_debug", durationMs: 1 })),
  line(WEB, `${DAY}T10:00:03.000000004Z`, '203.0.113.7 - - "GET /?token=abc HTTP/1.1" 200'),
  line(API, `${DAY}T23:59:59.999999999Z`, "development_security_api_startup_failed category=database_url_missing"),
].join("\n") + "\n";
// Entrada posterior a la de fixtureA (los logs llegan en orden): una línea en el mismo nanosegundo final y otra al día siguiente.
const fixtureB = () => [
  line(WORKER, `${DAY}T23:59:59.999999999Z`, OUTCOME),
  line(WORKER, "2026-12-25T00:00:01Z", OUTCOME),
].join("\n") + "\n";

const dumpRun = (s, extra = {}) => spawnSync("bash", [DUMP], { env: { ...s.env, ...extra }, encoding: "utf8" });
const manifestLines = (s) => existsSync(join(s.state, "manifest.tsv")) ? readFileSync(join(s.state, "manifest.tsv"), "utf8").split("\n").filter(Boolean) : [];
const cmsFiles = (s) => readdirSync(s.dir).filter((f) => f.endsWith(".cms"));
const watermark = (s) => existsSync(join(s.state, "watermark")) ? readFileSync(join(s.state, "watermark"), "utf8") : null;
const verify = (s, extra = {}) => spawnSync("bash", [VERIFY], { env: { ...s.env, ...extra }, encoding: "utf8" });
const rotate = (s, epoch) => spawnSync("bash", [ROTATE], { env: { ...s.env, DS_LOG_DUMP_NOW: String(epoch) }, encoding: "utf8" });
const decryptAll = (s) => cmsFiles(s).sort().map((f) => {
  const out = spawnSync("openssl", ["cms", "-decrypt", "-binary", "-inform", "DER", "-in", join(s.dir, f), "-recip", s.cert, "-inkey", s.key], { encoding: "utf8" });
  assert.equal(out.status, 0, `descifrado de ${f}: ${out.stderr}`);
  return out.stdout;
});

test("M5 primera ejecución: cifra, escribe manifiesto y no deja texto en claro", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  const r = dumpRun(s);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /dumped=3 droppedUnknownType=1 droppedInvalid=0 droppedForbidden=1 files=1/u);
  assert.equal(cmsFiles(s).length, 1);
  assert.equal(manifestLines(s).length, 1);
  assert.ok(watermark(s)?.startsWith(`${DAY}T23:59:59.999999999Z`), "watermark = última marca");
  assert.deepEqual(readdirSync(s.dir).filter((f) => f.endsWith(".jsonl")), [], "sin texto en claro en el volcado");
  assert.deepEqual(readdirSync(s.state).filter((f) => f.endsWith(".jsonl")), []);
  assert.deepEqual(readdirSync(s.spool), [], "el spool queda vacío");
  assert.ok(!r.stdout.includes("ejemplo.org") && !r.stdout.includes("scan_job"), "la salida no contiene líneas ni hostnames");
});

test("M5 descifrado con openssl: contenido correcto y SHA-256 igual al manifiesto", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  assert.equal(dumpRun(s).status, 0);
  const cols = manifestLines(s)[0].split("\t");
  assert.equal(sha(readFileSync(join(s.dir, cols[2]))), cols[3], "sha256 del cifrado");
  const plain = decryptAll(s)[0];
  assert.equal(plain.split("\n").filter(Boolean).length, 3);
  assert.ok(plain.includes('"service":"development-security-worker"'));
  assert.ok(!plain.includes(WEB) && !plain.includes("203.0.113.7"), "nginx y la IP no entran");
  assert.ok(!plain.includes("/?token"), "sin query string");
});

test("M5 segunda ejecución con la misma entrada no duplica ni cambia el watermark", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  assert.equal(dumpRun(s).status, 0);
  const wm = watermark(s);
  const r2 = dumpRun(s, { DS_LOG_DUMP_RUN_ID: "second" });
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /dumped=0 /u);
  assert.equal(watermark(s), wm);
  assert.equal(cmsFiles(s).length, 1, "no se crean ficheros vacíos");
});

test("M5 entrada nueva: añade solo lo nuevo y encadena el manifiesto", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  assert.equal(dumpRun(s).status, 0);
  writeFileSync(s.compose, fixtureA() + fixtureB());
  const r2 = dumpRun(s, { DS_LOG_DUMP_RUN_ID: "second" });
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /dumped=2 /u);
  // Dos días distintos (24 y 25 de diciembre): una entrada de manifiesto por día.
  assert.equal(manifestLines(s).length, 3);
  assert.equal(decryptAll(s).join("").split("\n").filter(Boolean).length, 5);
  assert.equal(verify(s).status, 0);
});

test("M5 fallo de compose: rc distinto de cero, sin watermark nuevo, sin borrar nada", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  assert.equal(dumpRun(s).status, 0);
  const before = { wm: watermark(s), files: cmsFiles(s), man: manifestLines(s) };
  const r = dumpRun(s, { DS_FAKE_COMPOSE_RC: "3", DS_LOG_DUMP_RUN_ID: "fail1" });
  assert.notEqual(r.status, 0);
  assert.equal(watermark(s), before.wm);
  assert.deepEqual(cmsFiles(s), before.files);
  assert.deepEqual(manifestLines(s), before.man);
});

test("M5 fallo del contenedor one-shot: rc distinto de cero, sin estado nuevo", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  const r = dumpRun(s, { DS_FAKE_RUN_RC: "5" });
  assert.notEqual(r.status, 0);
  assert.equal(watermark(s), null);
  assert.deepEqual(cmsFiles(s), []);
  assert.deepEqual(readdirSync(s.spool), []);
});

test("M5 certificado inexistente: falla antes de tocar el estado", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  const r = dumpRun(s, { DS_LOG_DUMP_CERT_FILE: join(s.root, "no-existe.pem") });
  assert.notEqual(r.status, 0);
  assert.equal(watermark(s), null);
  assert.deepEqual(cmsFiles(s), []);
});

test("M5 variable obligatoria ausente: falla sin valor por defecto", (t) => {
  const s = setup(t);
  const env = { ...s.env };
  delete env.DS_LOG_DUMP_ENTRY;
  const r = spawnSync("bash", [DUMP], { env, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /DS_LOG_DUMP_ENTRY/u);
});

test("permisos: directorio de volcado con modo 755 se rechaza; ficheros nuevos 0600", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  chmodSync(s.dir, 0o755);
  assert.notEqual(dumpRun(s).status, 0, "modo abierto rechazado");
  chmodSync(s.dir, 0o700);
  assert.equal(dumpRun(s).status, 0);
  assert.equal(statSync(join(s.dir, cmsFiles(s)[0])).mode & 0o777, 0o600);
});

test("M6 detecta un byte alterado, una línea borrada y una línea reordenada", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  assert.equal(dumpRun(s).status, 0);
  writeFileSync(s.compose, fixtureA() + fixtureB());
  assert.equal(dumpRun(s, { DS_LOG_DUMP_RUN_ID: "second" }).status, 0);
  assert.equal(verify(s).status, 0, "íntegro");

  const file = join(s.dir, cmsFiles(s).sort()[0]);
  const orig = readFileSync(file);
  const flipped = Buffer.from(orig);
  flipped[flipped.length - 20] ^= 0x01;
  writeFileSync(file, flipped);
  assert.notEqual(verify(s).status, 0, "byte alterado");
  writeFileSync(file, orig);

  const man = join(s.state, "manifest.tsv");
  const m = readFileSync(man, "utf8");
  writeFileSync(man, m.split("\n").slice(1).join("\n"));
  assert.notEqual(verify(s).status, 0, "línea borrada");
  writeFileSync(man, m.split("\n").reverse().join("\n"));
  assert.notEqual(verify(s).status, 0, "líneas reordenadas");
  writeFileSync(man, m);
  assert.equal(verify(s).status, 0);
});

test("M6 se ejecuta antes de dump: un manifiesto alterado detiene el volcado", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  assert.equal(dumpRun(s).status, 0);
  const man = join(s.state, "manifest.tsv");
  writeFileSync(man, readFileSync(man, "utf8").replace(/\t[0-9a-f]{64}\t/u, "\t" + "0".repeat(64) + "\t"));
  writeFileSync(s.compose, fixtureA() + fixtureB());
  const before = watermark(s);
  const r = dumpRun(s, { DS_LOG_DUMP_RUN_ID: "second" });
  assert.notEqual(r.status, 0);
  assert.equal(watermark(s), before);
  assert.equal(cmsFiles(s).length, 1, "no se escribe nada nuevo");
});

test("M7 con reloj fijado: sobrevive en D+30d-1s y se borra en D+30d, con línea deleted", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  assert.equal(dumpRun(s).status, 0);
  const d = Date.parse(`${DAY}T00:00:00Z`) / 1000;
  assert.equal(rotate(s, d + 30 * DAY_S - 1).status, 0);
  assert.equal(cmsFiles(s).length, 1, "a D+30d-1s sigue");
  const r = rotate(s, d + 30 * DAY_S);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(cmsFiles(s).length, 0, "borrado a D+30d");
  const last = manifestLines(s).at(-1).split("\t");
  assert.equal(last[8], "deleted");
  assert.equal(last[9], "retention_30d");
  assert.equal(verify(s).status, 0, "la cadena sigue íntegra tras el borrado");
});

test("M7 hold activo protege el día; hold levantado no", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  assert.equal(dumpRun(s).status, 0);
  const d = Date.parse(`${DAY}T00:00:00Z`) / 1000;
  const h = spawnSync("bash", [HOLD, "place", "H-001", "CASO-1", ALLOWED_SERVICES.join(","), DAY, DAY, "reclamacion", "desarrollador", "2027-03-24", "json,error_nginx"], { env: s.env, encoding: "utf8" });
  assert.equal(h.status, 0, h.stderr);
  assert.equal(rotate(s, d + 40 * DAY_S).status, 0);
  assert.equal(cmsFiles(s).length, 1, "hold activo: no se borra");
  const holdDir = join(s.root, "hold-protegido");
  mkdirSync(holdDir, { mode: 0o700 });
  chmodSync(holdDir, 0o700);
  const lift = spawnSync("bash", [HOLD, "lift", "H-001", "desarrollador"], { env: { ...s.env, DS_LOG_HOLD_DIR: holdDir }, encoding: "utf8" });
  assert.equal(lift.status, 0, lift.stderr);
  assert.equal(rotate(s, d + 40 * DAY_S).status, 0);
  assert.equal(cmsFiles(s).length, 0, "hold levantado: se borra");
});

test("hold: sin reviewDate, con motivo fuera de la lista o con holdId reutilizado se rechaza", (t) => {
  const s = setup(t);
  const place = (args) => spawnSync("bash", [HOLD, "place", ...args], { env: s.env, encoding: "utf8" });
  assert.notEqual(place(["H-2", "CASO-2", WORKER, DAY, DAY, "reclamacion", "desarrollador", "", "json"]).status, 0, "sin reviewDate");
  assert.notEqual(place(["H-3", "CASO-3", WORKER, DAY, DAY, "capricho", "desarrollador", "2027-03-24", "json"]).status, 0, "motivo cerrado");
  assert.equal(place(["H-4", "CASO-4", WORKER, DAY, DAY, "reclamacion", "desarrollador", "2027-03-24", "json"]).status, 0);
  assert.notEqual(place(["H-4", "CASO-5", WORKER, DAY, DAY, "reclamacion", "desarrollador", "2027-03-24", "json"]).status, 0, "holdId reutilizado");
});

test("recorrido: run.sh verifica, vuelca y rota en orden; salida sin contenido de evidencias", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  const r = spawnSync("bash", [RUN], { env: s.env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const stages = [...r.stdout.matchAll(/stage=(\w+) rc=(\d+)/gu)].map((m) => m[1]);
  assert.deepEqual(stages, ["verify", "dump", "rotate", "purge", "check"]);
  assert.equal(decryptAll(s).join("").split("\n").filter(Boolean).length, 3);
  assert.ok(!r.stdout.includes("ejemplo.org") && !r.stdout.includes("scan_job_outcome"));
});

test("recorrido: si el volcado falla, run.sh no rota", (t) => {
  const s = setup(t);
  writeFileSync(s.compose, fixtureA());
  const r = spawnSync("bash", [RUN], { env: { ...s.env, DS_FAKE_COMPOSE_RC: "4" }, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.ok(!r.stdout.includes("stage=rotate"), "no rota si falla el volcado");
});

test("el volcado solo recoge los servicios de la allowlist de §2.1", () => {
  // Los nombres de servicio viven en common.sh (SERVICES), que dump.sh carga.
  const dumpSrc = readFileSync(DUMP, "utf8") + readFileSync(join(HERE, "common.sh"), "utf8");
  assert.match(readFileSync(DUMP, "utf8"), /common\.sh/u);
  for (const svc of ALLOWED_SERVICES) assert.ok(dumpSrc.includes(svc), `falta ${svc} en dump.sh`);
  assert.ok(!dumpSrc.includes(WEB), "nginx no se vuelca");
  const allowBlock = /(?:^|\n)SERVICES=\(([\s\S]*?)\)/u.exec(readFileSync(join(HERE, "common.sh"), "utf8"));
  assert.ok(allowBlock, "bloque SERVICES en common.sh");
  assert.ok(!allowBlock[1].includes("development-security-database"), "PostgreSQL no se vuelca");
});

test("unidades systemd en el repositorio: service y timer horario, sin instalar", () => {
  const dir = join(HERE, "..", "..", "deploy", "systemd");
  const svc = readFileSync(join(dir, "development-security-log-dump.service"), "utf8");
  const timer = readFileSync(join(dir, "development-security-log-dump.timer"), "utf8");
  assert.match(svc, /ExecStart=.*log-dump\/run\.sh/u);
  assert.match(svc, /Type=oneshot/u);
  // Volcado cada hora (E-5): el json-file de 50 MB no debe rotar entre dos volcados (persistent-logs-dump.md §20.6).
  assert.match(timer, /^OnCalendar=\*-\*-\* \*:\d{2}:00 UTC$/mu);
  assert.match(timer, /Persistent=true/u);
  assert.match(timer, /WantedBy=timers\.target/u);
});
