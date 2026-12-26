// Registro externo de revocaciones de sellos y su reaplicación al restaurar. El doble de `docker` vive solo en un
// directorio temporal propio; no se toca ningún binario del sistema.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const registryScript = join(here, "suppression-registry.sh");
const hash = "a".repeat(64);

const FAKE_DOCKER = `#!/usr/bin/env bash
dir=$(dirname "$0")
case "$*" in
  *ds_report_badges*) cat "$dir/rows" ;;
  *pg_restore*) cat >/dev/null ;;
  *ON_ERROR_STOP*) cat > "$dir/applied.sql"; [ ! -e "$dir/fail-apply" ] ;;
  *"drop database"*) : > "$dir/dropped" ;;
  *information_schema*) echo "public.t|1" ;;
esac
`;

function setup(fakeRows = "") {
  const dir = mkdtempSync(join(tmpdir(), "ds-suppressions-"));
  const registry = join(dir, "registry");
  writeFileSync(join(dir, "docker"), FAKE_DOCKER);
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
  const lines = () => readFileSync(registry, "utf8").split("\n").filter(Boolean).map((line) => line.split("\t"));
  return { dir, env, registry, run, lines, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** Copia cifrada mínima con su manifiesto verificado y clave propia; `pg_restore` es el doble. */
function restore(fixture) {
  const key = join(fixture.dir, "key");
  const copy = join(fixture.dir, "db-20261201T000000Z.dump.enc");
  writeFileSync(key, "clave-de-prueba", { mode: 0o400 });
  execFileSync("openssl", ["enc", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-pass", `file:${key}`, "-out", copy], { input: "volcado" });
  const sha = createHash("sha256").update(readFileSync(copy)).digest("hex");
  writeFileSync(copy.replace(/dump\.enc$/u, "manifest"), `status=verified\ndump_sha256=${sha}\n`);
  return spawnSync("bash", [join(here, "db-backup-restore.sh"), copy, "restored_db"], {
    env: { ...fixture.env, DS_OPS_BACKUP_KEY_FILE: key },
    encoding: "utf8",
  });
}

const sql = (type, id, at) => execFileSync(
  "bash",
  ["-c", `. "${here}lib-suppressions.sh"; ops_suppression_valid "$1" "$2" && ops_suppression_sql "$1" "$2" "$3"`, "sh", type, id, at],
  { encoding: "utf8" },
);

test("acepta revocaciones por sello y por dominio y rechaza formas no válidas", () => {
  const registry = setup();
  try {
    assert.equal(registry.run("init").status, 0);
    assert.equal(statSync(registry.registry).mode & 0o777, 0o600);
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
    registry.run("init");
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
    registry.run("init");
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
    registry.run("init");
    assert.notEqual(registry.run("sync-badges").status, 0);
    assert.deepEqual(registry.lines(), []);
  } finally {
    registry.cleanup();
  }
});

test("restaurar reaplica en la base nueva las revocaciones del registro y las de la base activa", () => {
  const other = "b".repeat(64);
  const fixture = setup(`${other}\t2026-12-20T10:00:00Z\n`);
  try {
    fixture.run("init");
    fixture.run("add", "badge_revoked", hash);
    const result = restore(fixture);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /backup_restore=ok .*suppressions_applied=2/u);
    const applied = readFileSync(join(fixture.dir, "applied.sql"), "utf8");
    assert.ok(applied.includes(`token_hash = '${hash}'`) && applied.includes(`token_hash = '${other}'`));
  } finally {
    fixture.cleanup();
  }
});

test("restaurar sin registro, o si no se puede reaplicar, no da la copia por buena", () => {
  const fixture = setup();
  try {
    const missing = restore(fixture);
    assert.equal(missing.status, 2, missing.stdout + missing.stderr);
    assert.match(missing.stderr, /reason=suppression_registry_unavailable/u);
    fixture.run("init");
    fixture.run("add", "badge_revoked", hash);
    writeFileSync(join(fixture.dir, "fail-apply"), "");
    rmSync(join(fixture.dir, "key"), { force: true });
    const failed = restore(fixture);
    assert.equal(failed.status, 3, failed.stdout + failed.stderr);
    assert.match(failed.stdout, /reason=suppressions_not_applied/u);
    assert.ok(existsSync(join(fixture.dir, "dropped")), "la base nueva se borra");
  } finally {
    fixture.cleanup();
  }
});

test("el instalador crea el registro vacío con modo 0600 y la copia diaria lo sincroniza antes de copiar", () => {
  const fixture = setup();
  try {
    const prefix = join(fixture.dir, "root");
    const install = spawnSync("bash", [join(here, "install-backup.sh"), "--apply", "--prefix", prefix, "--project", "lab", "--image", "postgres:19"], {
      env: { PATH: "/usr/bin:/bin" },
      encoding: "utf8",
    });
    assert.equal(install.status, 0, install.stdout + install.stderr);
    assert.equal(statSync(join(prefix, "etc/ds-backup/suppressions.tsv")).mode & 0o777, 0o600);
    assert.match(readFileSync(join(prefix, "etc/ds-backup/ds-backup.env"), "utf8"), /^DS_OPS_SUPPRESSION_REGISTRY=\/etc\/ds-backup\/suppressions\.tsv$/mu);
    const daily = readFileSync(join(here, "ds-backup-run.sh"), "utf8");
    assert.ok(daily.indexOf("sync-badges") > 0 && daily.indexOf("sync-badges") < daily.indexOf('db-backup-verify.sh" backup'));
  } finally {
    fixture.cleanup();
  }
});

test("los guiones que se ejecutan directamente tienen permiso de ejecución", () => {
  const invoked = new Set(["ds-backup-run.sh", "db-backup-restore.sh"].flatMap((caller) =>
    [...readFileSync(join(here, caller), "utf8").matchAll(/"\$HERE\/([a-z-]+\.sh)"/gu)].map((m) => m[1])
      .filter((name) => !name.startsWith("lib-"))));
  assert.ok(invoked.has("suppression-registry.sh"));
  for (const name of invoked) assert.ok(statSync(join(here, name)).mode & 0o100, `${name} no es ejecutable`);
});
