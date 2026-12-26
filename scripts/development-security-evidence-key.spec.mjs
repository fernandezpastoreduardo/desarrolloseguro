import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Se ejecuta el segmento real del despliegue, con la ruta del secreto cambiada a un directorio temporal.
const DEPLOY = fileURLToPath(new URL("./deploy-development-security-analysis.sh", import.meta.url));
const deploy = readFileSync(DEPLOY, "utf8");
const BEGIN = "# >>> clave de la evidencia visual";
const END = "# <<< clave de la evidencia visual";
const SEGMENT = deploy.slice(deploy.indexOf(BEGIN), deploy.indexOf(END));
const REAL_PATH = "/opt/desarrollo-seguro/secrets/development_security_evidence_capture_key";

function run(prepare, { ownedByRoot = true } = {}) {
  const directory = mkdtempSync(join(tmpdir(), "ds-evidence-key-spec-"));
  const path = join(directory, "development_security_evidence_capture_key");
  try {
    prepare(path, directory);
    // En el despliegue el propietario exigido es root; aquí, quien ejecuta la prueba.
    const owner = ownedByRoot ? `${process.getuid()}:${process.getgid()}` : `${process.getuid() + 1}:${process.getgid()}`;
    const segment = SEGMENT.replaceAll(REAL_PATH, path).replaceAll("0:0:", `${owner}:`);
    const result = spawnSync("bash", ["-c", `set -euo pipefail\n${segment}\nprintf 'sigue\\n'`], { encoding: "utf8" });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr, path };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const file = (mode, content = "") => (path) => {
  writeFileSync(path, content);
  chmodSync(path, mode);
};

test("el segmento exige root con 0400 o 0600 y va antes de podar o construir", () => {
  assert.ok(SEGMENT.includes(REAL_PATH));
  assert.ok(SEGMENT.includes("0:0:400") && SEGMENT.includes("0:0:600"));
  assert.ok(deploy.indexOf(END) < deploy.indexOf("development-security-retention.sh"));
  assert.ok(deploy.indexOf(END) < deploy.indexOf("docker "));
});

for (const [name, mode, content] of [["0600 como los demás", 0o600, `${"A".repeat(43)}=\n`], ["0400", 0o400, ""],
  ["vacío: evidencia apagada", 0o600, ""]]) {
  test(`admite el secreto ${name}`, () => {
    const result = run(file(mode, content));
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "sigue\n");
  });
}

for (const [name, prepare, options] of [
  ["ausente", () => {}],
  ["legible por otros", file(0o644)],
  ["de grupo", file(0o640)],
  ["de otro propietario", file(0o600), { ownedByRoot: false }],
  ["que es un enlace", (path, directory) => {
    file(0o600)(join(directory, "destino"));
    symlinkSync(join(directory, "destino"), path);
  }],
]) {
  test(`aborta con un secreto ${name} y dice cómo crearlo`, () => {
    const result = run(prepare, options);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /development_security_evidence_capture_key_invalid/u);
    assert.ok(result.stderr.includes(`openssl rand -base64 32 > ${result.path}`), result.stderr);
  });
}

test("el plazo publicado y ponderado de la imagen es el que aplica la purga", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const assessment = read("agentic-guidelines/desarrollo-seguro/public-audit-v2-visual-evidence-interest-assessment.md");

  assert.match(read("apps/desarrollo-seguro/persistence/migrations/105_public_audit_visual_evidence.sql"), /interval '90 days'/u);
  assert.match(read("desarrollo-seguro/politica-de-privacidad.html"), /un máximo de 90 días una imagen recortada/u);
  // La base jurídica va justo después del tratamiento al que se refiere («esta conservación»).
  assert.match(read("desarrollo-seguro/politica-de-privacidad.html"),
    /una imagen recortada[^\n]*<\/p>\s*<p>La base jurídica de esta conservación/u);
  // Dictamen 52: base jurídica literal y conservación del hash. Va una sola vez, tras los dos tratamientos (f99b922c).
  const policy = read("desarrollo-seguro/politica-de-privacidad.html").replace(/<[^>]+>/gu, "");
  assert.equal(policy.split("interés legítimo (art. 6.1.f RGPD) en verificar, reproducir, acreditar y defender los "
    + "resultados publicados. Puedes oponerte escribiendo a contacto@desarrolloseguro.org.").length, 2);
  assert.ok(policy.includes("El hash, el resultado del análisis y la referencia del expediente pueden conservarse durante "
    + "el plazo aplicable al informe, aunque la evidencia detallada se haya eliminado."));
  assert.match(assessment, /Borrado automático a los 90 días/u);
  assert.match(assessment, /^Autor: DesarrolloSeguro\./mu);
  assert.match(assessment, /Revisión ordinaria: \*\*\d{1,2} de [a-z]+ de \d{4}\*\*/u);
  assert.doesNotMatch(assessment, /PENDIENTE/u);
});
