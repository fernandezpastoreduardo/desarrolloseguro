// Registro de supresiones: entradas de revocación de sellos y su recogida desde la base. El doble de `docker` vive solo
// en un directorio temporal; no se toca ningún binario del sistema.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const registryScript = join(here, "suppression-registry.sh");
const hash = "a".repeat(64);

function setup(fakeRows = "") {
  const dir = mkdtempSync(join(tmpdir(), "ds-suppressions-"));
  const registry = join(dir, "registry");
  writeFileSync(join(dir, "docker"), `#!/usr/bin/env bash\ncat "${dir}/rows"\n`);
  chmodSync(join(dir, "docker"), 0o700);
  writeFileSync(join(dir, "rows"), fakeRows);
  const env = {
    PATH: `${dir}:/usr/bin:/bin`,
    DS_OPS_SUPPRESSION_REGISTRY: registry,
    DS_OPS_DB_CID: "test-container",
    DS_OPS_DB_USER: "test_user",
    DS_OPS_DB_NAME: "test_db",
  };
  const run = (...args) => spawnSync("bash", [registryScript, ...args], { env, encoding: "utf8" });
  assert.equal(run("init").status, 0);
  const lines = () => readFileSync(registry, "utf8").split("\n").filter(Boolean).map((line) => line.split("\t"));
  return { dir, env, run, lines, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

const sql = (type, id, at) => execFileSync(
  "bash",
  ["-c", `. "${here}lib-suppressions.sh"; ops_suppression_valid "$1" "$2" && ops_suppression_sql "$1" "$2" "$3"`, "sh", type, id, at],
  { encoding: "utf8" },
);

test("acepta revocaciones por sello y por dominio y rechaza formas no válidas", () => {
  const registry = setup();
  try {
    assert.equal(registry.run("add", "badge_revoked", hash).status, 0);
    assert.equal(registry.run("add", "domain_badges_revoked", "example.org").status, 0);
    assert.notEqual(registry.run("add", "badge_revoked", "a".repeat(63)).status, 0);
    assert.notEqual(registry.run("add", "domain_badges_revoked", "x'; drop table y; --").status, 0);
    assert.deepEqual(registry.lines().map(([, type]) => type), ["badge_revoked", "domain_badges_revoked"]);
  } finally {
    registry.cleanup();
  }
});

test("una segunda revocación del mismo dominio se anota: cubre los sellos emitidos entre ambas", () => {
  const registry = setup();
  try {
    registry.run("add", "domain_badges_revoked", "example.org");
    registry.run("add", "domain_badges_revoked", "example.org");
    assert.equal(registry.lines().length, 2);
  } finally {
    registry.cleanup();
  }
});

test("la revocación por dominio solo alcanza los sellos emitidos hasta su instante, que debe venir bien formado", () => {
  assert.match(sql("domain_badges_revoked", "example.org", "2026-12-26T10:00:00Z"), /issued_at <= '2026-12-26T10:00:00Z'/u);
  assert.throws(() => sql("domain_badges_revoked", "example.org", "now'); drop table x; --"));
  assert.throws(() => sql("badge_revoked", hash, ""));
});

test("sync-badges recoge de la base las revocaciones hechas por la API, una vez, con su instante", () => {
  const registry = setup(`${hash}\t2026-12-20T10:00:00Z\n`);
  try {
    assert.equal(registry.run("sync-badges").status, 0);
    assert.equal(registry.run("sync-badges").status, 0);
    assert.deepEqual(registry.lines(), [["2026-12-20T10:00:00Z", "badge_revoked", hash]]);
  } finally {
    registry.cleanup();
  }
});

test("sync-badges rechaza una respuesta de la base que no sea una revocación y no escribe nada", () => {
  const registry = setup("no es una fila\n");
  try {
    assert.notEqual(registry.run("sync-badges").status, 0);
    assert.deepEqual(registry.lines(), []);
  } finally {
    registry.cleanup();
  }
});
