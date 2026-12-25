// Pruebas de los scripts de rotación de logs (journald y ventana de la BD).
// Todo se ejecuta con dobles de docker y systemctl copiados a un directorio mktemp propio de cada prueba.
// Nunca se toca journald, systemd ni contenedores reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const journaldScript = path.join(here, 'journald-limits.sh');
const backupScript = path.join(here, 'db-backup-verify.sh');
const windowScript = path.join(here, 'db-log-window.sh');
const journaldTemplate = path.join(repo, 'deploy', 'ops', 'journald-limits.conf');
const overrideFile = path.join(repo, 'docker', 'log-rotation', 'compose.db-logging.yaml');
const doublesDir = path.join(here, 'test-doubles');

const BASE = '{"Type":"json-file","Config":{}}';
const APPLIED = '{"Type":"json-file","Config":{"max-file":"5","max-size":"50m"}}';

const sandboxes = [];
process.on('exit', () => {
  for (const d of sandboxes) fs.rmSync(d, { recursive: true, force: true });
});

function makeSandbox(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-spec-'));
  if (!dir || !dir.startsWith(os.tmpdir())) throw new Error('mktemp no devolvió un directorio propio');
  sandboxes.push(dir);
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  for (const name of ['docker', 'systemctl']) {
    const dst = path.join(bin, name);
    fs.copyFileSync(path.join(doublesDir, name), dst);
    fs.chmodSync(dst, 0o755);
  }
  fs.writeFileSync(path.join(dir, 'calls.log'), '');
  fs.writeFileSync(path.join(dir, 'logcfg'), extra.logcfg ?? BASE);
  fs.writeFileSync(path.join(dir, 'compose.yaml'), 'services: {}\n');
  fs.mkdirSync(path.join(dir, 'state'));
  fs.mkdirSync(path.join(dir, 'backups'));
  const env = {
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    DOUBLE_DIR: dir,
    DS_OPS_STATE_DIR: path.join(dir, 'state'),
    DS_OPS_JOURNALD_DIR: path.join(dir, 'journald.conf.d'),
    DS_OPS_BACKUP_DIR: path.join(dir, 'backups'),
    // Clave de prueba dentro del directorio mktemp de esta prueba (nunca una clave del host).
    DS_OPS_BACKUP_KEY_FILE: path.join(dir, 'keys', 'backup.key'),
    ...extra.env,
  };
  return { dir, env, calls: () => fs.readFileSync(path.join(dir, 'calls.log'), 'utf8').split('\n').filter(Boolean) };
}

function run(script, args, env) {
  const r = spawnSync('bash', [script, ...args], { env, encoding: 'utf8' });
  return { rc: r.status, out: `${r.stdout}${r.stderr}` };
}

const windowEnv = (sb, extra = {}) => {
  const h = new Date().getUTCHours();
  return {
    ...sb.env,
    DS_OPS_PROJECT: 'ds-test',
    DS_OPS_COMPOSE_FILE: path.join(sb.dir, 'compose.yaml'),
    DS_OPS_LOG_OVERRIDE_FILE: overrideFile,
    DS_OPS_DB_SERVICE: 'development-security-database',
    DS_OPS_DB_NAME: 'postgres',
    DS_OPS_DB_USER: 'ds_bootstrap',
    DS_OPS_DB_IMAGE: 'desarrolloseguro-postgres:local',
    DS_OPS_WINDOW_UTC: `${h}-${h + 1}`,
    DS_OPS_CONFIRM: 'RECREAR-BD-LOGS',
    DS_OPS_HEALTH_TIMEOUT_S: '2',
    DS_OPS_RESTORE_TIMEOUT_S: '3',
    DS_OPS_MIGRATION_CHECK_CMD: path.join(sb.dir, 'migrate-check.sh'),
    ...extra,
  };
};

function writeMigrateCheck(sb, rc) {
  const f = path.join(sb.dir, 'migrate-check.sh');
  fs.writeFileSync(f, `#!/usr/bin/env bash\necho ran >> "${sb.dir}/migrate.marker"\nexit ${rc}\n`);
  fs.chmodSync(f, 0o755);
}

// ---------------------------------------------------------------- journald

test('journald: sin argumentos es dry-run y no escribe ni reinicia nada', () => {
  const sb = makeSandbox();
  const r = run(journaldScript, [], sb.env);
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /ops_journald=dry_run/);
  assert.equal(fs.existsSync(path.join(sb.env.DS_OPS_JOURNALD_DIR, '90-desarrollo-seguro-ops.conf')), false);
  assert.equal(sb.calls().filter((c) => c.startsWith('systemctl')).length, 0);
});

test('journald: apply sin confirmación se rechaza (rc 2) y no escribe', () => {
  const sb = makeSandbox();
  const r = run(journaldScript, ['apply'], sb.env);
  assert.equal(r.rc, 2, r.out);
  assert.match(r.out, /reason=confirmation_missing/);
  assert.equal(fs.existsSync(path.join(sb.env.DS_OPS_JOURNALD_DIR, '90-desarrollo-seguro-ops.conf')), false);
});

test('journald: apply con confirmación instala el drop-in idéntico a la plantilla y reinicia journald', () => {
  const sb = makeSandbox();
  const r = run(journaldScript, ['apply'], { ...sb.env, DS_OPS_CONFIRM: 'APLICAR-JOURNALD' });
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /ops_journald=applied/);
  const dropin = path.join(sb.env.DS_OPS_JOURNALD_DIR, '90-desarrollo-seguro-ops.conf');
  assert.equal(fs.readFileSync(dropin, 'utf8'), fs.readFileSync(journaldTemplate, 'utf8'));
  assert.ok(sb.calls().includes('systemctl restart systemd-journald'), sb.calls().join('\n'));
});

test('journald: apply repetido es idempotente (unchanged, sin reinicio)', () => {
  const sb = makeSandbox();
  const env = { ...sb.env, DS_OPS_CONFIRM: 'APLICAR-JOURNALD' };
  run(journaldScript, ['apply'], env);
  const before = sb.calls().filter((c) => c.includes('restart')).length;
  const r = run(journaldScript, ['apply'], env);
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /ops_journald=unchanged/);
  assert.equal(sb.calls().filter((c) => c.includes('restart')).length, before);
});

test('journald: rollback retira el drop-in propio y restaura el anterior si existía', () => {
  const sb = makeSandbox();
  const dropin = path.join(sb.env.DS_OPS_JOURNALD_DIR, '90-desarrollo-seguro-ops.conf');
  fs.mkdirSync(sb.env.DS_OPS_JOURNALD_DIR);
  fs.writeFileSync(dropin, '[Journal]\nSystemMaxUse=200M\n');
  const env = { ...sb.env, DS_OPS_CONFIRM: 'APLICAR-JOURNALD' };
  assert.equal(run(journaldScript, ['apply'], env).rc, 0);
  const rb = run(journaldScript, ['rollback'], { ...sb.env, DS_OPS_CONFIRM: 'REVERTIR-JOURNALD' });
  assert.equal(rb.rc, 0, rb.out);
  assert.match(rb.out, /ops_journald=rolled_back/);
  assert.equal(fs.readFileSync(dropin, 'utf8'), '[Journal]\nSystemMaxUse=200M\n');
});

test('journald: rollback sin instalación previa elimina el drop-in y no deja restos', () => {
  const sb = makeSandbox();
  const env = { ...sb.env, DS_OPS_CONFIRM: 'APLICAR-JOURNALD' };
  run(journaldScript, ['apply'], env);
  const rb = run(journaldScript, ['rollback'], { ...sb.env, DS_OPS_CONFIRM: 'REVERTIR-JOURNALD' });
  assert.equal(rb.rc, 0, rb.out);
  assert.equal(fs.existsSync(path.join(sb.env.DS_OPS_JOURNALD_DIR, '90-desarrollo-seguro-ops.conf')), false);
});

// ---------------------------------------------------------------- backup verificado

// Única excepción a «no borra volúmenes»: el contenedor temporal propio se borra con su volumen anónimo.
const isOwnRestoreRemoval = (call) => /^docker rm --force --volumes ds-ops-restore-\S+$/.test(call);

test('backup: dump, restauración de prueba en contenedor temporal y manifest verificado (modo 600, sin secretos)', () => {
  const sb = makeSandbox();
  const r = run(backupScript, ['backup'], { ...sb.env, DS_OPS_DB_CID: 'aaa111', DS_OPS_DB_NAME: 'postgres', DS_OPS_DB_USER: 'ds_bootstrap', DS_OPS_DB_IMAGE: 'desarrolloseguro-postgres:local', DS_OPS_RESTORE_TIMEOUT_S: '3' });
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /backup_verify=verified/);
  const manifests = fs.readdirSync(sb.env.DS_OPS_BACKUP_DIR).filter((f) => f.endsWith('.manifest'));
  assert.equal(manifests.length, 1);
  const mpath = path.join(sb.env.DS_OPS_BACKUP_DIR, manifests[0]);
  const text = fs.readFileSync(mpath, 'utf8');
  assert.match(text, /^status=verified$/m);
  assert.match(text, /^dump_sha256=[0-9a-f]{64}$/m);
  assert.doesNotMatch(text, /password|secret|PASSWORD/i);
  assert.equal((fs.statSync(mpath).mode & 0o077), 0);
  const c = sb.calls();
  assert.ok(c.some((x) => x.includes('--format=custom')), 'debe hacer pg_dump');
  assert.ok(c.some((x) => x.includes('docker_run_name=ds-ops-restore-')), 'debe usar un contenedor temporal propio');
  assert.ok(c.some((x) => x.startsWith('docker rm --force --volumes ds-ops-restore-')), 'debe retirar el contenedor temporal');
  assert.equal(c.filter((x) => !isOwnRestoreRemoval(x) && /volume|-v |system prune|image rm/.test(x)).length, 0);
});

test('backup: si los recuentos de la restauración no coinciden, falla (rc 3), no verifica y retira el temporal', () => {
  const sb = makeSandbox();
  const r = run(backupScript, ['backup'], { ...sb.env, DS_OPS_DB_CID: 'aaa111', DS_OPS_DB_NAME: 'postgres', DS_OPS_DB_USER: 'ds_bootstrap', DS_OPS_DB_IMAGE: 'desarrolloseguro-postgres:local', DS_OPS_RESTORE_TIMEOUT_S: '3', DOUBLE_COUNTS_RESTORED: 'public|users|2' });
  assert.equal(r.rc, 3, r.out);
  assert.match(r.out, /backup_verify=failed reason=counts_mismatch/);
  const manifests = fs.readdirSync(sb.env.DS_OPS_BACKUP_DIR).filter((f) => f.endsWith('.manifest'));
  for (const m of manifests) assert.doesNotMatch(fs.readFileSync(path.join(sb.env.DS_OPS_BACKUP_DIR, m), 'utf8'), /^status=verified$/m);
  assert.ok(sb.calls().some((x) => x.startsWith('docker rm --force --volumes ds-ops-restore-')));
});

test('backup: si pg_restore falla, rc 3 y no hay manifest verificado', () => {
  const sb = makeSandbox();
  const r = run(backupScript, ['backup'], { ...sb.env, DS_OPS_DB_CID: 'aaa111', DS_OPS_DB_NAME: 'postgres', DS_OPS_DB_USER: 'ds_bootstrap', DS_OPS_DB_IMAGE: 'desarrolloseguro-postgres:local', DS_OPS_RESTORE_TIMEOUT_S: '3', DOUBLE_RESTORE_RC: '1' });
  assert.equal(r.rc, 3, r.out);
  assert.match(r.out, /backup_verify=failed reason=restore_failed/);
});

// ---------------------------------------------------------------- ventana de la BD

test('ventana: plan por defecto no para, no recrea ni hace backup', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 0);
  const r = run(windowScript, ['plan'], windowEnv(sb));
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /db_window=plan/);
  const c = sb.calls();
  assert.equal(c.filter((x) => x.includes('--force-recreate') || x.includes('stop') || x.includes('docker run')).length, 0);
});

test('ventana: sin modo se comporta como plan (dry-run por defecto)', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 0);
  const r = run(windowScript, [], windowEnv(sb));
  assert.equal(r.rc, 0, r.out);
  assert.equal(sb.calls().filter((x) => x.includes('--force-recreate')).length, 0);
});

test('ventana: apply sin DS_OPS_CONFIRM se rechaza (rc 2) sin efectos', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 0);
  const r = run(windowScript, ['apply'], windowEnv(sb, { DS_OPS_CONFIRM: '' }));
  assert.equal(r.rc, 2, r.out);
  assert.match(r.out, /reason=confirmation_missing/);
  assert.equal(sb.calls().filter((x) => x.includes('--force-recreate')).length, 0);
});

test('ventana: apply fuera de la ventana UTC se rechaza (rc 4) sin efectos', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 0);
  const h = new Date().getUTCHours();
  const r = run(windowScript, ['apply'], windowEnv(sb, { DS_OPS_WINDOW_UTC: `${(h + 2) % 24}-${(h + 3) % 24}` }));
  assert.equal(r.rc, 4, r.out);
  assert.match(r.out, /reason=outside_window/);
  assert.equal(sb.calls().filter((x) => x.includes('--force-recreate')).length, 0);
});

test('ventana: si el backup verificado falla, no se recrea nada (rc 3)', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 0);
  const r = run(windowScript, ['apply'], windowEnv(sb, { DOUBLE_COUNTS_RESTORED: 'public|users|9' }));
  assert.equal(r.rc, 3, r.out);
  assert.match(r.out, /reason=backup_not_verified/);
  assert.equal(sb.calls().filter((x) => x.includes('--force-recreate')).length, 0);
});

test('ventana: apply completo hace backup verificado, recrea con el override de logs, comprueba y no borra volúmenes', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 0);
  const r = run(windowScript, ['apply'], windowEnv(sb));
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /db_window=ok/);
  assert.equal(fs.readFileSync(path.join(sb.dir, 'logcfg'), 'utf8'), APPLIED);
  const c = sb.calls();
  const recreate = c.findIndex((x) => x.includes('--force-recreate') && x.includes('db-logging'));
  const backup = c.findIndex((x) => x.includes('--format=custom'));
  assert.ok(backup >= 0 && recreate > backup, 'el backup verificado debe ir antes de recrear');
  assert.ok(fs.existsSync(path.join(sb.dir, 'migrate.marker')), 'debe ejecutar la comprobación de migraciones');
  assert.equal(c.filter((x) => !isOwnRestoreRemoval(x) && / down |volume|-v |system prune/.test(x)).length, 0);
});

test('ventana: ya aplicada es idempotente (already_applied, sin backup ni recreación)', () => {
  const sb = makeSandbox({ logcfg: APPLIED });
  writeMigrateCheck(sb, 0);
  const r = run(windowScript, ['apply'], windowEnv(sb));
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /db_window=already_applied/);
  assert.equal(sb.calls().filter((x) => x.includes('--force-recreate') || x.includes('--format=custom')).length, 0);
});

test('ventana: si la BD no queda sana tras recrear, revierte a la config base y sale con rc 5', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 0);
  const r = run(windowScript, ['apply'], windowEnv(sb, { DOUBLE_HEALTH_NEW: 'unhealthy' }));
  assert.equal(r.rc, 5, r.out);
  assert.match(r.out, /db_window=reverted/);
  const c = sb.calls().filter((x) => x.includes('--force-recreate'));
  assert.equal(c.length, 2, 'una recreación con override y otra de vuelta atrás');
  assert.ok(!c[1].includes('db-logging'), 'la vuelta atrás no usa el override');
  assert.equal(fs.readFileSync(path.join(sb.dir, 'logcfg'), 'utf8'), BASE);
});

test('ventana: si el límite de logs no queda aplicado, revierte y sale con rc 6', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 0);
  const r = run(windowScript, ['apply'], windowEnv(sb, { DOUBLE_NO_LOG_APPLY: '1' }));
  assert.equal(r.rc, 6, r.out);
  assert.match(r.out, /reason=log_rotation_not_applied/);
  assert.equal(fs.readFileSync(path.join(sb.dir, 'logcfg'), 'utf8'), BASE);
});

test('ventana: si la comprobación de migraciones falla, revierte y sale con rc 6', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 1);
  const r = run(windowScript, ['apply'], windowEnv(sb));
  assert.equal(r.rc, 6, r.out);
  assert.match(r.out, /reason=migration_check_failed/);
  assert.equal(fs.readFileSync(path.join(sb.dir, 'logcfg'), 'utf8'), BASE);
});

test('ventana: rollback explícito recrea sin el override y no restaura datos', () => {
  const sb = makeSandbox({ logcfg: APPLIED });
  writeMigrateCheck(sb, 0);
  const r = run(windowScript, ['rollback'], windowEnv(sb));
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /db_window=rollback_ok/);
  assert.equal(fs.readFileSync(path.join(sb.dir, 'logcfg'), 'utf8'), BASE);
  const c = sb.calls();
  assert.equal(c.filter((x) => x.includes('--format=custom') || x.includes(' rm ') || /volume/.test(x)).length, 0);
});

// ---------------------------------------------------------------- guardia previa al despliegue

const guardScript = path.join(here, 'db-recreate-guard.sh');
const guardEnv = (sb, extra = {}) => ({
  ...sb.env,
  DS_OPS_PROJECT: 'ds-test',
  DS_OPS_COMPOSE_FILE: path.join(sb.dir, 'compose.yaml'),
  DS_OPS_DB_SERVICE: 'development-security-database',
  ...extra,
});

test('guardia: si la configuración de la BD no cambia, sale con 0 y no recrea nada', () => {
  const sb = makeSandbox();
  const r = run(guardScript, [], guardEnv(sb, { DOUBLE_CFG_HASH_RUNNING: 'h1', DOUBLE_CFG_HASH_DESIRED: 'h1' }));
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /db_guard=ok/);
  assert.equal(sb.calls().filter((x) => x.includes('--force-recreate') || x.includes(' up ')).length, 0);
});

test('guardia: si el compose del despliegue cambiaría la BD, bloquea (rc 1) sin recrear nada', () => {
  const sb = makeSandbox();
  const r = run(guardScript, [], guardEnv(sb, { DOUBLE_CFG_HASH_RUNNING: 'h1', DOUBLE_CFG_HASH_DESIRED: 'h2' }));
  assert.equal(r.rc, 1, r.out);
  assert.match(r.out, /db_guard=blocked reason=db_config_would_recreate/);
  assert.equal(sb.calls().filter((x) => x.includes('--force-recreate') || x.includes(' up ')).length, 0);
});

test('guardia: sin contenedor de BD no hay nada que recrear (rc 0)', () => {
  const sb = makeSandbox();
  const r = run(guardScript, [], guardEnv(sb, { DOUBLE_DB_IDS: '' }));
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /db_guard=no_container/);
});

test('guardia: falta el compose del despliegue (rc 2)', () => {
  const sb = makeSandbox();
  const r = run(guardScript, [], guardEnv(sb, { DS_OPS_COMPOSE_FILE: path.join(sb.dir, 'no-existe.yaml') }));
  assert.equal(r.rc, 2, r.out);
});

test('ventana: falta una variable obligatoria (sin valor por defecto que oculte el error)', () => {
  const sb = makeSandbox();
  writeMigrateCheck(sb, 0);
  const env = windowEnv(sb);
  delete env.DS_OPS_BACKUP_DIR;
  const r = run(windowScript, ['plan'], env);
  assert.notEqual(r.rc, 0, r.out);
});
