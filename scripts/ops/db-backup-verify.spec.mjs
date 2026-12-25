// Verificación de copias de db-backup-verify.sh. Los dobles de docker y de openssl viven solo en directorios mktemp
// propios. La clave de cifrado se genera dentro de ese directorio: nunca es una clave real del host.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const verifyScript = path.join(here, 'db-backup-verify.sh');
const REAL_OPENSSL = spawnSync('bash', ['-c', 'command -v openssl'], { encoding: 'utf8' }).stdout.trim();

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-verify-'));
  if (!dir || !dir.startsWith(os.tmpdir())) throw new Error('mktemp no devolvió un directorio propio');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  return { dir, bin, backups: path.join(dir, 'backups'), key: path.join(dir, 'keys', 'backup.key') };
}

function writeDocker(bin, script) {
  fs.writeFileSync(path.join(bin, 'docker'), `#!/usr/bin/env bash\n${script}\n`);
  fs.chmodSync(path.join(bin, 'docker'), 0o755);
}

// Doble de openssl: registra los argumentos (sin contenido) y delega en el openssl real.
function writeOpensslDouble(bin) {
  fs.writeFileSync(
    path.join(bin, 'openssl'),
    `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >> "$DOUBLE_STATE/openssl-argv.log"\nexec "$DOUBLE_REAL_OPENSSL" "$@"\n`,
  );
  fs.chmodSync(path.join(bin, 'openssl'), 0o755);
}

function runVerify(sb, { extraEnv = {}, withOpensslDouble = false } = {}) {
  if (withOpensslDouble) writeOpensslDouble(sb.bin);
  return spawnSync('bash', [verifyScript, 'backup'], {
    encoding: 'utf8',
    env: {
      PATH: `${sb.bin}${path.delimiter}${process.env.PATH}`,
      DOUBLE_STATE: sb.dir,
      DOUBLE_REAL_OPENSSL: REAL_OPENSSL,
      DS_OPS_DB_CID: 'lab-cid',
      DS_OPS_DB_NAME: 'postgres',
      DS_OPS_DB_USER: 'ds_bootstrap',
      DS_OPS_DB_IMAGE: 'pgvector/pgvector:0.8.7-pg19-trixie',
      DS_OPS_BACKUP_DIR: sb.backups,
      DS_OPS_BACKUP_KEY_FILE: sb.key,
      DS_OPS_RESTORE_TIMEOUT_S: '20',
      ...extraEnv,
    },
  });
}

const manifestOf = (backups) => {
  const m = fs.readdirSync(backups).filter((n) => /^db-.*\.manifest$/u.test(n));
  assert.equal(m.length, 1, `debe haber un manifiesto: ${fs.readdirSync(backups).join(', ')}`);
  return fs.readFileSync(path.join(backups, m[0]), 'utf8');
};

// Ningún fichero del directorio de copias contiene el volcado en claro (el doble escribe «PGDUMP-FAKE»).
const plaintextIn = (backups) =>
  fs.readdirSync(backups).filter((n) => fs.readFileSync(path.join(backups, n)).includes('PGDUMP-FAKE'));

test('copia fallida en el volcado: queda manifiesto status=failed reason=dump_failed', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, 'if [[ "$*" == *pg_database_size* ]]; then echo 1000000; exit 0; fi; exit 1'); // falla en `docker exec` (volcado)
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
// `cp` deja en $DOUBLE_STATE/restored.dump lo que se restauraría (el volcado ya descifrado).
const HEALTHY_DOUBLE = `
args="$*"
echo "$args" >> "$DOUBLE_STATE/docker-argv.log"
case "$1" in
  run|rm) exit 0 ;;
  cp) cp "$2" "$DOUBLE_STATE/restored.dump"; exit 0 ;;
  logs)
    n=$(cat "$DOUBLE_STATE/logs" 2>/dev/null || echo 0); n=$((n + 1)); echo "$n" > "$DOUBLE_STATE/logs"
    if [ "$n" -ge 2 ]; then echo 'PostgreSQL init process complete; ready for start up.'; touch "$DOUBLE_STATE/ready"; fi
    exit 0 ;;
  exec)
    if [[ "$args" == *pg_isready* ]]; then exit 0; fi
    if [[ "$args" == *pg_database_size* ]]; then echo "\${DOUBLE_DB_BYTES:-1000000}"; exit 0; fi
    if [[ "$args" == *pg_restore* ]]; then
      echo "$args" >> "$DOUBLE_STATE/restore-args.log"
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
    if [[ "$args" == *count* ]]; then
      if [[ "$args" == *ds-ops-restore* ]] && [ -n "$DOUBLE_RESTORE_COUNT" ]; then echo "public.t|$DOUBLE_RESTORE_COUNT"; exit 0; fi
      echo 'public.t|3'; exit 0
    fi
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

test('copia cifrada: solo queda db-*.dump.enc, sin volcado en claro, y el manifiesto apunta al cifrado', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, HEALTHY_DOUBLE);
    const r = runVerify(sb);
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    const names = fs.readdirSync(sb.backups);
    assert.ok(names.some((n) => /^db-\d{8}T\d{6}Z\.dump\.enc$/u.test(n)), `falta el cifrado: ${names.join(', ')}`);
    assert.ok(!names.some((n) => /\.dump$/u.test(n)), `no debe quedar ningún .dump en claro: ${names.join(', ')}`);
    assert.deepEqual(plaintextIn(sb.backups), [], 'ningún fichero de copias contiene el volcado en claro');
    assert.match(manifestOf(sb.backups), /^dump_file=db-\d{8}T\d{6}Z\.dump\.enc$/mu);
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});

// Los GRANT del origen apuntan a roles que no existen en el contenedor de prueba: pg_restore los da por errores
// ignorados y sale con 1. Los privilegios no describen los datos y se restauran y comparan sin privilegios, en los dos lados.
test('restauración y esquemas sin privilegios (--no-privileges): los GRANT a roles ajenos no fallan la verificación', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, HEALTHY_DOUBLE);
    const r = runVerify(sb);
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    const restoreArgs = fs.readFileSync(path.join(sb.dir, 'restore-args.log'), 'utf8');
    assert.match(restoreArgs, /--no-privileges/u, 'pg_restore debe ir con --no-privileges');
    const schemaCalls = fs.readFileSync(path.join(sb.dir, 'docker-argv.log'), 'utf8');
    assert.match(schemaCalls, /--schema-only[^\n]*--no-privileges|--no-privileges[^\n]*--schema-only/u);
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});

test('la verificación descifra el volcado y restaura el contenido original', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, HEALTHY_DOUBLE);
    const r = runVerify(sb);
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    assert.equal(fs.readFileSync(path.join(sb.dir, 'restored.dump'), 'utf8'), 'PGDUMP-FAKE\n');
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});

test('clave: se genera una sola vez con modo 0400, no se imprime, no va en argv y la segunda copia la reutiliza', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, HEALTHY_DOUBLE);
    const first = runVerify(sb, { withOpensslDouble: true });
    assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
    assert.match(first.stderr, /backup_key=generated/u);
    assert.equal(fs.statSync(sb.key).mode & 0o777, 0o400);
    const key = fs.readFileSync(sb.key, 'utf8').trim();
    assert.ok(key.length >= 32, 'la clave generada tiene longitud suficiente');
    const argv = fs.readFileSync(path.join(sb.dir, 'openssl-argv.log'), 'utf8');
    assert.match(argv, /-pass file:/u, 'openssl recibe la clave por fichero');
    assert.ok(!argv.includes(key), 'la clave no aparece en los argumentos de openssl');
    assert.ok(!first.stdout.includes(key) && !first.stderr.includes(key), 'la clave no se imprime');

    const second = runVerify(sb, { withOpensslDouble: true });
    assert.equal(second.status, 0, `${second.stdout}${second.stderr}`);
    assert.doesNotMatch(second.stderr, /backup_key=generated/u);
    assert.equal(fs.readFileSync(sb.key, 'utf8').trim(), key, 'la segunda copia no regenera la clave');
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});

test('clave con permisos abiertos: se rechaza (rc 2) y no se hace ninguna copia', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, HEALTHY_DOUBLE);
    fs.mkdirSync(path.dirname(sb.key), { recursive: true });
    fs.writeFileSync(sb.key, 'clave-de-prueba-sin-valor-real\n', { mode: 0o644 });
    fs.chmodSync(sb.key, 0o644);
    const r = runVerify(sb);
    assert.equal(r.status, 2, `${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /backup_key=refused reason=mode_644/u);
    assert.deepEqual(fs.existsSync(sb.backups) ? fs.readdirSync(sb.backups) : [], []);
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});

test('recuento distinto tras restaurar: rc 3, no verifica y no queda ningún volcado en claro', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, HEALTHY_DOUBLE);
    const r = runVerify(sb, { extraEnv: { DOUBLE_RESTORE_COUNT: '2' } });
    assert.equal(r.status, 3, `${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /backup_verify=failed reason=counts_mismatch/u);
    assert.match(manifestOf(sb.backups), /^status=failed$/mu);
    assert.deepEqual(plaintextIn(sb.backups), [], 'tras una verificación fallida no queda volcado en claro');
    assert.ok(!fs.readdirSync(sb.backups).some((n) => n.startsWith('.work.')), 'el directorio de trabajo se borra');
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});

// La imagen de PostgreSQL declara VOLUME: sin --volumes, cada verificación dejaba un volumen anónimo con la BD
// restaurada en claro (medido con Docker real).
test('el contenedor de restauración va etiquetado y se borra con su volumen anónimo, también si la verificación falla', () => {
  for (const extraEnv of [{}, { DOUBLE_RESTORE_COUNT: '2' }]) {
    const sb = sandbox();
    try {
      writeDocker(sb.bin, HEALTHY_DOUBLE);
      runVerify(sb, { extraEnv });
      const calls = fs.readFileSync(path.join(sb.dir, 'docker-argv.log'), 'utf8').split('\n');
      const run = calls.find((c) => c.startsWith('run '));
      assert.match(run, /--label com\.desarrolloseguro\.ephemeral=ds-ops-restore-\S+/u);
      assert.ok(
        calls.some((c) => /^rm --force --volumes ds-ops-restore-\S+$/u.test(c)),
        `el borrado debe llevar --volumes: ${calls.filter((c) => c.startsWith('rm ')).join(' | ')}`,
      );
    } finally {
      fs.rmSync(sb.dir, { recursive: true, force: true });
    }
  }
});

test('disco casi lleno: no vuelca, queda manifiesto failed reason=low_disk_space y rc 3', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, HEALTHY_DOUBLE);
    // La BD «ocupa» más que el espacio libre de cualquier disco: el doble necesita 2x ese tamaño.
    const r = runVerify(sb, { extraEnv: { DOUBLE_DB_BYTES: String(2 ** 60) } });
    assert.equal(r.status, 3, `${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /backup_verify=low_disk_space free_bytes=\d+ required_bytes=\d+/u);
    assert.match(r.stdout, /backup_verify=failed reason=low_disk_space/u);
    const text = manifestOf(sb.backups);
    assert.match(text, /^status=failed$/mu);
    assert.match(text, /^reason=low_disk_space$/mu);
    assert.ok(!fs.readdirSync(sb.backups).some((n) => n.endsWith('.dump.enc') || n.endsWith('.partial')), 'no se crea ningún volcado');
    const calls = fs.readFileSync(path.join(sb.dir, 'docker-argv.log'), 'utf8');
    assert.doesNotMatch(calls, /--format=custom/u, 'no llega a ejecutar pg_dump');
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});

test('umbral mínimo configurable: con un mínimo mayor que el espacio libre también se rechaza', () => {
  const sb = sandbox();
  try {
    writeDocker(sb.bin, HEALTHY_DOUBLE);
    const r = runVerify(sb, { extraEnv: { DS_OPS_BACKUP_MIN_FREE_BYTES: String(2 ** 60) } });
    assert.equal(r.status, 3, `${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /reason=low_disk_space/u);
  } finally {
    fs.rmSync(sb.dir, { recursive: true, force: true });
  }
});
