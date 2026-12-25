// Plantillas de la copia diaria cifrada (no se instalan desde el repo): apuntan a los scripts reales, el aviso de fallo
// está enlazado y la clave y la ruta de la guía coinciden con la documentación para personas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');

test('servicio de copia: ejecuta ds-backup-run.sh, avisa si falla y no suelta privilegios de más', () => {
  const s = read('scripts/ops/ds-backup.service');
  assert.match(s, /^Type=oneshot$/mu);
  assert.match(s, /^ExecStart=@DS_REPO@\/scripts\/ops\/ds-backup-run\.sh$/mu);
  assert.match(s, /^OnFailure=ds-backup-alert\.service$/mu);
  assert.match(s, /^EnvironmentFile=\/etc\/ds-backup\/ds-backup\.env$/mu);
  assert.match(s, /^UMask=0077$/mu);
  assert.ok(fs.existsSync(path.join(here, 'ds-backup-run.sh')));
});

test('aviso de fallo: ejecuta ds-backup-alert.sh', () => {
  const s = read('scripts/ops/ds-backup-alert.service');
  assert.match(s, /^ExecStart=@DS_REPO@\/scripts\/ops\/ds-backup-alert\.sh$/mu);
  assert.ok(fs.existsSync(path.join(here, 'ds-backup-alert.sh')));
});

test('temporizador: diario, persistente y lanza el servicio de copia', () => {
  const t = read('scripts/ops/ds-backup.timer');
  assert.match(t, /^OnCalendar=\*-\*-\* \d{2}:\d{2}:00$/mu);
  assert.match(t, /^Persistent=true$/mu);
  assert.match(t, /^Unit=ds-backup\.service$/mu);
});

test('variables de ejemplo: contiene las que exige ds-backup-run.sh y no lleva ningún secreto', () => {
  const env = read('scripts/ops/ds-backup.env.example');
  for (const v of ['DS_OPS_COMPOSE_PROJECT', 'DS_OPS_DB_NAME', 'DS_OPS_DB_USER', 'DS_OPS_DB_IMAGE', 'DS_OPS_BACKUP_DIR', 'DS_OPS_BACKUP_KEY_FILE', 'DS_OPS_RESTORE_TIMEOUT_S']) {
    assert.match(env, new RegExp(`^${v}=`, 'mu'), v);
  }
  assert.doesNotMatch(env, /PASSWORD|SECRET|TOKEN/iu);
});

test('el instalador existe y es idempotente por diseño: --check, --apply y la clave sin imprimir', () => {
  const i = read('scripts/ops/install-backup.sh');
  assert.match(i, /--check/u);
  assert.match(i, /--apply/u);
  assert.match(i, /NUNCA se imprime/u);
  assert.match(i, /cambios_pendientes/u);
  assert.match(i, /nada_que_hacer/u);
});

test('la guía para personas documenta instalación, clave externa, restauración y fallos', () => {
  const g = read('doc/copias-cifradas-de-la-base-de-datos.md');
  for (const re of [/ds-backup\.timer/u, /db-backup-restore\.sh/u, /0400/u, /copia externa|fuera del servidor/iu, /clave errónea|clave equivocada/iu, /disco/iu, /db-backup-status\.sh/u, /install-backup\.sh/u]) {
    assert.match(g, re);
  }
});
