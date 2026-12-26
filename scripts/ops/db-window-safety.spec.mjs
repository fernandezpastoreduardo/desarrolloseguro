// Seguridad de la ventana de la BD: nada se recrea si no se puede volver atrás o si el contenedor nuevo no sería el mismo
// (secretos, volumen, PGDATA, imagen), y el guardia no confunde un cambio de release con un cambio de la BD.
// Todo corre con dobles de docker en directorios mktemp propios de cada prueba. Nunca toca docker real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const windowScript = path.join(here, 'db-log-window.sh');
const guardScript = path.join(here, 'db-recreate-guard.sh');
const overrideFile = path.join(repo, 'docker', 'log-rotation', 'compose.db-logging.yaml');
const guide = path.join(repo, 'agentic-guidelines', 'desarrollo-seguro', 'ops-log-rotation-window.md');
const doublesDir = path.join(here, 'test-doubles');
const DB = 'development-security-database';
const VOLUME = 'development-security-postgres-pg19';
const SECRETS = ['development_security_admin_password', 'development_security_database_tls.crt', 'development_security_database_tls.key'];

const sandboxes = [];
process.on('exit', () => {
  for (const d of sandboxes) fs.rmSync(d, { recursive: true, force: true });
});

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-safety-'));
  if (!dir || !dir.startsWith(os.tmpdir())) throw new Error('mktemp no devolvió un directorio propio');
  sandboxes.push(dir);
  return dir;
}

function writeExecutable(from, to) {
  fs.copyFileSync(from, to);
  fs.chmodSync(to, 0o755);
}

// ---------------------------------------------------------------- ventana

function windowSandbox(extra = {}) {
  const dir = tempDir();
  for (const d of ['bin', 'state', 'backups', 'secrets']) fs.mkdirSync(path.join(dir, d));
  writeExecutable(path.join(doublesDir, 'docker'), path.join(dir, 'bin', 'docker'));
  for (const s of SECRETS) fs.writeFileSync(path.join(dir, 'secrets', s), 'synthetic-only\n');
  fs.writeFileSync(path.join(dir, 'calls.log'), '');
  fs.writeFileSync(path.join(dir, 'compose.yaml'), 'services: {}\n');
  const h = new Date().getUTCHours();
  const env = {
    PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}`,
    DOUBLE_DIR: dir,
    DEVELOPMENT_SECURITY_SECRETS_DIR: path.join(dir, 'secrets'),
    DS_OPS_PROJECT: 'ds-test',
    DS_OPS_COMPOSE_FILE: path.join(dir, 'compose.yaml'),
    DS_OPS_LOG_OVERRIDE_FILE: overrideFile,
    DS_OPS_DB_SERVICE: DB,
    DS_OPS_DB_NAME: 'postgres',
    DS_OPS_DB_USER: 'ds_bootstrap',
    DS_OPS_DB_IMAGE: 'desarrolloseguro-postgres:local',
    DS_OPS_DB_VOLUME: VOLUME,
    DS_OPS_STATE_DIR: path.join(dir, 'state'),
    DS_OPS_BACKUP_DIR: path.join(dir, 'backups'),
    DS_OPS_BACKUP_KEY_FILE: path.join(dir, 'keys', 'backup.key'),
    DS_OPS_WINDOW_UTC: `${h}-${h + 1}`,
    DS_OPS_CONFIRM: 'RECREAR-BD-LOGS',
    DS_OPS_HEALTH_TIMEOUT_S: '2',
    DS_OPS_RESTORE_TIMEOUT_S: '3',
    ...extra,
  };
  const calls = () => fs.readFileSync(path.join(dir, 'calls.log'), 'utf8').split('\n').filter(Boolean);
  const run = (mode) => {
    const r = spawnSync('bash', [windowScript, mode], { env, encoding: 'utf8' });
    return { rc: r.status, out: `${r.stdout}${r.stderr}` };
  };
  return { dir, env, calls, run };
}

const recreations = (sb) => sb.calls().filter((c) => c.includes('--force-recreate'));
const assertUntouched = (sb) => {
  assert.deepEqual(recreations(sb), [], 'no debe recrear nada');
  assert.equal(sb.calls().filter((c) => c.includes('--format=custom')).length, 0, 'ni siquiera empieza la copia');
};

test('ventana: completa sin node ni comprobación de migraciones en el host', () => {
  const sb = windowSandbox();
  const r = sb.run('apply');
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /db_window=ok/);
  assert.match(recreations(sb)[0], /--no-build --pull never/u, 'la recreación no construye ni descarga imágenes');
});

for (const mode of ['plan', 'apply', 'rollback']) {
  test(`ventana ${mode}: sin DEVELOPMENT_SECURITY_SECRETS_DIR se rechaza (rc 2) sin tocar la BD`, () => {
    const sb = windowSandbox();
    delete sb.env.DEVELOPMENT_SECURITY_SECRETS_DIR;
    const r = sb.run(mode);
    assert.equal(r.rc, 2, r.out);
    assert.match(r.out, /var=DEVELOPMENT_SECURITY_SECRETS_DIR/);
    assertUntouched(sb);
  });

  test(`ventana ${mode}: si falta un secreto de la BD se rechaza (rc 8) sin tocar la BD`, () => {
    const sb = windowSandbox();
    fs.rmSync(path.join(sb.dir, 'secrets', 'development_security_database_tls.key'));
    const r = sb.run(mode);
    assert.equal(r.rc, 8, r.out);
    assert.match(r.out, /reason=secret_missing name=development_security_database_tls\.key/);
    assertUntouched(sb);
  });
}

test('override de la ventana: la BD pasa a journald, sin opciones de json-file', () => {
  const text = fs.readFileSync(overrideFile, 'utf8');
  assert.match(text, /^    logging:\n      driver: journald$/mu);
  assert.doesNotMatch(text, /max-size|max-file|json-file/u);
});

const mismatches = [
  ['el volumen montado no es el esperado', { DOUBLE_RUNNING_VOLUME: 'otro-volumen' }, 'volume_mismatch'],
  ['el compose montaría otro volumen', { DOUBLE_CFG_VOLUME: 'development-security-postgres' }, 'volume_mismatch'],
  ['PGDATA difiere', { DOUBLE_CFG_PGDATA: '/var/lib/postgresql/data' }, 'pgdata_mismatch'],
  ['el compose usa otra imagen', { DOUBLE_CFG_IMAGE: 'otra:imagen' }, 'image_mismatch'],
  ['la etiqueta de la imagen apunta a otra imagen que la que corre', { DOUBLE_TAG_ID: 'sha256:img2' }, 'image_mismatch'],
];

for (const mode of ['plan', 'apply', 'rollback']) {
  for (const [title, extra, reason] of mismatches) {
    test(`ventana ${mode}: si ${title}, aborta (rc 8) sin tocar la BD`, () => {
      const sb = windowSandbox(extra);
      const r = sb.run(mode);
      assert.equal(r.rc, 8, r.out);
      assert.match(r.out, new RegExp(`reason=${reason}`, 'u'));
      assertUntouched(sb);
    });
  }
}

test('ventana rollback: no depende de journald', () => {
  const sb = windowSandbox({ DOUBLE_LOG_PLUGINS: 'json-file local' });
  const r = sb.run('rollback');
  assert.equal(r.rc, 0, r.out);
});

for (const mode of ['plan', 'apply']) {
  test(`ventana ${mode}: si el daemon no admite journald, aborta (rc 8) sin tocarla`, () => {
    const sb = windowSandbox({ DOUBLE_LOG_PLUGINS: 'json-file local' });
    const r = sb.run(mode);
    assert.equal(r.rc, 8, r.out);
    assert.match(r.out, /reason=journald_unavailable/);
    assertUntouched(sb);
  });

  test(`ventana ${mode}: si el override no deja la BD en journald, aborta (rc 8) sin tocarla`, () => {
    const sb = windowSandbox({ DOUBLE_CFG_LOG_DRIVER: 'json-file' });
    const r = sb.run(mode);
    assert.equal(r.rc, 8, r.out);
    assert.match(r.out, /reason=log_driver_mismatch/);
    assertUntouched(sb);
  });
}

test('ventana: si tras recrear la BD no tiene las mismas tablas, revierte y sale con rc 6', () => {
  const sb = windowSandbox({ DOUBLE_TABLES_AFTER: '0' });
  const r = sb.run('apply');
  assert.equal(r.rc, 6, r.out);
  assert.match(r.out, /reason=database_check_failed/);
  assert.equal(recreations(sb).length, 2, 'recreación y vuelta atrás');
});

// ---------------------------------------------------------------- guardia entre releases

function release(pgHba) {
  const dir = tempDir();
  fs.mkdirSync(path.join(dir, 'docker'));
  fs.writeFileSync(path.join(dir, 'docker', 'postgres-pg_hba.conf'), pgHba);
  fs.writeFileSync(
    path.join(dir, 'compose.production.yaml'),
    `services:\n  ${DB}:\n    image: desarrolloseguro-postgres:local\n    volumes:\n      - ./docker/postgres-pg_hba.conf:/etc/postgresql/pg_hba.conf:ro\n`,
  );
  return dir;
}

function guardAcross(oldHba, newHba) {
  const state = tempDir();
  fs.mkdirSync(path.join(state, 'bin'));
  writeExecutable(path.join(doublesDir, 'docker-stateful'), path.join(state, 'bin', 'docker'));
  writeExecutable(path.join(doublesDir, 'docker'), path.join(state, 'legacy-docker'));
  fs.writeFileSync(path.join(state, 'calls.log'), '');
  const env = {
    PATH: `${path.join(state, 'bin')}${path.delimiter}${process.env.PATH}`,
    DOUBLE_DIR: state,
    DOUBLE_LEGACY: path.join(state, 'legacy-docker'),
    DS_OPS_PROJECT: 'desarrollo-seguro',
    DS_OPS_COMPOSE_FILE: 'compose.production.yaml',
    DS_OPS_DB_SERVICE: DB,
  };
  const up = spawnSync('docker', ['compose', '-p', 'desarrollo-seguro', '-f', 'compose.production.yaml', 'up', '-d', DB], {
    cwd: release(oldHba), env, encoding: 'utf8',
  });
  assert.equal(up.status, 0, `${up.stdout}${up.stderr}`);
  const r = spawnSync('bash', [guardScript], { cwd: release(newHba), env, encoding: 'utf8' });
  return { rc: r.status, out: `${r.stdout}${r.stderr}` };
}

test('guardia: otra release con la misma BD no es deriva (el montaje relativo se resuelve donde se creó)', () => {
  const r = guardAcross('host all all all scram-sha-256\n', 'host all all all scram-sha-256\n');
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /db_guard=ok mode=base/);
});

test('guardia: si la release nueva cambia pg_hba.conf, informa del cambio (la BD en marcha no lo toma)', () => {
  const r = guardAcross('host all all all scram-sha-256\n', 'host all all all reject\n');
  assert.equal(r.rc, 1, r.out);
  assert.match(r.out, /db_guard=blocked reason=pg_hba_changed mode=base/);
});

// ---------------------------------------------------------------- guía

test('guía: exige el directorio de secretos, avisa de la purga de la copia previa y no pide node', () => {
  const text = fs.readFileSync(guide, 'utf8');
  assert.match(text, /DEVELOPMENT_SECURITY_SECRETS_DIR=\/opt\/desarrollo-seguro\/secrets/u);
  assert.match(text, /purga diaria borra la copia previa/u);
  assert.doesNotMatch(text, /DS_OPS_MIGRATION_CHECK_CMD/u);
});
