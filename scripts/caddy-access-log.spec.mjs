// Registro del Caddy del VPS (proxy público, FUERA de este repositorio; dictamen 34, A2/A3). Comprueba la plantilla de
// configuración, la comprobación de SOLO LECTURA (scripts/log-dump/check-caddy-logs.sh) y las instrucciones
// (doc/caddy-access-log.md). Solo fixtures temporales y un docker de mentira en PATH: nunca se toca ningún contenedor.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATE = join(ROOT, "docker", "caddy", "development-security-caddy-logging.caddy");
const CHECK = join(ROOT, "scripts", "log-dump", "check-caddy-logs.sh");
const DOC = join(ROOT, "doc", "caddy-access-log.md");
const IP = "203.0.113.9"; // documentación (TEST-NET-3): nunca debe aparecer en la salida del script
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/u;

function setup(t, { caddyfile, inspect, logs }) {
  const root = mkdtempSync(join(tmpdir(), "e2-caddy-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  require_mkdir(bin);
  const cf = join(root, "Caddyfile");
  writeFileSync(cf, caddyfile);
  writeFileSync(join(root, "inspect.txt"), inspect);
  writeFileSync(join(root, "logs.txt"), logs);
  // docker de mentira: solo inspect (LogConfig) y logs (lectura). Cualquier otra orden falla: el script no debe escribir.
  writeFileSync(
    join(bin, "docker"),
    `#!/usr/bin/env bash
echo "$*" >> "${root}/calls.log"
case "$1" in
  inspect) cat "${root}/inspect.txt" ;;
  logs) cat "${root}/logs.txt" ;;
  *) echo "orden no permitida: $1" >&2; exit 99 ;;
esac
`,
  );
  chmodSync(join(bin, "docker"), 0o755);
  return {
    root,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, DS_CADDY_CONTAINER: "caddy-test", DS_CADDYFILE_PATH: cf, DS_CADDY_LOG_SINCE: "24h" },
    calls: () => (existsSync(join(root, "calls.log")) ? readFileSync(join(root, "calls.log"), "utf8") : ""),
  };
}
function require_mkdir(d) {
  spawnSync("mkdir", ["-p", d]);
}
const run = (env) => spawnSync("bash", [CHECK], { env, encoding: "utf8" });

const CLEAN_CADDYFILE = "{\n\tlog {\n\t\tlevel ERROR\n\t}\n}\n\ndesarrolloseguro.org {\n\treverse_proxy development-security-web:8080\n}\n";
const JSON_ROTATED = "json-file map[max-file:3 max-size:10m]\n";
const CLEAN_LOGS = "2026-12-24T10:00:00Z\tERROR\tdns lookup failed\n";

test("plantilla: un único bloque log, global, solo a nivel ERROR y sin fichero de accesos", () => {
  const src = readFileSync(TEMPLATE, "utf8");
  assert.equal((src.match(/\blog\s*\{/gu) || []).length, 1, "un único bloque log (global)");
  assert.match(src, /^\s*level ERROR\s*$/mu, "solo registro de errores de runtime");
  assert.doesNotMatch(src, /output\s+file/u, "no se escribe fichero de accesos");
  assert.doesNotMatch(src, /roll_keep|ip_mask/u, "sin rotación de accesos ni enmascarado: el acceso queda apagado");
  assert.doesNotMatch(src, /^[^#\n]*reverse_proxy/mu, "la plantilla no define sitios: se añade al Caddyfile del VPS");
});

test("comprobación: Caddyfile sin bloque de accesos, json-file con rotación y logs sin IP → rc 0 y sin IP en la salida", (t) => {
  const s = setup(t, { caddyfile: CLEAN_CADDYFILE, inspect: JSON_ROTATED, logs: CLEAN_LOGS });
  const r = run(s.env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /caddy_logs=ok/u);
  assert.doesNotMatch(r.stdout + r.stderr, IPV4, "no se imprime ninguna IP ni dirección");
});

test("comprobación: un bloque log con fichero de accesos en el Caddyfile → rc 1 (hallazgo), sin imprimir su ruta", (t) => {
  const s = setup(t, {
    caddyfile: "desarrolloseguro.org {\n\tlog {\n\t\toutput file /var/log/caddy/access.log\n\t}\n}\n",
    inspect: JSON_ROTATED,
    logs: CLEAN_LOGS,
  });
  const r = run(s.env);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /finding item=log_directive count=1/u);
  assert.doesNotMatch(r.stdout, /access\.log|\/var\/log/u, "no se imprime la ruta del fichero");
});

test("comprobación: IP en los logs recientes del contenedor → rc 1 y solo el recuento, nunca la IP", (t) => {
  const s = setup(t, { caddyfile: CLEAN_CADDYFILE, inspect: JSON_ROTATED, logs: `2026-12-24T10:00:00Z\tERROR\tclient ${IP} tls handshake\n` });
  const r = run(s.env);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /finding item=ip_in_logs count=1/u);
  assert.doesNotMatch(r.stdout + r.stderr, new RegExp(IP.replaceAll(".", "\\."), "u"), "la IP no aparece en la salida");
});

test("comprobación: json-file sin max-size/max-file (sin rotación) → rc 1", (t) => {
  const s = setup(t, { caddyfile: CLEAN_CADDYFILE, inspect: "json-file map[]\n", logs: CLEAN_LOGS });
  const r = run(s.env);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /finding item=json_no_rotation/u);
});

test("comprobación: sin variables obligatorias → rc 2 y ninguna orden de docker", (t) => {
  const s = setup(t, { caddyfile: CLEAN_CADDYFILE, inspect: JSON_ROTATED, logs: CLEAN_LOGS });
  const r = run({ ...s.env, DS_CADDY_CONTAINER: "" });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.equal(s.calls(), "", "no se llama a docker sin configuración");
});

test("comprobación: solo lectura (ninguna orden de docker que escriba, reinicie o recargue)", (t) => {
  const s = setup(t, { caddyfile: CLEAN_CADDYFILE, inspect: JSON_ROTATED, logs: CLEAN_LOGS });
  run(s.env);
  assert.doesNotMatch(s.calls(), /\b(restart|rm|kill|stop|exec|cp|update|start|reload)\b/u);
});

test("instrucciones: incluyen comprobación previa, validación, recarga, verificación y rollback, sin IP reales", () => {
  const doc = readFileSync(DOC, "utf8");
  for (const section of ["Comprobación previa", "caddy validate", "caddy reload", "Verificación", "Rollback"]) {
    assert.ok(doc.includes(section), `falta la sección o comando: ${section}`);
  }
  assert.match(doc, /scripts\/log-dump\/check-caddy-logs\.sh/u);
  assert.doesNotMatch(doc, IPV4, "la documentación no incluye direcciones IP");
});
