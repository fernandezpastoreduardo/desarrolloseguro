// Verificación de copias de db-backup-verify.sh. Los dobles de docker viven solo en directorios mktemp propios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const verifyScript = path.join(here, 'db-backup-verify.sh');

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-verify-'));
  if (!dir || !dir.startsWith(os.tmpdir())) throw new Error('mktemp no devolvió un directorio propio');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  return { dir, bin, backups: path.join(dir, 'backups') };
}

function writeDocker(bin, script) {
  fs.writeFileSync(path.join(bin, 'docker'), `#!/usr/bin/env bash\n${script}\n`);
  fs.chmodSync(path.join(bin, 'docker'), 0o755);
}

function runVerify(sb) {
  return spawnSync('bash', [verifyScript, 'backup'], {
    encoding: 'utf8',
    env: {
      PATH: `${sb.bin}${path.delimiter}${process.env.PATH}`,
      DOUBLE_STATE: sb.dir,
      DS_OPS_DB_CID: 'lab-cid',
      DS_OPS_DB_NAME: 'postgres',
      DS_OPS_DB_USER: 'ds_bootstrap',
      DS_OPS_DB_IMAGE: 'pgvector/pgvector:0.8.7-pg19-trixie',
      DS_OPS_BACKUP_DIR: sb.backups,
      DS_OPS_RESTORE_TIMEOUT_S: '20',
    },
  });
}

const manifestOf = (backups) => {
  const m = fs.readdirSync(backups).filter((n) => /^db-.*\.manifest$/u.test(n));
  assert.equal(m.length, 1, `debe haber un manifiesto: ${fs.readdirSync(backups).join(', ')}`);
  return fs.readFileSync(path.join(backups, m[0]), 'utf8');
};

test('copia fallida en el volcado: queda manifiesto status=failed reason=dump_failed', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, 'exit 1'); // falla en `docker exec` (volcado)
    const r = runVerify(sb);
    assert.equal(r.status, 3, `${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /backup_verify=failed reason=dump_failed/u);
    const text = manifestOf(sb.backups);
    assert.match(text, /^status=failed$/mu);
    assert.match(text, /^reason=dump_failed$/mu);
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});

// Doble de una copia sana. Dos particularidades reales de la imagen PostgreSQL con entrypoint oficial:
// - pg_isready responde desde el servidor temporal de initdb, antes de que el servidor definitivo esté listo;
// - pg_restore falla («the database system is shutting down») hasta la línea «init process complete».
// - pg_dump escribe un token \restrict/\unrestrict distinto en cada volcado, y la restauración usa --no-owner.
const HEALTHY_DOUBLE = `
args="$*"
case "$1" in
  run|cp|rm) exit 0 ;;
  logs)
    n=$(cat "$DOUBLE_STATE/logs" 2>/dev/null || echo 0); n=$((n + 1)); echo "$n" > "$DOUBLE_STATE/logs"
    if [ "$n" -ge 2 ]; then echo 'PostgreSQL init process complete; ready for start up.'; touch "$DOUBLE_STATE/ready"; fi
    exit 0 ;;
  exec)
    if [[ "$args" == *pg_isready* ]]; then exit 0; fi
    if [[ "$args" == *pg_restore* ]]; then
      if [ ! -f "$DOUBLE_STATE/ready" ]; then echo 'FATAL: the database system is shutting down' >&2; exit 1; fi
      exit 0
    fi
    if [[ "$args" == *"--format=custom"* ]]; then printf 'PGDUMP-FAKE\\n'; exit 0; fi
    if [[ "$args" == *"--schema-only"* ]]; then
      tok=$RANDOM$RANDOM
      owner=ds_bootstrap
      if [[ "$args" == *ds-ops-restore* ]]; then owner=postgres; fi
      printf 'SET x = 1;\\n\\\\restrict %s\\nCREATE TABLE public.t (id integer);\\nALTER TABLE public.t OWNER TO %s;\\n\\\\unrestrict %s\\n' "$tok" "$owner" "$tok"
      exit 0
    fi
    if [[ "$args" == *count* ]]; then echo 'public.t|3'; exit 0; fi
    exit 0 ;;
  *) exit 0 ;;
esac
`;

test('copia sana: espera al servidor definitivo, restaura y queda verificada (token \\restrict y dueño tratados)', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, HEALTHY_DOUBLE);
    const r = runVerify(sb);
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /backup_verify=verified/u);
    assert.match(manifestOf(sb.backups), /^status=verified$/mu);
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});
