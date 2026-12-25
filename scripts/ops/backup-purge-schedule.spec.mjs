// Plantillas de la purga programada de copias (no se instalan desde el repo). Comprueba que apuntan al script real,
// usan la misma variable de directorio y que la guía de cifrado y programación existe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');

test('purga programada: el servicio de systemd ejecuta db-backup-purge.sh con DS_OPS_BACKUP_DIR', () => {
  const service = read('scripts/ops/ds-backup-purge.service');
  assert.match(service, /^Type=oneshot$/mu);
  assert.match(service, /^ExecStart=@DS_REPO@\/scripts\/ops\/db-backup-purge\.sh$/mu);
  assert.match(service, /^Environment=DS_OPS_BACKUP_DIR=@DS_OPS_BACKUP_DIR@$/mu);
});

test('purga programada: el temporizador es diario y lanza el servicio', () => {
  const timer = read('scripts/ops/ds-backup-purge.timer');
  assert.match(timer, /^OnCalendar=\*-\*-\* \d{2}:\d{2}:00$/mu);
  assert.match(timer, /^Persistent=true$/mu);
  assert.match(timer, /^Unit=ds-backup-purge\.service$/mu);
  assert.match(timer, /^WantedBy=timers\.target$/mu);
});

test('purga programada: la guía documenta la clave, la copia fuera del host y la instalación manual (sin instalar)', () => {
  const guide = read('agentic-guidelines/desarrollo-seguro/ops-backup-cifrado.md');
  assert.match(guide, /DS_OPS_BACKUP_KEY_FILE/u);
  assert.match(guide, /0400/u);
  assert.match(guide, /ds-backup-purge\.timer/u);
  assert.match(guide, /systemctl enable --now ds-backup-purge\.timer/u);
  assert.match(guide, /no se instala/iu);
  assert.match(guide, /openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000/u);
});
