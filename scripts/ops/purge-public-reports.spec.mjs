// Borrado de informes V2 anteriores al lote 11: rechazos sin Docker y caducidad de la copia previa. Los ficheros viven en
// un directorio mktemp propio; el único doble de docker registra que se le llamó. El borrado real se prueba con
// purge-public-reports-lab.sh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const purgeReports = path.join(here, 'purge-public-reports-pre-lote11.sh');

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

test('argumentos que no son «nada» o «--delete N» se rechazan sin llamar a docker', () => {
  for (const args of [['--delete'], ['--delete', 'todo'], ['--delete', '-1'], ['--force'], ['3'], ['--delete', '3', 'x']]) {
    const sb = sandbox();
    const r = run(sb, purgeReports, args, DB);
    assert.equal(r.status, 2, `${args.join(' ')}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /^uso: /mu);
    assert.ok(!fs.existsSync(path.join(sb.dir, 'docker.log')));
  }
});

test('sin configuración se rechaza, sin valores por defecto', () => {
  const sb = sandbox();
  const r = run(sb, purgeReports, [], {});
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ops_config=missing var=DS_OPS_DB_NAME/u);
});

test('si la consulta falla, rc=3 y no se da ninguna cifra', () => {
  const sb = sandbox();
  const r = run(sb, purgeReports, [], DB);
  assert.equal(r.status, 3);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /reason=count_failed/u);
});

test('la copia previa caduca a los 30 días y la purga de copias no la confunde con las diarias', () => {
  const sb = sandbox();
  const backups = path.join(sb.dir, 'backups');
  fs.mkdirSync(backups);
  const now = new Date().toISOString().replace(/[-:]/gu, '').replace(/\.\d+Z$/u, 'Z');
  const touch = (name, body = 'x') => fs.writeFileSync(path.join(backups, name), body);
  for (const mark of ['20000101T000000Z', now]) {
    touch(`pre-purge-${mark}.dump.enc`);
    touch(`pre-purge-${mark}.manifest`, 'status=verified\n');
  }
  touch('db-20000102T000000Z.dump.enc');
  touch('db-20000102T000000Z.manifest', 'status=verified\n');
  const r = run(sb, path.join(here, 'db-backup-purge.sh'), [], { DS_OPS_BACKUP_DIR: backups });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(backups).sort(), [
    'db-20000102T000000Z.dump.enc', 'db-20000102T000000Z.manifest',
    `pre-purge-${now}.dump.enc`, `pre-purge-${now}.manifest`,
  ]);
  assert.match(r.stdout, /kept_latest_verified=20000102T000000Z window_removed=0 expired_prepurge=1$/mu);
});
