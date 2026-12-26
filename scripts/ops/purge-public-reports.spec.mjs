// Borrado de informes anteriores a V4: rechazos sin Docker y caducidad de la copia previa. Los ficheros viven en un
// directorio mktemp propio; el único doble de docker registra que se le llamó. El borrado real se prueba con
// purge-public-reports-lab.sh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const purgeReports = path.join(here, 'purge-public-reports-pre-v4.sh');

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-purge-'));
  if (!dir || !dir.startsWith(os.tmpdir())) throw new Error('mktemp no devolvió un directorio propio');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'docker'), '#!/usr/bin/env bash\necho called >> "$DOUBLE_STATE/docker.log"\nexit 1\n');
  fs.chmodSync(path.join(bin, 'docker'), 0o755);
  return { dir, bin };
}

function run(sb, script, args, env = {}) {
  return spawnSync('bash', [script, ...args], {
    encoding: 'utf8',
    env: { PATH: `${sb.bin}${path.delimiter}${process.env.PATH}`, DOUBLE_STATE: sb.dir, ...env },
  });
}

const DB = { DS_OPS_DB_CID: 'lab-cid', DS_OPS_DB_NAME: 'lab', DS_OPS_DB_USER: 'lab' };
const calledDocker = (sb) => fs.existsSync(path.join(sb.dir, 'docker.log'));

test('argumentos que no son «nada», «--delete N» o «--register fichero» se rechazan sin llamar a docker', () => {
  for (const args of [['--delete'], ['--delete', 'todo'], ['--delete', '-1'], ['--force'], ['3'], ['--delete', '3', 'x'], ['--register']]) {
    const sb = sandbox();
    const r = run(sb, purgeReports, args, DB);
    assert.equal(r.status, 2, `${args.join(' ')}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /^uso: /mu);
    assert.ok(!calledDocker(sb));
  }
});

test('sin configuración se rechaza, sin valores por defecto', () => {
  const sb = sandbox();
  const r = run(sb, purgeReports, [], {});
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ops_config=missing var=DS_OPS_DB_NAME/u);
});

test('borrar o anotar exige el registro de supresiones, antes de llamar a docker', () => {
  for (const args of [['--delete', '1'], ['--register', 'lista']]) {
    const sb = sandbox();
    const missing = run(sb, purgeReports, args, DB);
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /ops_config=missing var=DS_OPS_SUPPRESSION_REGISTRY/u);
    const absent = run(sb, purgeReports, args, { ...DB, DS_OPS_SUPPRESSION_REGISTRY: path.join(sb.dir, 'no.tsv') });
    assert.equal(absent.status, 2);
    assert.match(absent.stderr, /reason=suppression_registry_unavailable/u);
    assert.ok(!calledDocker(sb));
  }
});

test('si la consulta falla, rc=3 y no se da ninguna cifra', () => {
  const sb = sandbox();
  const r = run(sb, purgeReports, [], DB);
  assert.equal(r.status, 3);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /reason=count_failed/u);
});

test('la copia previa y su lista caducan antes de superar los 30 días, sin confundirse con las diarias', () => {
  const sb = sandbox();
  const backups = path.join(sb.dir, 'backups');
  fs.mkdirSync(backups);
  const mark = (daysAgo) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().replace(/[-:]/gu, '').replace(/\.\d+Z$/u, 'Z');
  const [now, recent, due] = [mark(0), mark(28), mark(29.5)];
  const touch = (name, body = 'x') => fs.writeFileSync(path.join(backups, name), body);
  for (const m of ['20000101T000000Z', due, recent, now]) {
    touch(`pre-purge-${m}.dump.enc`);
    touch(`pre-purge-${m}.manifest`, 'status=verified\n');
    touch(`pre-purge-${m}.ids`);
  }
  touch('pre-purge-20000103T000000Z.ids');
  touch(`db-${now}.dump.enc`);
  touch(`db-${now}.manifest`, 'status=verified\n');
  const r = run(sb, path.join(here, 'db-backup-purge.sh'), [], { DS_OPS_BACKUP_DIR: backups });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(backups).sort(), [
    `db-${now}.dump.enc`, `db-${now}.manifest`,
    ...[recent, now].flatMap((m) => [`pre-purge-${m}.dump.enc`, `pre-purge-${m}.ids`, `pre-purge-${m}.manifest`]),
  ].sort());
  assert.match(r.stdout, / window_removed=0 expired_prepurge=3$/mu);
});
