// Pruebas de contrato: despliegue real de DesarrolloSeguro + ventana de la BD + guardia + purga de backups.
// Todo corre con dobles de docker en directorios mktemp propios de cada prueba. Nunca toca docker, journald,
// systemd ni /opt. El despliegue no se ejecuta entero: se ejecutan su bloque del guardia (db-gate) y sus órdenes
// `docker compose` reales contra el doble con estado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const deployScript = path.join(repo, 'scripts', 'deploy-development-security-analysis.sh');
const guardScript = path.join(here, 'db-recreate-guard.sh');
const windowScript = path.join(here, 'db-log-window.sh');
const purgeScript = path.join(here, 'db-backup-purge.sh');
const libScript = path.join(here, 'lib-ops.sh');
const overrideFile = path.join(repo, 'docker', 'log-rotation', 'compose.db-logging.yaml');
const journaldGuide = path.join(repo, 'agentic-guidelines', 'desarrollo-seguro', 'ops-journald-guia.md');
const doublesDir = path.join(here, 'test-doubles');
const DB = 'development-security-database';
const PROJECT = 'desarrollo-seguro';

const sandboxes = [];
process.on('exit', () => {
  for (const d of sandboxes) fs.rmSync(d, { recursive: true, force: true });
});

function makeSandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-contract-'));
  if (!dir || !dir.startsWith(os.tmpdir())) throw new Error('mktemp no devolvió un directorio propio');
  sandboxes.push(dir);
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.copyFileSync(path.join(doublesDir, 'docker-stateful'), path.join(bin, 'docker'));
  fs.copyFileSync(path.join(doublesDir, 'docker'), path.join(dir, 'legacy-docker'));
  fs.chmodSync(path.join(bin, 'docker'), 0o755);
  fs.chmodSync(path.join(dir, 'legacy-docker'), 0o755);
  fs.writeFileSync(path.join(dir, 'calls.log'), '');
  fs.mkdirSync(path.join(dir, 'state'));
  fs.mkdirSync(path.join(dir, 'backups'));
  fs.mkdirSync(path.join(dir, 'secrets'));
  for (const s of ['development_security_admin_password', 'development_security_database_tls.crt', 'development_security_database_tls.key']) {
    fs.writeFileSync(path.join(dir, 'secrets', s), 'synthetic-only\n');
  }
  // Proyecto simulado: fixture del compose base, scripts reales del repo y el override real.
  fs.writeFileSync(
    path.join(dir, 'compose.production.yaml'),
    `services:\n  ${DB}:\n    image: desarrolloseguro-postgres:local\n  development-security-api:\n    image: desarrolloseguro-api:local\n`,
  );
  fs.symlinkSync(path.join(repo, 'scripts'), path.join(dir, 'scripts'), 'dir');
  fs.mkdirSync(path.join(dir, 'docker', 'log-rotation'), { recursive: true });
  fs.symlinkSync(overrideFile, path.join(dir, 'docker', 'log-rotation', 'compose.db-logging.yaml'));
  const env = {
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    DOUBLE_DIR: dir,
    DOUBLE_LEGACY: path.join(dir, 'legacy-docker'),
    DS_OPS_STATE_DIR: path.join(dir, 'state-ops'),
    DS_OPS_BACKUP_DIR: path.join(dir, 'backups'),
    // Clave de prueba generada dentro del directorio mktemp de esta prueba (nunca una clave del host).
    DS_OPS_BACKUP_KEY_FILE: path.join(dir, 'keys', 'backup.key'),
  };
  const readLines = (name) => {
    const f = path.join(dir, name);
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean) : [];
  };
  return {
    dir,
    env,
    services: () => readLines('services.log'),
    events: () => readLines('db-events.log'),
    clearEvents: () => {
      for (const n of ['db-events.log', 'services.log']) fs.rmSync(path.join(dir, n), { force: true });
    },
    setDbHash: (h) => fs.writeFileSync(path.join(dir, 'state', 'db.hash'), `${h}\n`),
  };
}

// Crea la BD como lo hizo el primer despliegue: con la configuración base.
function seedDb(sb) {
  const r = spawnSync(
    path.join(sb.dir, 'bin', 'docker'),
    ['compose', '-p', PROJECT, '-f', 'compose.production.yaml', 'up', '-d', '--no-deps', DB],
    { cwd: sb.dir, env: sb.env, encoding: 'utf8' },
  );
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.deepEqual(sb.events(), ['db_created']);
}

// Órdenes del despliegue real: bloque db-gate y todas sus líneas `docker compose` (con continuaciones).
function extractDeploy() {
  const lines = fs.readFileSync(deployScript, 'utf8').split('\n');
  const readonlys = lines.filter((l) => /^readonly (PROJECT_NAME|COMPOSE_FILE|DB_LOG_OVERRIDE_FILE)=/.test(l));
  const begin = lines.indexOf('# --- db-gate:begin');
  const end = lines.indexOf('# --- db-gate:end');
  const gate = begin >= 0 && end > begin ? lines.slice(begin, end + 1) : [];
  const probeBegin = lines.indexOf('# --- journald-gate:begin');
  const probeEnd = lines.indexOf('# --- journald-gate:end');
  const probe = probeBegin >= 0 && probeEnd > probeBegin ? lines.slice(probeBegin, probeEnd + 1) : [];
  const compose = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/^\s*docker compose\b/.test(lines[i])) {
      let j = i;
      while (/\\\s*$/.test(lines[j]) && j + 1 < lines.length) j += 1;
      compose.push({ start: i, end: j, text: lines.slice(i, j + 1).join('\n') });
      i = j;
    }
  }
  return { readonlys, gate, probe, probeEnd, compose, lines };
}

// Ejecuta el bloque del guardia y las órdenes compose del despliegue, en ese orden, contra el doble.
function runDeploy(sb) {
  const d = extractDeploy();
  assert.ok(d.gate.length > 0, 'falta el bloque db-gate:begin/end en el despliegue');
  assert.ok(d.compose.length > 0, 'no hay órdenes docker compose en el despliegue');
  const script = ['set -euo pipefail', ...d.readonlys, ...d.gate, ...d.probe, ...d.compose.map((c) => c.text)].join('\n');
  return spawnSync('bash', ['-c', script], { cwd: sb.dir, env: sb.env, encoding: 'utf8' });
}

function outOf(r) {
  return `${r.stdout}${r.stderr}`;
}

function runWindow(sb) {
  const h = new Date().getUTCHours();
  return spawnSync('bash', [windowScript, 'apply'], {
    cwd: sb.dir,
    encoding: 'utf8',
    env: {
      ...sb.env,
      DS_OPS_PROJECT: PROJECT,
      DS_OPS_COMPOSE_FILE: path.join(sb.dir, 'compose.production.yaml'),
      DS_OPS_LOG_OVERRIDE_FILE: path.join(sb.dir, 'docker', 'log-rotation', 'compose.db-logging.yaml'),
      DS_OPS_DB_SERVICE: DB,
      DS_OPS_DB_NAME: 'postgres',
      DS_OPS_DB_USER: 'ds_bootstrap',
      DS_OPS_DB_IMAGE: 'desarrolloseguro-postgres:local',
      DS_OPS_WINDOW_UTC: `${h}-${h + 1}`,
      DS_OPS_CONFIRM: 'RECREAR-BD-LOGS',
      DS_OPS_HEALTH_TIMEOUT_S: '2',
      DS_OPS_RESTORE_TIMEOUT_S: '3',
      DS_OPS_DB_VOLUME: 'development-security-postgres-pg19',
      DEVELOPMENT_SECURITY_SECRETS_DIR: path.join(sb.dir, 'secrets'),
    },
  });
}

// ---------------------------------------------------------------- contrato del despliegue

test('despliegue sin ventana: el guardia pasa con modo base y el despliegue no recrea ni toca la BD', () => {
  const sb = makeSandbox();
  seedDb(sb);
  const r = runDeploy(sb);
  assert.equal(r.status, 0, outOf(r));
  assert.match(outOf(r), /db_guard=ok mode=base/);
  assert.deepEqual(sb.events(), ['db_created'], 'el despliegue no debe recrear la BD');
  assert.ok(sb.services().includes('development-security-api'), 'el despliegue sí levanta la API');
  assert.ok(!sb.services().includes(DB), 'la BD no está en las órdenes up del despliegue');
});

test('despliegue antes y después de la ventana: tras la ventana carga el override, pasa y no recrea la BD', () => {
  const sb = makeSandbox();
  seedDb(sb);
  const before = runDeploy(sb);
  assert.equal(before.status, 0, outOf(before));
  assert.match(outOf(before), /mode=base/);

  const win = runWindow(sb);
  assert.equal(win.status, 0, outOf(win));
  assert.match(outOf(win), /db_window=ok/);
  assert.deepEqual(sb.events(), ['db_created', 'db_recreated'], 'solo la ventana recrea la BD');

  sb.clearEvents();
  const after = runDeploy(sb);
  assert.equal(after.status, 0, outOf(after));
  assert.match(outOf(after), /db_guard=ok mode=log-override/);
  assert.deepEqual(sb.events(), [], 'el despliegue posterior a la ventana no recrea la BD');

  const again = runDeploy(sb);
  assert.equal(again.status, 0, outOf(again));
  assert.deepEqual(sb.events(), [], 'un segundo despliegue tampoco la recrea');
});

test('drift de la BD (creada con un compose antiguo) no bloquea un despliegue que no levanta la BD', () => {
  const sb = makeSandbox();
  seedDb(sb);
  sb.setDbHash('deadbeef');
  const r = runDeploy(sb);
  assert.equal(r.status, 0, outOf(r));
  assert.match(outOf(r), /db_guard=blocked/);
  assert.match(outOf(r), /db_guard_drift_not_targeted/);
  assert.ok(sb.services().includes('development-security-api'), 'el despliegue sigue su curso');
  assert.deepEqual(sb.events(), ['db_created'], 'no debe recrearse la BD');
});

test('guardia: si la BD tiene una configuración que no reproduce el conjunto de ficheros, bloquea (solo lectura)', () => {
  const sb = makeSandbox();
  seedDb(sb);
  sb.setDbHash('deadbeef');
  const r = spawnSync('bash', [guardScript], {
    cwd: sb.dir,
    encoding: 'utf8',
    env: {
      ...sb.env,
      DS_OPS_PROJECT: PROJECT,
      DS_OPS_COMPOSE_FILE: path.join(sb.dir, 'compose.production.yaml'),
      DS_OPS_LOG_OVERRIDE_FILE: path.join(sb.dir, 'docker', 'log-rotation', 'compose.db-logging.yaml'),
      DS_OPS_DB_SERVICE: DB,
    },
  });
  assert.equal(r.status, 1, outOf(r));
  assert.match(outOf(r), /db_guard=blocked reason=db_config_would_recreate mode=base/);
  assert.deepEqual(sb.events(), ['db_created'], 'el guardia no recrea nada');
});

test('despliegue: ninguna orden compose del despliegue nombra la BD (por eso el drift no lo bloquea)', () => {
  const d = extractDeploy();
  for (const c of d.compose) {
    assert.doesNotMatch(c.text, new RegExp(`\\s${DB}\\b`, 'u'), `la BD aparece en: ${c.text.split('\n')[0]}`);
  }
});

test('sin contenedor de BD, el despliegue no crea la BD (no figura en sus órdenes up)', () => {
  const sb = makeSandbox();
  const r = runDeploy(sb);
  assert.equal(r.status, 0, outOf(r));
  assert.match(outOf(r), /db_guard=no_container mode=base/);
  assert.deepEqual(sb.events(), []);
});

test('despliegue: el bloque db-gate va antes de la primera orden docker compose que levanta servicios', () => {
  const d = extractDeploy();
  const gateEnd = d.lines.indexOf('# --- db-gate:end');
  assert.ok(gateEnd >= 0, 'falta el bloque db-gate:end');
  assert.match(d.gate.join('\n'), /db-recreate-guard\.sh/u, 'el bloque debe llamar al guardia');
  const firstUp = d.compose.find((c) => /\sup\s/.test(c.text));
  assert.ok(firstUp, 'el despliegue debe tener órdenes up');
  assert.ok(gateEnd < firstUp.start, 'el guardia debe ejecutarse antes de cualquier up');
});

test('despliegue: todas las órdenes docker compose cargan DB_LOG_ARGS (el override solo cuando el guardia lo indica)', () => {
  const d = extractDeploy();
  assert.ok(d.compose.length > 0);
  for (const c of d.compose) {
    assert.match(c.text, /\$\{DB_LOG_ARGS\[@\]\+"\$\{DB_LOG_ARGS\[@\]\}"\}/u, `sin DB_LOG_ARGS: ${c.text.split('\n')[0]}`);
  }
});

// ---------------------------------------------------------------- journald antes de recrear

test('despliegue: si Docker no puede arrancar un contenedor con journald, sale con 3 sin migrar ni levantar nada', () => {
  const sb = makeSandbox();
  seedDb(sb);
  sb.env.DOUBLE_JOURNALD_RC = '125';
  const r = runDeploy(sb);
  assert.equal(r.status, 3, outOf(r));
  assert.match(outOf(r), /development_security_journald_unavailable_deploy_aborted/);
  assert.deepEqual(sb.services(), []);
});

test('despliegue: la sonda de journald va después de construir su imagen y antes de cualquier run o up', () => {
  const d = extractDeploy();
  assert.ok(d.probe.length > 0, 'falta el bloque journald-gate');
  assert.match(d.probe.join('\n'), /docker run --rm[^\n]*--log-driver journald/u);
  const built = d.lines.findIndex((l) => l.startsWith('docker build --tag desarrolloseguro-egress-broker:local'));
  assert.ok(built >= 0 && built < d.lines.indexOf('# --- journald-gate:begin'), 'la imagen de la sonda ya está construida');
  const first = d.compose.find((c) => /\s(run|up)\s/u.test(c.text));
  assert.ok(d.probeEnd < first.start);
});

// ---------------------------------------------------------------- guardia: modo por marcador

test('guardia: con marcador v1 usa base + override y compara con ese mismo conjunto de ficheros', () => {
  const sb = makeSandbox();
  seedDb(sb);
  runWindow(sb);
  const r = spawnSync('bash', [guardScript], {
    cwd: sb.dir,
    encoding: 'utf8',
    env: {
      ...sb.env,
      DS_OPS_PROJECT: PROJECT,
      DS_OPS_COMPOSE_FILE: path.join(sb.dir, 'compose.production.yaml'),
      DS_OPS_LOG_OVERRIDE_FILE: path.join(sb.dir, 'docker', 'log-rotation', 'compose.db-logging.yaml'),
      DS_OPS_DB_SERVICE: DB,
    },
  });
  assert.equal(r.status, 0, outOf(r));
  assert.match(outOf(r), /db_guard=ok mode=log-override/);
});

// ---------------------------------------------------------------- purga de backups

function writeBackup(dir, daysAgo, status) {
  const ts = new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
  fs.writeFileSync(path.join(dir, `db-${ts}.dump`), 'PGDUMP-FAKE\n');
  fs.writeFileSync(path.join(dir, `db-${ts}.manifest`), `status=${status}\n`);
  return ts;
}

function runPurge(sb) {
  return spawnSync('bash', [purgeScript], { cwd: sb.dir, encoding: 'utf8', env: sb.env });
}

test('purga: borra lo más antiguo que el plazo salvo la copia verificada más reciente; no toca otros ficheros', () => {
  const sb = makeSandbox();
  const dir = sb.env.DS_OPS_BACKUP_DIR;
  const oldVerified = writeBackup(dir, 40, 'verified');
  const oldFailed = writeBackup(dir, 35, 'failed');
  const newVerified = writeBackup(dir, 2, 'verified');
  const newFailed = writeBackup(dir, 1, 'failed');
  fs.writeFileSync(path.join(dir, 'notas.txt'), 'no tocar\n');
  const r = runPurge(sb);
  assert.equal(r.status, 0, outOf(r));
  assert.match(outOf(r), /backup_purge=ok removed=2 kept=2 retention_days=30/);
  const names = fs.readdirSync(dir).sort();
  assert.ok(!names.some((n) => n.includes(oldVerified)), 'la verificada de 40 días debe borrarse');
  assert.ok(!names.some((n) => n.includes(oldFailed)), 'la fallida de 35 días debe borrarse');
  assert.ok(names.includes(`db-${newVerified}.dump`) && names.includes(`db-${newVerified}.manifest`));
  assert.ok(names.includes(`db-${newFailed}.dump`) && names.includes(`db-${newFailed}.manifest`));
  assert.ok(names.includes('notas.txt'));
});

// Decisión del usuario (2026-12-25): dentro del plazo se conservan todas las copias, también las sustituidas.
test('purga: una copia verificada sustituida por otra verificada se conserva mientras esté dentro del plazo', () => {
  const sb = makeSandbox();
  const dir = sb.env.DS_OPS_BACKUP_DIR;
  const replaced = writeBackup(dir, 2, 'verified');
  const current = writeBackup(dir, 1, 'verified');
  const r = runPurge(sb);
  assert.equal(r.status, 0, outOf(r));
  assert.match(outOf(r), /backup_purge=ok removed=0 kept=2 retention_days=30 kept_latest_verified=/);
  const names = fs.readdirSync(dir);
  assert.ok(names.includes(`db-${replaced}.dump`), 'la verificada sustituida se conserva dentro del plazo');
  assert.ok(names.includes(`db-${current}.dump`) && names.includes(`db-${current}.manifest`));
});

test('purga: borra también las copias cifradas (db-*.dump.enc) con su manifiesto, y deja la verificada más reciente', () => {
  const sb = makeSandbox();
  const dir = sb.env.DS_OPS_BACKUP_DIR;
  const writeEncrypted = (daysAgo, status) => {
    const ts = new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
    fs.writeFileSync(path.join(dir, `db-${ts}.dump.enc`), 'Salted__CIFRADO-FAKE\n');
    fs.writeFileSync(path.join(dir, `db-${ts}.manifest`), `status=${status}\ndump_file=db-${ts}.dump.enc\n`);
    return ts;
  };
  const oldEnc = writeEncrypted(40, 'verified');
  const newEnc = writeEncrypted(2, 'verified');
  const r = runPurge(sb);
  assert.equal(r.status, 0, outOf(r));
  assert.match(outOf(r), /backup_purge=ok removed=1 kept=1 retention_days=30 kept_latest_verified=/u);
  const names = fs.readdirSync(dir);
  assert.ok(!names.some((n) => n.includes(oldEnc)), 'el cifrado de 40 días y su manifiesto deben borrarse');
  assert.ok(names.includes(`db-${newEnc}.dump.enc`) && names.includes(`db-${newEnc}.manifest`));
});

test('purga: si la única copia verificada es más antigua que el plazo, se conserva y se dice', () => {
  const sb = makeSandbox();
  const dir = sb.env.DS_OPS_BACKUP_DIR;
  const onlyVerified = writeBackup(dir, 40, 'verified');
  const r = runPurge(sb);
  assert.equal(r.status, 0, outOf(r));
  assert.match(outOf(r), new RegExp(`kept_latest_verified=${onlyVerified}`));
  assert.ok(fs.existsSync(path.join(dir, `db-${onlyVerified}.dump`)));
});

test('purga: plazo en una sola constante (lib-ops.sh) y sin literales 30 en los scripts de backup', () => {
  const lib = fs.readFileSync(libScript, 'utf8');
  const defs = lib.match(/OPS_BACKUP_RETENTION_DAYS=\d+/gu) ?? [];
  assert.deepEqual(defs, ['OPS_BACKUP_RETENTION_DAYS=30'], 'la constante debe definirse una sola vez con 30 días');
  for (const f of [purgeScript, path.join(here, 'db-backup-verify.sh')]) {
    const text = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /(^|[^0-9])30([^0-9]|$)/mu, `${path.basename(f)} no debe repetir el plazo`);
  }
});

// ---------------------------------------------------------------- guía de journald

test('journald: la guía dice qué se pierde al reiniciar o vaciar y cómo volver atrás', () => {
  assert.ok(fs.existsSync(journaldGuide), 'falta agentic-guidelines/desarrollo-seguro/ops-journald-guia.md');
  const t = fs.readFileSync(journaldGuide, 'utf8');
  assert.match(t, /reinici/iu, 'debe explicar el reinicio de journald');
  assert.match(t, /vaci|vacuum/iu, 'debe explicar el vaciado del journal');
  assert.match(t, /se pierde|pérdida|perder/iu, 'debe decir qué se pierde');
  assert.match(t, /REVERTIR-JOURNALD/u, 'debe dar el comando de vuelta atrás');
  assert.match(t, /SystemMaxUse=1G/u);
  assert.match(t, /MaxRetentionSec=21d/u);
});
