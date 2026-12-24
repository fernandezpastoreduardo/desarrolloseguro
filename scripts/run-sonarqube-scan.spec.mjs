import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(
  new URL("./run-sonarqube-scan.sh", import.meta.url),
);

// Ficheros ficticios: su contenido no es un secreto real y solo existe en un
// directorio temporal creado por la prueba.
const SECRET_FIXTURES = [
  ".env",
  ".env.sonar.local",
  "apps/web/.env.production",
  ".secrets/api-token.txt",
  ".audit-secrets/audit-signing.pem",
  "apps/api/.secrets/database.txt",
  "apps/api/.audit-secrets/tls.key",
  "deploy/keys/server.pem",
  "deploy/keys/client.key",
  "deploy/certs/bundle.p12",
  "deploy/keys/id_ed25519",
  ".npmrc",
];
const SOURCE_FIXTURES = ["src/app.ts", "sonar-project.properties"];

// Carga el script sin ejecutar el escaneo ni tocar Docker o Sonar.
function callScanFunction(name, os) {
  const result = spawnSync(
    "bash",
    ["-c", `source "$1" && ${name} "$2"`, "bash", scriptPath, os],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test("Linux usa la red del host y SonarQube en 127.0.0.1", () => {
  assert.equal(callScanFunction("docker_network_for_os", "Linux"), "host");
  assert.equal(
    callScanFunction("sonar_host_url_for_os", "Linux"),
    "http://127.0.0.1:9000",
  );
});

// Repositorio ficticio en un directorio temporal con una copia del script junto
// a él, para que ROOT apunte a ese repositorio. Devuelve los ficheros que el
// snapshot contiene en realidad (rutas relativas).
function snapshotFileList() {
  const base = mkdtempSync(join(tmpdir(), "sonar-snapshot-spec-"));
  try {
    const repo = join(base, "repo");
    const spool = join(base, "spool");
    mkdirSync(join(repo, "scripts"), { recursive: true });
    mkdirSync(spool);
    copyFileSync(scriptPath, join(repo, "scripts", "run-sonarqube-scan.sh"));
    for (const file of [...SECRET_FIXTURES, ...SOURCE_FIXTURES]) {
      mkdirSync(dirname(join(repo, file)), { recursive: true });
      writeFileSync(join(repo, file), "CONTENIDO FICTICIO DE PRUEBA\n");
    }

    const result = spawnSync(
      "bash",
      [
        "-c",
        'source "$1" && create_snapshot && find "$SNAPSHOT" -type f -printf "%P\\n"',
        "bash",
        join(repo, "scripts", "run-sonarqube-scan.sh"),
      ],
      { encoding: "utf8", env: { ...process.env, TMPDIR: spool } },
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.split("\n").filter(Boolean);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

test("el snapshot excluye secretos y claves a cualquier profundidad", () => {
  const copied = snapshotFileList();
  for (const file of SECRET_FIXTURES) {
    assert.ok(!copied.includes(file), `el snapshot no debe copiar ${file}`);
  }
  for (const file of SOURCE_FIXTURES) {
    assert.ok(copied.includes(file), `el snapshot sí debe copiar ${file}`);
  }
});

test("macOS y otros SO mantienen bridge y host.docker.internal", () => {
  for (const os of ["Darwin", "Windows_NT"]) {
    assert.equal(callScanFunction("docker_network_for_os", os), "bridge");
    assert.equal(
      callScanFunction("sonar_host_url_for_os", os),
      "http://host.docker.internal:9000",
    );
  }
});
