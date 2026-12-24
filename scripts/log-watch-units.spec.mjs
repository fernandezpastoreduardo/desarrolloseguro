// Vigilancia del json-file conectada al host por temporizador (E-5, decisión del coordinador): el servicio ejecuta
// json-log-watch-all.sh cada hora, a :05 (antes del volcado de :15). Las alertas salen por stdout → journal del host.
// Las unidades se leen del repositorio; no se instalan desde aquí.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "deploy", "systemd");

test("servicio de vigilancia: ejecuta json-log-watch-all.sh, oneshot; rc 3 (alertas) cuenta como ejecución correcta", () => {
  const svc = readFileSync(join(DIR, "development-security-log-watch.service"), "utf8");
  assert.match(svc, /^Type=oneshot$/mu);
  assert.match(svc, /^ExecStart=\/srv\/ds\/scripts\/log-dump\/json-log-watch-all\.sh$/mu);
  assert.match(svc, /^SuccessExitStatus=3$/mu);
  assert.match(svc, /^EnvironmentFile=\/etc\/desarrollo-seguro\/log-dump\.env$/mu);
});

test("temporizador de vigilancia: cada hora a :05 UTC, persistente, sin instalar desde el repositorio", () => {
  const timer = readFileSync(join(DIR, "development-security-log-watch.timer"), "utf8");
  assert.match(timer, /^OnCalendar=\*-\*-\* \*:05:00 UTC$/mu);
  assert.match(timer, /^Unit=development-security-log-watch\.service$/mu);
  assert.match(timer, /^Persistent=true$/mu);
  assert.match(timer, /^WantedBy=timers\.target$/mu);
});
