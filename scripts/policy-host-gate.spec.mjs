// Puerta de publicación (dictamen 35, punto 5: orden host primero). scripts/log-dump/policy-host-gate.sh solo permite
// publicar el texto con «30 días» si el host está corregido. Todo en directorios temporales; docker de mentira.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATE_JOURNALD = join(ROOT, "deploy", "journald", "development-security-journald.conf");
const PUBLISHED_30 = "Los registros rotados, los ficheros activos y los registros del sistema se eliminan o anonimizan dentro de los 30 días";
const IP = "203.0.113.9";
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/u;
const NOW = Math.floor(Date.parse("2026-12-24T12:00:00Z") / 1000);

function setup(t, { policy, caddyfile = "{\n\tlog {\n\t\tlevel ERROR\n\t}\n}\n", inspect = "json-file map[max-file:3 max-size:10m]\n", logs = "2026-12-24T10:00:00Z\tERROR\tdns failed\n", journald = "copy" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "e2-gate-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dirs = ["scripts/log-dump", "deploy/journald", "bin", "containers", "nginx", "state", "desarrollo-seguro"];
  for (const d of dirs) mkdirSync(join(root, d), { recursive: true });
  for (const f of ["policy-host-gate.sh", "check-caddy-logs.sh", "check-retention.sh", "common.sh"]) {
    copyFileSync(join(ROOT, "scripts", "log-dump", f), join(root, "scripts", "log-dump", f));
    chmodSync(join(root, "scripts", "log-dump", f), 0o755);
  }
  copyFileSync(TEMPLATE_JOURNALD, join(root, "deploy", "journald", "development-security-journald.conf"));
  const pol = join(root, "desarrollo-seguro", "politica-de-privacidad.html");
  writeFileSync(pol, policy);
  const cf = join(root, "Caddyfile");
  writeFileSync(cf, caddyfile);
  writeFileSync(join(root, "inspect.txt"), inspect);
  writeFileSync(join(root, "logs.txt"), logs);
  const hostConf = join(root, "host-journald.conf");
  if (journald === "copy") copyFileSync(TEMPLATE_JOURNALD, hostConf);
  if (journald === "different") writeFileSync(hostConf, "[Journal]\nMaxRetentionSec=1year\n");
  // docker de mentira: solo lectura (ps, inspect, logs). Cualquier otra orden se registra y falla.
  writeFileSync(
    join(root, "bin", "docker"),
    `#!/usr/bin/env bash
echo "$*" >> "${root}/calls.log"
case "$1" in
  ps) exit 0 ;;
  inspect) cat "${root}/inspect.txt" ;;
  logs) cat "${root}/logs.txt" ;;
  *) echo "orden no permitida" >&2; exit 99 ;;
esac
`,
  );
  chmodSync(join(root, "bin", "docker"), 0o755);
  const env = {
    ...process.env,
    PATH: `${join(root, "bin")}:${process.env.PATH}`,
    DS_CADDY_CONTAINER: "caddy-test",
    DS_CADDYFILE_PATH: cf,
    DS_CADDY_LOG_SINCE: "24h",
    DS_JOURNALD_HOST_CONF: hostConf,
    DS_LOG_DUMP_DOCKER_LOG_DIR: join(root, "containers"),
    DS_LOG_NGINX_ERROR_DIR: join(root, "nginx"),
    DS_LOG_DUMP_NOW: String(NOW),
    DS_LOG_DUMP_PROJECT: "desarrollo-seguro",
    DS_LOG_JSON_FAIL_BYTES: "52428800",
    DS_LOG_DUMP_STATE_DIR: join(root, "state"),
  };
  return {
    pol,
    env,
    root,
    calls: () => (existsSync(join(root, "calls.log")) ? readFileSync(join(root, "calls.log"), "utf8") : ""),
  };
}
const gate = (s, env = s.env) => spawnSync("bash", [join(s.root, "scripts", "log-dump", "policy-host-gate.sh"), s.pol], { env, encoding: "utf8" });

test("sin el texto de 30 días la puerta no aplica (rc 0, no_aplica) y no toca nada", (t) => {
  const s = setup(t, { policy: "<p>Otros componentes técnicos pueden conservar datos de conexión.</p>" });
  const r = gate(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /policy_host_gate=not_applicable/u);
  assert.equal(s.calls(), "", "no se llama a docker si la política no afirma 30 días");
});

test("con 30 días y el host corregido (Caddy sin acceso, json rotado, journald igual a la plantilla, retención sin hallazgos) → rc 0", (t) => {
  const s = setup(t, { policy: `<p>${PUBLISHED_30}.</p>` });
  const r = gate(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /policy_host_gate=ok/u);
});

test("con 30 días y un bloque de accesos de Caddy → rc 4 (bloqueada), sin imprimir la ruta", (t) => {
  const s = setup(t, {
    policy: `<p>${PUBLISHED_30}.</p>`,
    caddyfile: "desarrolloseguro.org {\n\tlog {\n\t\toutput file /var/log/caddy/access.log\n\t}\n}\n",
  });
  const r = gate(s);
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.match(r.stdout, /policy_host_gate=blocked item=log_directive/u);
  assert.doesNotMatch(r.stdout, /access\.log|\/var\/log/u);
});

test("con 30 días y journald del host distinto de la plantilla → rc 4 (journald_not_applied)", (t) => {
  const s = setup(t, { policy: `<p>${PUBLISHED_30}.</p>`, journald: "different" });
  const r = gate(s);
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.match(r.stdout, /policy_host_gate=blocked item=journald_not_applied/u);
});

test("con 30 días y json-file de Caddy sin rotación → rc 4 (json_no_rotation)", (t) => {
  const s = setup(t, { policy: `<p>${PUBLISHED_30}.</p>`, inspect: "json-file map[]\n" });
  const r = gate(s);
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.match(r.stdout, /policy_host_gate=blocked item=json_no_rotation/u);
});

test("IP en logs recientes de Caddy: residual permitido (rc 0), se cuenta y nunca se imprime", (t) => {
  const s = setup(t, { policy: `<p>${PUBLISHED_30}.</p>`, logs: `2026-12-24T10:00:00Z\tERROR\tclient ${IP} tls\n` });
  const r = gate(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /residual item=ip_in_logs count=1/u);
  assert.doesNotMatch(r.stdout + r.stderr, IPV4, "ninguna IP en la salida");
});

test("con 30 días sin configuración obligatoria → rc 2 (no se decide sin datos del host)", (t) => {
  const s = setup(t, { policy: `<p>${PUBLISHED_30}.</p>` });
  const r = gate(s, { ...s.env, DS_JOURNALD_HOST_CONF: "" });
  assert.equal(r.status, 2, r.stdout + r.stderr);
});

test("la puerta es de solo lectura: solo ps, inspect y logs", (t) => {
  const s = setup(t, { policy: `<p>${PUBLISHED_30}.</p>` });
  gate(s);
  assert.doesNotMatch(s.calls(), /\b(restart|rm|kill|stop|exec|cp|update|start|reload|run|build)\b/u);
});
