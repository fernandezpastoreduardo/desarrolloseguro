// Contrato de variables de entorno de los scripts de operación (T8). Ver
// agentic-guidelines/desarrollo-seguro/configuracion-por-variables-de-entorno.md.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const FIREWALL = "scripts/configure-development-security-egress-firewall.sh";
const DEPLOY = "scripts/deploy-development-security-analysis.sh";
const VALID_REVISION = "a".repeat(40);

function run(script, args, env) {
  // Entorno mínimo: sin variables heredadas del host que alteren la validación.
  const result = spawnSync("bash", [script, ...args], {
    cwd: process.cwd(),
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp", ...env },
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test("el firewall exige DS_HOST_PUBLIC_IPV4 y no tiene valor por defecto", () => {
  for (const mode of ["verify", "apply", "remove"]) {
    const result = run(FIREWALL, [mode], {});
    assert.equal(result.status, 2, `modo ${mode}`);
    assert.match(result.stderr, /^development_security_config_missing=DS_HOST_PUBLIC_IPV4$/mu);
  }
});

test("el firewall rechaza formatos de IPv4 inválidos", () => {
  for (const value of ["no-es-ip", "999.1.1.1", "203.0.113", "203.0.113.10/32", "203.0.113.10 "]) {
    const result = run(FIREWALL, ["verify"], { DS_HOST_PUBLIC_IPV4: value });
    assert.equal(result.status, 2, value);
    assert.match(result.stderr, /^development_security_config_invalid=DS_HOST_PUBLIC_IPV4$/mu, value);
  }
});

test("el firewall acepta una IPv4 válida y no emite error de configuración", () => {
  const result = run(FIREWALL, ["verify"], { DS_HOST_PUBLIC_IPV4: "203.0.113.10" });
  assert.doesNotMatch(result.stderr, /development_security_config_/u);
});

test("el despliegue exige AUDIT_ALLOWED_NETWORKS antes de tocar Docker o permisos", () => {
  const result = run(DEPLOY, [VALID_REVISION], {});
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^development_security_config_missing=AUDIT_ALLOWED_NETWORKS$/mu);
  assert.doesNotMatch(result.stderr, /development_security_deploy_requires_root/u);
});

test("el despliegue con AUDIT_ALLOWED_NETWORKS presente supera la validación de configuración", () => {
  const result = run(DEPLOY, [VALID_REVISION], { AUDIT_ALLOWED_NETWORKS: "203.0.113.10/32" });
  assert.doesNotMatch(result.stderr, /development_security_config_/u);
  // Sin root en el entorno de prueba el script se detiene en su siguiente comprobación, no antes.
  if (process.getuid?.() !== 0) {
    assert.match(result.stderr, /development_security_deploy_requires_root/u);
  }
});

test("el despliegue exige una revisión válida antes que la configuración de red", () => {
  const result = run(DEPLOY, [], { AUDIT_ALLOWED_NETWORKS: "203.0.113.10/32" });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /development_security_release_revision_required/u);
});
