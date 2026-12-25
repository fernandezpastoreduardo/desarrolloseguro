// D-2: la copia de claves de auditoría en el despliegue no debe seguir un enlace simbólico que aparezca
// entre la comprobación y la copia (TOCTOU). Requiere root (la copia fija propietario root:root).
// El `install` de prueba sustituye el origen por un enlace a un fichero externo justo antes de copiar:
// el resultado debe contener la clave original, nunca el fichero enlazado.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, lstat, mkdtemp, mkdir, readFile, readlink, rm, stat, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const copyScript = join(repositoryRoot, "scripts/copy-development-security-secret.sh");
const deployScript = join(repositoryRoot, "scripts/deploy-development-security-analysis.sh");
const ORIGINAL_KEY = "-----BEGIN PRIVATE KEY-----\nCLAVE-ORIGINAL\n-----END PRIVATE KEY-----\n";
const OUTSIDE_SECRET = "FICHERO-ENLAZADO-FUERA-DEL-DIRECTORIO\n";

assert.equal(process.getuid?.(), 0, "la prueba requiere root para fijar propietario root:root");

const root = await mkdtemp(join(tmpdir(), "ds-audit-key-copy-"));
try {
  const secrets = join(root, "secrets");
  const destinationDirectory = join(root, "audit-secrets");
  const outside = join(root, "outside.txt");
  const bin = join(root, "bin");
  await mkdir(secrets, { mode: 0o700 });
  await mkdir(destinationDirectory, { mode: 0o700 });
  await mkdir(bin);
  await writeFile(outside, OUTSIDE_SECRET);
  const source = join(secrets, "audit_jwt_private.pem");
  const destination = join(destinationDirectory, "audit_jwt_private.pem");

  // Caso 1: copia normal.
  await writeFile(source, ORIGINAL_KEY, { mode: 0o600 });
  let result = spawnSync("bash", [copyScript, source, destination], { encoding: "utf8" });
  assert.equal(result.status, 0, `copia normal: ${result.stderr}`);
  assert.equal(await readFile(destination, "utf8"), ORIGINAL_KEY);
  assert.equal((await stat(destination)).mode & 0o777, 0o400, "la copia queda de solo lectura");
  assert.equal((await stat(destination)).uid, 0, "la copia pertenece a root");
  await unlink(destination);

  // Caso 2: el origen es un enlace simbólico desde el principio: se rechaza sin crear el destino.
  await unlink(source);
  await symlink(outside, source);
  result = spawnSync("bash", [copyScript, source, destination], { encoding: "utf8" });
  assert.notEqual(result.status, 0, "un origen enlazado debe rechazarse");
  await assert.rejects(lstat(destination), "no debe crearse el destino");

  // Caso 3: el enlace aparece después de la comprobación, justo antes de `install`.
  await unlink(source);
  await writeFile(source, ORIGINAL_KEY, { mode: 0o600 });
  const realInstall = "/usr/bin/install";
  await writeFile(
    join(bin, "install"),
    [
      "#!/usr/bin/env bash",
      `rm -f -- "${source}"`,
      `ln -s -- "${outside}" "${source}"`,
      `exec "${realInstall}" "$@"`,
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "install"), 0o755);
  await unlink(destination).catch(() => {});
  result = spawnSync("bash", [copyScript, source, destination], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
  });
  assert.equal(result.status, 0, `copia con cambio de origen: ${result.stderr}`);
  const copied = await readFile(destination, "utf8");
  assert.equal(copied, ORIGINAL_KEY, "el destino debe contener la clave original, no el fichero enlazado");
  assert.equal(await readlink(source), outside, "el origen sí fue sustituido (la prueba del cambio ocurrió)");

  // El despliegue invoca el auxiliar directamente: debe ser ejecutable.
  assert.ok((await stat(copyScript)).mode & 0o111, "el auxiliar debe tener permiso de ejecución");
  // Con core.filemode=false el permiso en disco no llega al commit: en un repositorio se comprueba también el índice.
  const tracked = spawnSync("git", ["-C", repositoryRoot, "ls-files", "-s", "--", "scripts/copy-development-security-secret.sh"], { encoding: "utf8" });
  if (tracked.status === 0 && tracked.stdout !== "") {
    assert.match(tracked.stdout, /^100755 /u, "el auxiliar debe estar versionado como ejecutable");
  }

  // El despliegue debe usar el auxiliar y no copiar con install por ruta.
  const deploy = await readFile(deployScript, "utf8");
  assert.match(deploy, /scripts\/copy-development-security-secret\.sh "\$DEVELOPMENT_SECURITY_SECRETS_DIR\/audit_jwt_private\.pem"/u);
  assert.match(deploy, /scripts\/copy-development-security-secret\.sh "\$DEVELOPMENT_SECURITY_SECRETS_DIR\/release_attestation_public\.pem"/u);
  assert.doesNotMatch(deploy, /install -o root -g root -m 0400 \\\n\s+"\$DEVELOPMENT_SECURITY_SECRETS_DIR/u);
  // El token de insignias no debe escribirse a través de un .tmp que sea un enlace simbólico preexistente.
  assert.match(deploy, /rm -f -- "\$BADGE_ISSUER_SECRET_TEMP"/u);
  assert.match(deploy, /\(\s*set -C;\s*openssl rand -hex 32 > "\$BADGE_ISSUER_SECRET_TEMP"\s*\)/u);

  process.stdout.write("Development Seguro audit key copy passed.\n");
} finally {
  await rm(root, { recursive: true, force: true });
}
