// Guardia de espacio libre antes de construir imágenes (scripts/ops/disk-free-guard.sh).
// El doble de `df` vive solo en un directorio mktemp propio de cada prueba.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const guard = path.join(here, 'disk-free-guard.sh');
const deployScript = path.join(here, '..', 'deploy-development-security-analysis.sh');
const GIB = 1024 ** 3;

const sandboxes = [];
process.on('exit', () => {
  for (const d of sandboxes) fs.rmSync(d, { recursive: true, force: true });
});

function fakeDf(availableBytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-df-'));
  if (!dir || !dir.startsWith(os.tmpdir())) throw new Error('mktemp no devolvió un directorio propio');
  sandboxes.push(dir);
  fs.writeFileSync(
    path.join(dir, 'df'),
    `#!/usr/bin/env bash\nprintf 'Filesystem 1B-blocks Used Available Capacity Mounted on\\n/dev/fake 1000000000000 1 ${availableBytes} 1%% /\\n'\n`,
  );
  fs.chmodSync(path.join(dir, 'df'), 0o755);
  return dir;
}

function runGuard(availableBytes) {
  const dir = fakeDf(availableBytes);
  return spawnSync('bash', [guard, '/var/lib/docker'], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}` },
  });
}

test('espacio libre: con menos de 10 GB falla con mensaje claro y rc 3', () => {
  const r = runGuard(5 * GIB);
  assert.equal(r.status, 3, `${r.stdout}${r.stderr}`);
  assert.match(`${r.stdout}${r.stderr}`, /development_security_disk_free_below_10gb path=\/var\/lib\/docker free_gb=5 required_gb=10/u);
});

test('espacio libre: justo 10 GB o más pasa', () => {
  const ok = runGuard(10 * GIB);
  assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`);
  assert.match(ok.stdout, /disk_free=ok free_gb=10/u);
  const more = runGuard(12 * GIB);
  assert.equal(more.status, 0, `${more.stdout}${more.stderr}`);
});

test('despliegue: el guardia de espacio corre antes del primer docker build', () => {
  const lines = fs.readFileSync(deployScript, 'utf8').split('\n');
  const guardLine = lines.findIndex((l) => /disk-free-guard\.sh/u.test(l));
  const buildLine = lines.findIndex((l) => /^docker build\b/u.test(l));
  assert.ok(guardLine >= 0, 'el despliegue debe llamar a scripts/ops/disk-free-guard.sh');
  assert.ok(buildLine >= 0, 'el despliegue debe tener docker build');
  assert.ok(guardLine < buildLine, 'el guardia de espacio debe ir antes de construir');
});
