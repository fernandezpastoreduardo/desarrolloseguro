// Retención de 30 días de los registros técnicos (dictamen 29; persistent-logs-dump.md §19).
// Solo fixtures en directorios temporales: nunca se ejecuta contra /var/lib/docker ni contra journald de este equipo.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = join(ROOT, "scripts", "log-dump", "check-retention.sh");
const RUN = join(ROOT, "scripts", "log-dump", "run.sh");
const JOURNALD = join(ROOT, "deploy", "journald", "development-security-journald.conf");
const POLICY = join(ROOT, "desarrollo-seguro", "politica-de-privacidad.html");
const NOW = Date.parse("2026-12-24T12:00:00Z") / 1000;
const jl = (time, msg = "x") => JSON.stringify({ log: `${msg}\n`, stream: "stdout", time });

// Texto literal de la fórmula alternativa del dictamen 29 (E.2 no se usa: E.3 no se garantiza).
const ALT_TEXT =
  "Los registros técnicos se conservan durante los plazos definidos en la configuración de cada componente y se revisan para limitar su conservación a lo necesario para la seguridad, la operación y la reproducción de los análisis.";
const E2_30_DAYS = "Estos registros se eliminan, como regla general, a los 30 días";

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "logretention-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const containers = join(root, "containers");
  mkdirSync(join(containers, "aaa"), { recursive: true });
  // Conjunto controlado (E.3, condición 4): docker de mentira que lista "aaa" como contenedor del proyecto.
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "docker"), `#!/usr/bin/env bash\n[ "$1" = ps ] && ls -1 "$DS_STUB_CONTAINERS"\nexit 0\n`, { mode: 0o755 });
  const nginx = join(root, "nginx-error");
  mkdirSync(nginx);
  return {
    containers,
    env: {
      ...process.env, PATH: `${bin}:${process.env.PATH}`, DS_STUB_CONTAINERS: containers, DS_LOG_DUMP_PROJECT: "desarrollo-seguro",
      DS_LOG_NGINX_ERROR_DIR: nginx, DS_LOG_DUMP_DOCKER_LOG_DIR: containers, DS_LOG_DUMP_NOW: String(NOW),
      DS_LOG_JSON_FAIL_BYTES: "52428800",
    },
  };
}
const check = (s, env = s.env) => spawnSync("bash", [CHECK], { env, encoding: "utf8" });

// Dictamen 34 (A2): la fórmula del dictamen 29 ya no vale. La política publica el texto A2 y no la fórmula anterior.
const A2_TEXT =
  "Los registros rotados, los ficheros activos y los registros del sistema se eliminan o anonimizan dentro de los 30 días";
// Dictamen 35, punto 5: el texto con «30 días» no se publica antes de corregir el host (orden: host primero).
test("la política publicada no afirma el plazo de 30 días antes de corregir el host, ni publica la fórmula anterior", () => {
  const html = readFileSync(POLICY, "utf8");
  assert.ok(!html.includes(A2_TEXT), "la política publica «30 días» sin host corregido (dictamen 35, punto 5)");
  assert.ok(!html.includes(ALT_TEXT), "la política aún publica la fórmula del dictamen 29, ya no aprobada");
  assert.ok(!html.includes(E2_30_DAYS), "la política aún afirma que los registros se eliminan a los 30 días");
});

test("la comprobación falla si una línea de un fichero activo supera 30 días", (t) => {
  const s = setup(t);
  writeFileSync(join(s.containers, "aaa", "aaa-json.log"), jl("2026-09-01T10:00:00.000000001Z", "vieja") + "\n" + jl("2026-12-20T10:00:00.000000001Z", "reciente") + "\n");
  const r = check(s);
  assert.notEqual(r.status, 0, `debía fallar; salida: ${r.stdout}`);
  assert.match(r.stdout, /old=1 /u);
});

test("la comprobación falla si una línea rotada no tiene marca temporal reconocible (fail-closed)", (t) => {
  const s = setup(t);
  writeFileSync(join(s.containers, "aaa", "aaa-json.log.1"), jl("2026-12-20T10:00:00.000000001Z") + "\nlinea sin JSON\n");
  const r = check(s);
  assert.notEqual(r.status, 0, `debía fallar; salida: ${r.stdout}`);
  assert.match(r.stdout, /unknown=1 /u);
});

test("la comprobación pasa si todas las líneas tienen menos de 30 días", (t) => {
  const s = setup(t);
  writeFileSync(join(s.containers, "aaa", "aaa-json.log"), jl("2026-12-20T10:00:00.000000001Z") + "\n");
  writeFileSync(join(s.containers, "aaa", "aaa-json.log.1"), jl("2026-12-01T10:00:00.000000001Z") + "\n");
  const r = check(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /old=0 unknown=0 /u);
});

test("la comprobación exige la variable de directorio (sin valores por defecto)", (t) => {
  const s = setup(t);
  const env = { ...s.env };
  delete env.DS_LOG_DUMP_DOCKER_LOG_DIR;
  const r = check(s, env);
  assert.notEqual(r.status, 0);
});

test("run.sh ejecuta la comprobación después de la purga", () => {
  const text = readFileSync(RUN, "utf8");
  const line = text.match(/for stage in ([^;]+);/u);
  assert.ok(line, "falta el bucle de etapas");
  const stages = line[1].trim().split(/\s+/u);
  assert.deepEqual(stages, ["verify", "dump", "rotate", "purge", "check"]);
  assert.ok(text.includes("check) bash \"$HERE/check-retention.sh\""), "falta el despacho de la etapa check");
});

test("plantilla de journald: MaxRetentionSec y MaxFileSec suman como mucho 30 días", () => {
  assert.ok(existsSync(JOURNALD), "falta la plantilla de journald");
  const text = readFileSync(JOURNALD, "utf8");
  const days = (key) => {
    const m = text.match(new RegExp(`^${key}=(\\d+)d$`, "mu"));
    assert.ok(m, `falta ${key} en días`);
    return Number(m[1]);
  };
  const retention = days("MaxRetentionSec");
  const file = days("MaxFileSec");
  assert.ok(retention <= 30, "MaxRetentionSec supera 30 días");
  assert.ok(retention + file <= 30, "edad máxima de una entrada (MaxRetentionSec + MaxFileSec) supera 30 días");
  assert.match(text, /^SystemMaxUse=\d+[MG]$/mu, "falta el límite de tamaño SystemMaxUse");
});
