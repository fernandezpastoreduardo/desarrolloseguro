// Pruebas de la purga por antigüedad de logs json-file (purge-json-logs.sh). Solo fixtures en directorio temporal:
// nunca se ejecuta contra /var/lib/docker de este equipo. Ver persistent-logs-dump.md §18.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const PURGE = join(dirname(fileURLToPath(import.meta.url)), "log-dump", "purge-json-logs.sh");
const NOW = Date.parse("2026-12-24T12:00:00Z") / 1000;
const jl = (time, msg = "x") => JSON.stringify({ log: `${msg}\n`, stream: "stdout", time });

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "logpurge-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const containers = join(root, "containers");
  const state = join(root, "state");
  mkdirSync(join(containers, "aaa"), { recursive: true });
  mkdirSync(state, { recursive: true, mode: 0o700 });
  chmodSync(state, 0o700);
  // Conjunto controlado (E.3, condición 4): docker de mentira que lista las carpetas de la prueba como contenedores del proyecto.
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "docker"), `#!/usr/bin/env bash\n[ "$1" = ps ] && ls -1 "$DS_STUB_CONTAINERS"\nexit 0\n`, { mode: 0o755 });
  return {
    containers, state, bin,
    env: {
      ...process.env, PATH: `${bin}:${process.env.PATH}`, DS_STUB_CONTAINERS: containers, DS_LOG_DUMP_PROJECT: "desarrollo-seguro",
      DS_LOG_DUMP_DOCKER_LOG_DIR: containers, DS_LOG_DUMP_STATE_DIR: state, DS_LOG_DUMP_NOW: String(NOW),
    },
  };
}
const run = (s, extra = {}) => spawnSync("bash", [PURGE], { env: { ...s.env, ...extra }, encoding: "utf8" });
const writeWm = (s, ts) => writeFileSync(join(s.state, "watermark"), `${ts}\n`);

test("purga por antigüedad: solo entradas anteriores al corte en ficheros rotados", (t) => {
  const s = setup(t);
  writeWm(s, "2026-12-24T11:59:59.000000000Z");
  const rotated = join(s.containers, "aaa", "aaa-json.log.1");
  writeFileSync(rotated, [
    jl("2026-11-01T10:00:00.000000001Z", "vieja"),
    jl("2026-12-01T10:00:00.000000001Z", "reciente"),
    "línea sin JSON reconocible",
    JSON.stringify({ log: "sin marca\n", stream: "stdout" }),
  ].join("\n") + "\n");
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /purgedLines=1 /u);
  const left = readFileSync(rotated, "utf8");
  assert.ok(!left.includes("vieja") && left.includes("reciente") && left.includes("sin JSON") && left.includes("sin marca"));
});

test("el fichero actual (-json.log) no se toca aunque tenga entradas antiguas", (t) => {
  const s = setup(t);
  writeWm(s, "2026-12-24T11:59:59.000000000Z");
  const current = join(s.containers, "aaa", "aaa-json.log");
  const content = jl("2026-10-01T00:00:00.000000001Z", "muy vieja") + "\n";
  writeFileSync(current, content);
  assert.equal(run(s).status, 0);
  assert.equal(readFileSync(current, "utf8"), content);
});

test("sin watermark no se purga nada (fail-closed)", (t) => {
  const s = setup(t);
  const rotated = join(s.containers, "aaa", "aaa-json.log.1");
  const content = jl("2026-10-01T00:00:00.000000001Z") + "\n";
  writeFileSync(rotated, content);
  const r = run(s);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /reason=no_watermark/u);
  assert.equal(readFileSync(rotated, "utf8"), content);
});

test("el corte nunca supera el watermark: lo no volcado no se purga", (t) => {
  const s = setup(t);
  writeWm(s, "2026-11-15T00:00:00.000000000Z");
  const rotated = join(s.containers, "aaa", "aaa-json.log.1");
  writeFileSync(rotated, [jl("2026-11-10T00:00:00.000000001Z", "A-dumped"), jl("2026-11-20T00:00:00.000000001Z", "B-kept")].join("\n") + "\n");
  assert.equal(run(s).status, 0);
  const left = readFileSync(rotated, "utf8");
  assert.ok(!left.includes("A-dumped") && left.includes("B-kept"));
});

test("legal hold activo suspende la purga; un hold levantado no", (t) => {
  const s = setup(t);
  writeWm(s, "2026-12-24T11:59:59.000000000Z");
  const rotated = join(s.containers, "aaa", "aaa-json.log.1");
  const content = jl("2026-10-01T00:00:00.000000001Z") + "\n";
  writeFileSync(rotated, content);
  writeFileSync(join(s.state, "holds.tsv"), "H-1\tCASO-1\tdevelopment-security-api\t2026-10-01\t2026-10-31\treclamacion\t2026-12-24T00:00:00Z\tdesarrollador\t2027-03-24\t-\t-\n");
  const held = run(s);
  assert.match(held.stdout, /reason=legal_hold/u);
  assert.equal(readFileSync(rotated, "utf8"), content);
  writeFileSync(join(s.state, "holds.tsv"), "H-1\tCASO-1\tdevelopment-security-api\t2026-10-01\t2026-10-31\treclamacion\t2026-12-24T00:00:00Z\tdesarrollador\t2027-03-24\t2026-12-24T12:00:00Z\tdesarrollador\n");
  assert.equal(run(s).status, 0);
  assert.ok(!readFileSync(rotated, "utf8").includes("2026-10-01"));
});

test("la reescritura conserva el modo del fichero", (t) => {
  const s = setup(t);
  writeWm(s, "2026-12-24T11:59:59.000000000Z");
  const rotated = join(s.containers, "aaa", "aaa-json.log.2");
  writeFileSync(rotated, jl("2026-10-01T00:00:00.000000001Z") + "\n" + jl("2026-12-20T00:00:00.000000001Z") + "\n");
  chmodSync(rotated, 0o640);
  assert.equal(run(s).status, 0);
  assert.equal(statSync(rotated).mode & 0o777, 0o640);
  assert.ok(!existsSync(rotated + ".purge-tmp"), "sin temporales");
});

// P4. Defecto demostrado con contenedores reales (informes/P4.md, E2): si dockerd rota mientras la purga
// trabaja, reescribir por nombre sobrescribe el fichero que ahora tiene ese nombre (otro inodo). Un doble de
// `awk` ejecuta la rotación de dockerd (.2→.3, .1→.2, actual→.1, actual nuevo vacío) justo después de leer
// el primer fichero rotado y antes de la reescritura.
const ROTATE_AWK = `#!/usr/bin/env bash
real=$(PATH="$P4_REAL_PATH" command -v awk)
"$real" "$@"
rc=$?
if [ -f "$P4_ARMED" ]; then
  rm -f "$P4_ARMED"
  d="$P4_ROT_DIR"
  mv "$d/aaa-json.log.2" "$d/aaa-json.log.3"
  mv "$d/aaa-json.log.1" "$d/aaa-json.log.2"
  mv "$d/aaa-json.log" "$d/aaa-json.log.1"
  : > "$d/aaa-json.log"
fi
exit $rc
`;

test("rotación de dockerd durante la purga: no se pierde ni se sobrescribe otro fichero", (t) => {
  const s = setup(t);
  writeWm(s, "2026-12-24T11:59:59.000000000Z");
  const dir = join(s.containers, "aaa");
  const f = (suffix) => join(dir, `aaa-json.log${suffix}`);
  writeFileSync(f(".1"), jl("2026-11-01T10:00:00.000000001Z", "vieja-1") + "\n" + jl("2026-12-01T10:00:00.000000001Z", "rec-1") + "\n");
  writeFileSync(f(".2"), jl("2026-12-02T10:00:00.000000001Z", "rec-2") + "\n");
  writeFileSync(f(""), jl("2026-12-03T10:00:00.000000001Z", "actual") + "\n");
  const bin = mkdtempSync(join(tmpdir(), "logpurge-awk-"));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  writeFileSync(join(bin, "awk"), ROTATE_AWK, { mode: 0o755 });
  const armed = join(bin, "armed");
  writeFileSync(armed, "");
  const r = run(s, { PATH: `${bin}:${s.bin}:${process.env.PATH}`, P4_REAL_PATH: process.env.PATH, P4_ARMED: armed, P4_ROT_DIR: dir });
  assert.equal(r.status, 0, r.stderr);
  const all = ["aaa-json.log", "aaa-json.log.1", "aaa-json.log.2", "aaa-json.log.3"]
    .filter((n) => existsSync(join(dir, n)))
    .map((n) => readFileSync(join(dir, n), "utf8"))
    .join("");
  for (const keep of ["rec-1", "rec-2", "actual"]) assert.ok(all.includes(keep), `se perdió ${keep}`);
  assert.ok(!all.includes("vieja-1"), "la entrada antigua debía purgarse");
});

// P4-3b. Un temporal huérfano de una purga interrumpida (<id>-json.log.1.purge-tmp) coincide con el glob
// *-json.log.[0-9]* y se trataba como rotado. Solo cuenta el sufijo exactamente numérico.
test("un temporal huérfano *.purge-tmp no se trata como fichero rotado", (t) => {
  const s = setup(t);
  writeWm(s, "2026-12-24T11:59:59.000000000Z");
  const dir = join(s.containers, "aaa");
  const orphan = join(dir, "aaa-json.log.1.purge-tmp");
  const orphanContent = jl("2026-10-01T00:00:00.000000001Z", "huerfano-viejo") + "\n";
  writeFileSync(orphan, orphanContent);
  writeFileSync(join(dir, "aaa-json.log.1"), jl("2026-12-01T10:00:00.000000001Z", "rotado-reciente") + "\n");
  assert.equal(run(s).status, 0);
  assert.equal(readFileSync(orphan, "utf8"), orphanContent, "el huérfano no debe reescribirse ni purgarse");
});

// P4-2. La purga no se limita a los servicios de la allowlist: alcanza el error_log de nginx, que va a stderr
// y por tanto a su json-file (persistent-logs-dump.md §18, «Qué no cubre»). Solo ficheros rotados.
test("la purga alcanza los ficheros rotados de cualquier contenedor, incluido nginx (error_log en stderr)", (t) => {
  const s = setup(t);
  writeWm(s, "2026-12-24T11:59:59.000000000Z");
  mkdirSync(join(s.containers, "nginx-web"), { recursive: true });
  const nginxRotated = join(s.containers, "nginx-web", "nginx-web-json.log.1");
  writeFileSync(nginxRotated, jl("2026-10-01T00:00:00.000000001Z", "error viejo cliente 203.0.113.7") + "\n" + jl("2026-12-20T00:00:00.000000001Z", "error reciente") + "\n");
  assert.equal(run(s).status, 0);
  const left = readFileSync(nginxRotated, "utf8");
  assert.ok(!left.includes("error viejo") && left.includes("error reciente"));
});
