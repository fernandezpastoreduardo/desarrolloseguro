// Comprobación de la edad de los registros del host: el journal no se recorta antes de tiempo ni pasa de 30 días, y syslog
// no pasa de 30 días. Dobles de journalctl e id en un directorio mktemp propio; nunca lee el journal real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'log-age-check.sh');
const DAY = 86400;
const now = Math.floor(Date.now() / 1000);

const sandboxes = [];
process.on('exit', () => {
  for (const d of sandboxes) fs.rmSync(d, { recursive: true, force: true });
});

const iso = (daysAgo) => new Date((now - daysAgo * DAY) * 1000).toISOString().replace('Z', '+00:00');
const line = (daysAgo) => `${iso(daysAgo)} host proceso[1]: linea sintetica\n`;

// journalDays: edad de la entrada más antigua; usage: texto de tamaño de `journalctl --disk-usage`.
function check({ journalDays, sinceDays, usage = '300.0M', syslog = { '': 3, '.1': 10 }, uid = 0, env = {} }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-age-'));
  if (!dir || !dir.startsWith(os.tmpdir())) throw new Error('mktemp no devolvió un directorio propio');
  sandboxes.push(dir);
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const oldest = journalDays === null ? '' : `${now - Math.round(journalDays * DAY)}.000000 host kernel: linea sintetica`;
  fs.writeFileSync(path.join(bin, 'journalctl'), `#!/usr/bin/env bash
case "$*" in
  *--disk-usage*) echo "Archived and active journals take up ${usage} in the file system." ;;
  *) echo "${oldest}" ;;
esac
`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'id'), `#!/usr/bin/env bash\necho ${uid}\n`, { mode: 0o755 });
  const file = path.join(dir, 'syslog');
  for (const [suffix, days] of Object.entries(syslog)) {
    const text = typeof days === 'number' ? line(days) : days;
    fs.writeFileSync(`${file}${suffix}`, suffix.endsWith('.gz') ? gzipSync(text) : text);
  }
  const r = spawnSync('bash', [script], {
    encoding: 'utf8',
    env: {
      PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      DS_OPS_LOG_SINCE: iso(sinceDays),
      DS_OPS_SYSLOG_FILE: file,
      ...env,
    },
  });
  return { rc: r.status, out: `${r.stdout}${r.stderr}` };
}

test('dentro de los límites: informa edad, tamaño y ritmo y sale con 0', () => {
  const r = check({ journalDays: 21, sinceDays: 40, usage: '660.0M' });
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /journal_oldest_days=21 /);
  assert.match(r.out, /journal_mib=660 journal_mib_per_day=31 /);
  assert.match(r.out, /syslog_oldest_days=10/);
  assert.match(r.out, /log_age=ok/);
});

test('journal recortado antes de 20 días: falla (rc 1)', () => {
  const r = check({ journalDays: 12, sinceDays: 40, usage: '1.0G' });
  assert.equal(r.rc, 1, r.out);
  assert.match(r.out, /log_age=violation reason=journal_trimmed_early/);
});

test('recién cambiado el driver: basta con que el journal llegue hasta esa fecha', () => {
  assert.equal(check({ journalDays: 5, sinceDays: 4 }).rc, 0);
  const trimmed = check({ journalDays: 1, sinceDays: 6 });
  assert.equal(trimmed.rc, 1, trimmed.out);
  assert.match(trimmed.out, /reason=journal_trimmed_early/);
});

test('entrada del journal de más de 30 días: falla', () => {
  const r = check({ journalDays: 31, sinceDays: 60 });
  assert.equal(r.rc, 1, r.out);
  assert.match(r.out, /reason=journal_over_30_days/);
});

test('syslog: una copia rotada y comprimida de más de 30 días hace fallar', () => {
  const r = check({ journalDays: 21, sinceDays: 40, syslog: { '': 2, '.1': 9, '.2.gz': 16, '.3.gz': 33 } });
  assert.equal(r.rc, 1, r.out);
  assert.match(r.out, /reason=syslog_over_30_days/);
});

test('syslog con fecha tradicional (sin año) también se lee', () => {
  const d = new Date((now - 8 * DAY) * 1000);
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  const text = `${month} ${String(d.getUTCDate()).padStart(2, ' ')} ${d.toISOString().slice(11, 19)} host p: x\n`;
  const r = check({ journalDays: 21, sinceDays: 40, syslog: { '': text }, env: { TZ: 'UTC' } });
  assert.equal(r.rc, 0, r.out);
  assert.match(r.out, /syslog_oldest_days=8/);
});

test('lo que no se puede leer no se da por bueno', () => {
  const noJournal = check({ journalDays: null, sinceDays: 40 });
  assert.equal(noJournal.rc, 3, noJournal.out);
  assert.match(noJournal.out, /reason=journal_unreadable/);
  const badSyslog = check({ journalDays: 21, sinceDays: 40, syslog: { '': 'sin fecha\n' } });
  assert.equal(badSyslog.rc, 3, badSyslog.out);
  assert.match(badSyslog.out, /reason=syslog_unreadable/);
  const notRoot = check({ journalDays: 21, sinceDays: 40, uid: 1000 });
  assert.equal(notRoot.rc, 2, notRoot.out);
  assert.match(notRoot.out, /reason=needs_root/);
});

test('sin DS_OPS_LOG_SINCE o DS_OPS_SYSLOG_FILE se rechaza (rc 2)', () => {
  for (const name of ['DS_OPS_LOG_SINCE', 'DS_OPS_SYSLOG_FILE']) {
    const r = check({ journalDays: 21, sinceDays: 40, env: { [name]: '' } });
    assert.equal(r.rc, 2, r.out);
    assert.match(r.out, new RegExp(`var=${name}`, 'u'));
  }
});
