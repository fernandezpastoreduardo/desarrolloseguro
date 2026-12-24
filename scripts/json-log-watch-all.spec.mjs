// Envoltorio de la vigilancia de json-file (scripts/log-dump/json-log-watch-all.sh): recorre los contenedores del
// proyecto y llama a json-log-watch.mjs por cada LogPath. Usa un «docker» simulado en el PATH: nunca toca /var/lib/docker.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "log-dump", "json-log-watch-all.sh");
const MB = 1024 * 1024;

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "e2-watch-all-"));
  const bin = join(dir, "bin");
  const logs = join(dir, "logs");
  mkdirSync(bin);
  mkdirSync(logs);
  writeFileSync(join(logs, "c1-json.log"), "x".repeat(40 * MB)); // 80% de 50 MB → alerta
  writeFileSync(join(logs, "c2-json.log"), "x".repeat(1024));
  // docker simulado: lista dos contenedores del proyecto y devuelve su LogPath.
  writeFileSync(
    join(bin, "docker"),
    [
      "#!/bin/sh",
      'case "$1" in',
      '  ps) echo c1; echo c2 ;;',
      `  inspect) case "$4" in c1) echo ${join(logs, "c1-json.log")} ;; c2) echo ${join(logs, "c2-json.log")} ;; *) exit 1 ;; esac ;;`,
      "  *) exit 2 ;;",
      "esac",
      "",
    ].join("\n"),
  );
  chmodSync(join(bin, "docker"), 0o755);
  return { dir, bin, logs, state: join(dir, "state") };
}

function run(f, env) {
  return spawnSync("sh", [SCRIPT], {
    encoding: "utf8",
    env: {
      PATH: `${f.bin}:${process.env.PATH}`,
      DS_LOG_DUMP_PROJECT: "desarrolloseguro",
      DS_LOG_DUMP_STATE_DIR: f.state,
      DS_LOG_JSON_MAX_BYTES: String(50 * MB),
      DS_LOG_JSON_ALERT_PCT: "80",
      DS_LOG_JSON_BUDGET_BYTES_PER_HOUR: String(25 * MB),
      ...env,
    },
  });
}

test("recorre los contenedores del proyecto y alerta del que supera el 80% del límite", () => {
  const f = fixture();
  try {
    const r = run(f, {});
    assert.equal(r.status, 3, r.stderr);
    assert.match(r.stdout, /ALERTA json-file .*c1-json\.log: fichero activo al 80%/u);
    assert.doesNotMatch(r.stdout, /c2-json\.log/u);
  } finally {
    rmSync(f.dir, { recursive: true, force: true });
  }
});

test("sin variable obligatoria: error explícito, sin valores por defecto que escondan el fallo", () => {
  const f = fixture();
  try {
    const r = run(f, { DS_LOG_JSON_MAX_BYTES: "" });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /DS_LOG_JSON_MAX_BYTES/u);
  } finally {
    rmSync(f.dir, { recursive: true, force: true });
  }
});
