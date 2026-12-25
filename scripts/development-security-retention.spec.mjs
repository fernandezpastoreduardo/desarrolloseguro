import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Pruebas con releases sintéticas y docker/df simulados. Nunca se ejecuta docker real.
const SCRIPT = fileURLToPath(new URL("./development-security-retention.sh", import.meta.url));
const DEPLOY = fileURLToPath(new URL("./deploy-development-security-analysis.sh", import.meta.url));
const NOW = Math.floor(Date.now() / 1000);
const DAY = 86400;

const FAKE_DOCKER = `#!/usr/bin/env bash
F="$FAKE_DIR"
echo "$*" >> "$F/docker.log"
case "$1" in
  info)
    [ "\${FAKE_INFO_FAIL:-0}" = 1 ] && exit 1
    echo "$FAKE_DOCKER_ROOT"; exit 0 ;;
  ps)
    [ "\${FAKE_PS_FAIL:-0}" = 1 ] && exit 1
    [ -f "$F/containers.tsv" ] && awk '{print "c" NR}' "$F/containers.tsv"
    exit 0 ;;
  inspect)
    [ "\${FAKE_INSPECT_FAIL:-0}" = 1 ] && exit 1
    if [[ "$*" == *Mounts* ]]; then
      [ "\${FAKE_MOUNTS_FAIL:-0}" = 1 ] && exit 1
      [ -f "$F/mounts.txt" ] && cat "$F/mounts.txt"
      exit 0
    fi
    [ -f "$F/containers.tsv" ] && cat "$F/containers.tsv"
    exit 0 ;;
  image)
    if [ "$2" = ls ]; then
      [ "\${FAKE_IMAGE_LS_FAIL:-0}" = 1 ] && exit 1
      [ -f "$F/images.tsv" ] && cat "$F/images.tsv"
      exit 0
    fi
    if [ "$2" = rm ]; then
      [ "\${FAKE_RM_FAIL:-0}" = 1 ] && { echo "rm failed" >&2; exit 1; }
      exit 0
    fi
    echo "unexpected image $*" >&2; exit 99 ;;
  builder)
    if [ "$2" = prune ]; then touch "$F/builder-pruned"; exit 0; fi
    echo "unexpected builder $*" >&2; exit 99 ;;
  *) echo "unexpected docker $*" >&2; exit 99 ;;
esac
`;

const FAKE_DF = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DIR/df.log"
if [ -n "\${FAKE_DF_FAIL_PATH:-}" ] && [[ "$*" == *"$FAKE_DF_FAIL_PATH"* ]]; then exit 1; fi
if [ -f "$FAKE_DIR/builder-pruned" ]; then pct="$FAKE_DF_AFTER"; else pct="$FAKE_DF_BEFORE"; fi
echo "Filesystem 1B-blocks Used Available Capacity Mounted on"
echo "fake 1000 $((1000 - pct * 10)) $((pct * 10)) $((100 - pct))% /"
`;

function sha1Hex(text) {
  return createHash("sha1").update(text).digest("hex");
}

function releaseName(index) {
  return `gha-${sha1Hex(`release-${index}`)}.sfx${String(index).padStart(3, "0")}`;
}

function fixture({ dfBefore = 50, dfAfter = 50 } = {}) {
  const root = mkdtempSync(join(tmpdir(), "ds-retention-spec-"));
  const projectParent = join(root, "opt-ds");
  const releasesRoot = join(projectParent, "releases");
  const fakeDir = join(root, "bin");
  mkdirSync(releasesRoot, { recursive: true });
  mkdirSync(fakeDir);
  writeFileSync(join(fakeDir, "docker"), FAKE_DOCKER);
  writeFileSync(join(fakeDir, "df"), FAKE_DF);
  chmodSync(join(fakeDir, "docker"), 0o755);
  chmodSync(join(fakeDir, "df"), 0o755);
  const env = {
    ...process.env,
    PATH: `${fakeDir}:${process.env.PATH}`,
    FAKE_DIR: fakeDir,
    FAKE_DOCKER_ROOT: join(root, "docker-root"),
    FAKE_DF_BEFORE: String(dfBefore),
    FAKE_DF_AFTER: String(dfAfter),
  };
  return { root, projectParent, releasesRoot, fakeDir, env };
}

// Crea releases sintéticas; index 14 es la más reciente.
function makeReleases(fx, count) {
  const names = [];
  for (let index = 1; index <= count; index += 1) {
    const name = releaseName(index);
    const path = join(fx.releasesRoot, name);
    mkdirSync(path);
    writeFileSync(join(path, "compose.production.yaml"), "services: {}\n");
    const when = NOW - (count + 1 - index) * 3600;
    utimesSync(path, when, when);
    names.push(name);
  }
  return names;
}

function writeFixtureFile(fx, file, lines) {
  writeFileSync(join(fx.fakeDir, file), lines.map((line) => line.join("|")).join("\n") + "\n");
}

function runRetention(fx, extra = []) {
  const current = join(fx.releasesRoot, releaseName(fx.count ?? 14));
  const args = [SCRIPT, "--mode", "apply", "--releases-root", fx.releasesRoot, "--current", current, ...extra];
  return spawnSync("bash", args, { env: fx.env, encoding: "utf8" });
}

function dockerLog(fx) {
  const file = join(fx.fakeDir, "docker.log");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean) : [];
}

function dockerCreatedAt(daysAgo) {
  const date = new Date((NOW - daysAgo * DAY) * 1000);
  return `${date.toISOString().slice(0, 19).replace("T", " ")} +0000 UTC`;
}

test("conserva las 10 releases más recientes, la activa y la de rollback; borra el resto", () => {
  const fx = fixture();
  const names = makeReleases(fx, 14);
  // Activa fuera de las 10 últimas: sus contenedores (incluidos parados) la referencian.
  writeFixtureFile(fx, "containers.tsv", [
    ["sha256:0001", join(fx.releasesRoot, names[2]), "desarrollo-seguro"],
  ]);
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const kept = [names[2], ...names.slice(4)]; // índice 3 activa + índices 5..14 (10 más recientes)
  for (const name of kept) {
    assert.ok(existsSync(join(fx.releasesRoot, name)), `debe conservarse ${name}`);
  }
  for (const name of [names[0], names[1], names[3]]) {
    assert.ok(!existsSync(join(fx.releasesRoot, name)), `debe borrarse ${name}`);
  }
});

test("no toca nombres fuera de patrón, directorios ajenos ni enlaces que salen del directorio", () => {
  const fx = fixture();
  makeReleases(fx, 14);
  const outside = join(fx.root, "outside-target");
  mkdirSync(outside);
  writeFileSync(join(outside, "precioso.txt"), "x");
  const link = join(fx.releasesRoot, `gha-${sha1Hex("link")}.lnk001`);
  symlinkSync(outside, link);
  const foreign = join(fx.releasesRoot, "notas-antiguas");
  mkdirSync(foreign);
  utimesSync(foreign, NOW - 365 * DAY, NOW - 365 * DAY);
  writeFixtureFile(fx, "containers.tsv", []);
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(existsSync(join(outside, "precioso.txt")), "el destino del enlace no debe borrarse");
  assert.ok(existsSync(link), "el enlace no debe borrarse");
  assert.ok(existsSync(foreign), "un nombre fuera de patrón no debe borrarse");
});

test("rechaza una raíz de releases que no es 'releases' o un current fuera de ella (código 2, nada borrado)", () => {
  const fx = fixture();
  const names = makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  const badRoot = join(fx.projectParent, "otro");
  mkdirSync(badRoot);
  const badRootResult = spawnSync(
    "bash",
    [SCRIPT, "--mode", "apply", "--releases-root", badRoot, "--current", join(badRoot, releaseName(14))],
    { env: fx.env, encoding: "utf8" },
  );
  assert.equal(badRootResult.status, 2, badRootResult.stdout + badRootResult.stderr);
  const outsideCurrent = spawnSync(
    "bash",
    [SCRIPT, "--mode", "apply", "--releases-root", fx.releasesRoot, "--current", fx.root],
    { env: fx.env, encoding: "utf8" },
  );
  assert.equal(outsideCurrent.status, 2, outsideCurrent.stdout + outsideCurrent.stderr);
  for (const name of names) {
    assert.ok(existsSync(join(fx.releasesRoot, name)), `no debe borrarse ${name} si la ruta es inválida`);
  }
});

test("modo dry-run no borra releases, no ejecuta image rm ni builder prune", () => {
  const fx = fixture();
  const names = makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  writeFixtureFile(fx, "images.tsv", [
    ["desarrolloseguro-web", "viejo", "sha256:aaa", dockerCreatedAt(60)],
  ]);
  const current = join(fx.releasesRoot, names[13]);
  const result = spawnSync(
    "bash",
    [SCRIPT, "--mode", "dry-run", "--releases-root", fx.releasesRoot, "--current", current],
    { env: fx.env, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(existsSync(join(fx.releasesRoot, names[0])), "dry-run no borra releases");
  const log = dockerLog(fx);
  assert.ok(!log.some((line) => line.startsWith("image rm")), "dry-run no borra imágenes");
  assert.ok(!log.some((line) => line.startsWith("builder prune")), "dry-run no poda la caché");
  assert.match(result.stdout, /dry-run/u);
});

test("borra solo tags antiguos del proyecto por nombre exacto, sin uso ni revisiones conservadas", () => {
  const fx = fixture();
  const names = makeReleases(fx, 14);
  const prunedRevision = names[0].slice(4, 44);
  const keptRevision = names[13].slice(4, 44);
  writeFixtureFile(fx, "containers.tsv", [
    ["sha256:ddd", "", "desarrollo-seguro"],
    ["sha256:zzz", "/srv/grumphya", "grumphya"],
  ]);
  writeFixtureFile(fx, "images.tsv", [
    ["desarrolloseguro-web", prunedRevision, "sha256:aaa", dockerCreatedAt(60)],
    ["desarrolloseguro-web", "local", "sha256:bbb", dockerCreatedAt(60)],
    ["desarrolloseguro-worker", keptRevision, "sha256:ccc", dockerCreatedAt(60)],
    ["desarrolloseguro-api", "viejo", "sha256:ddd", dockerCreatedAt(60)],
    ["desarrolloseguro-runtime", "reciente", "sha256:eee", dockerCreatedAt(2)],
    ["grumphya-web", "viejo", "sha256:fff", dockerCreatedAt(60)],
    ["desarrolloseguro-web-extra", "viejo", "sha256:ggg", dockerCreatedAt(60)],
    ["<none>", "<none>", "sha256:hhh", dockerCreatedAt(60)],
  ]);
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const log = dockerLog(fx);
  const removals = log.filter((line) => line.startsWith("image rm"));
  assert.deepEqual(removals, [`image rm -- desarrolloseguro-web:${prunedRevision}`]);
  const pruneLines = log.filter((line) => /\bprune\b/u.test(line));
  assert.deepEqual(pruneLines, ["builder prune --force --filter until=168h"], "solo se permite builder prune");
  assert.ok(!log.some((line) => /^(system|volume|network|container)\b/u.test(line)), "sin system/volume/network/container");
  assert.ok(!log.some((line) => line.startsWith("image rm") && /(^| )(-f|--force)( |$)/u.test(line)), "image rm nunca con -f");
  assert.ok(log.includes("builder prune --force --filter until=168h"), "poda de caché con filtro de 168h");
});

test("umbral: libre menor del 10 % tras la poda aborta con código 3 y registra disco antes y después", () => {
  const fx = fixture({ dfBefore: 50, dfAfter: 8 });
  makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  const result = runRetention(fx);
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stdout, /disk_before.*free_pct=50/u);
  assert.match(result.stdout, /disk_after.*free_pct=8/u);
});

test("umbral: libre igual o mayor del 10 % tras la poda termina con código 0", () => {
  const fx = fixture({ dfBefore: 50, dfAfter: 12 });
  makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("un fallo de image rm no detiene la poda de releases y se registra como aviso", () => {
  const fx = fixture();
  const names = makeReleases(fx, 14);
  fx.env.FAKE_RM_FAIL = "1";
  writeFixtureFile(fx, "containers.tsv", []);
  writeFixtureFile(fx, "images.tsv", [
    ["desarrolloseguro-web", "viejo", "sha256:aaa", dockerCreatedAt(60)],
  ]);
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(!existsSync(join(fx.releasesRoot, names[0])), "la release antigua sí se borra");
  assert.match(result.stdout + result.stderr, /development_security_retention_warning/u);
});

test("si no se puede inventariar contenedores no se borra ni release ni tag, pero la caché sí", () => {
  const fx = fixture();
  const names = makeReleases(fx, 14);
  fx.env.FAKE_PS_FAIL = "1";
  writeFixtureFile(fx, "images.tsv", [
    ["desarrolloseguro-web", "viejo", "sha256:aaa", dockerCreatedAt(60)],
  ]);
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(existsSync(join(fx.releasesRoot, names[0])), "sin inventario no se borran releases");
  const log = dockerLog(fx);
  assert.ok(!log.some((line) => line.startsWith("image rm")), "sin inventario no se borran imágenes");
  assert.ok(log.includes("builder prune --force --filter until=168h"), "la caché sí se poda");
});

// Escenario real del VPS: no hay enlace «current»; la activa es un conjunto de releases
// (working_dir de contenedores parados o de otros proyectos, orígenes de bind mount);
// hay releases sin prefijo gha- que nunca se tocan.
test("escenario VPS: conserva working_dir de cualquier contenedor, origen de bind mount, las 10 últimas y la actual; borra el resto", () => {
  const fx = fixture();
  const names = makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", [
    // Parado y del proyecto: working_dir en la release 1.
    ["sha256:0001", join(fx.releasesRoot, names[0]), "desarrollo-seguro"],
    // En ejecución, de otro proyecto del host: working_dir en la release 2.
    ["sha256:0002", join(fx.releasesRoot, names[1]), "grumphya"],
  ]);
  // Bind mount de la base de datos desde un fichero de la release 3.
  writeFixtureFile(fx, "mounts.txt", [[join(fx.releasesRoot, names[2], "docker", "postgres-pg_hba.conf")]]);
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  for (const name of [...names.slice(0, 3), ...names.slice(4)]) {
    assert.ok(existsSync(join(fx.releasesRoot, name)), `debe conservarse ${name}`);
  }
  assert.ok(!existsSync(join(fx.releasesRoot, names[3])), "la release 4 no está en uso ni es de las 10 últimas: debe borrarse");
});

test("directorios sin prefijo gha- no se borran nunca y se listan como aviso", () => {
  const fx = fixture();
  makeReleases(fx, 14);
  const legacy = join(fx.releasesRoot, "migrate");
  mkdirSync(legacy);
  utimesSync(legacy, NOW - 900 * DAY, NOW - 900 * DAY);
  writeFixtureFile(fx, "containers.tsv", []);
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(existsSync(legacy), "un directorio sin prefijo gha- no debe borrarse");
  assert.match(result.stdout + result.stderr, /development_security_retention_warning release_unprefixed_listed migrate/u);
});

test("si no se pueden leer los mounts de algún contenedor no se borra ninguna release ni tag, pero la caché sí", () => {
  const fx = fixture();
  const names = makeReleases(fx, 14);
  fx.env.FAKE_MOUNTS_FAIL = "1";
  writeFixtureFile(fx, "containers.tsv", []);
  writeFixtureFile(fx, "images.tsv", [
    ["desarrolloseguro-web", "viejo", "sha256:aaa", dockerCreatedAt(60)],
  ]);
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(existsSync(join(fx.releasesRoot, names[0])), "sin mounts legibles no se borran releases");
  const log = dockerLog(fx);
  assert.ok(!log.some((line) => line.startsWith("image rm")), "sin mounts legibles no se borran imágenes");
  assert.ok(log.includes("builder prune --force --filter until=168h"), "la caché sí se poda");
});

test("el deploy invoca la retención antes del primer docker build, en modo apply, y el umbral es fatal", () => {
  const deploy = readFileSync(DEPLOY, "utf8");
  const call = deploy.indexOf("development-security-retention.sh");
  const firstBuild = deploy.indexOf("docker build");
  assert.ok(call > 0, "el deploy debe llamar a la retención");
  assert.ok(firstBuild > call, "la retención debe correr antes del primer docker build");
  assert.match(deploy, /development-security-retention\.sh --mode apply --releases-root \/opt\/desarrollo-seguro\/releases --current "\$PWD"/u);
  assert.match(deploy, /\(\( retention_rc == 3 \)\)/u, "el código 3 (umbral) debe abortar el deploy");
  assert.doesNotMatch(deploy, /retention_rc -eq/u, "-eq no es operador aritmético: con set -u falla con 'eq: unbound variable'");
  // El script se commitea sin bit de ejecución: el deploy debe invocarlo con bash, no por ruta.
  assert.match(deploy, /^bash scripts\/development-security-retention\.sh --mode apply /mu, "invocar con bash");
});

// Medición: el umbral solo aborta con una medida válida por debajo del 10 %.
// Una medida imposible avisa, pero no bloquea el deploy si la otra medida está sana.
test("docker info falla y df del proyecto mide 50 %: no aborta (código 0) y avisa del disco no medido", () => {
  const fx = fixture({ dfBefore: 50, dfAfter: 50 });
  makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  fx.env.FAKE_INFO_FAIL = "1";
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /development_security_retention_warning disk_unmeasured/u);
  assert.match(result.stdout, /disk_after free_pct=50 /u, "la medida disponible es la que se registra");
});

test("sin ninguna medida (docker info falla y df no da datos): avisa y no aborta (código 0)", () => {
  const fx = fixture({ dfBefore: 50, dfAfter: 50 });
  makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  fx.env.FAKE_INFO_FAIL = "1";
  fx.env.FAKE_DF_FAIL_PATH = "/";
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /development_security_retention_warning disk_unmeasured/u);
  assert.match(result.stdout, /disk_after free_pct=unknown /u);
});

test("df no mide el proyecto pero DockerRootDir mide 50 %: no aborta (código 0) y avisa", () => {
  const fx = fixture({ dfBefore: 50, dfAfter: 50 });
  makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  fx.env.FAKE_DF_FAIL_PATH = "opt-ds";
  const result = runRetention(fx);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /development_security_retention_warning disk_unmeasured/u);
});

test("docker info falla pero el proyecto mide 8 %: aborta con código 3 (la medida válida basta)", () => {
  const fx = fixture({ dfBefore: 50, dfAfter: 8 });
  makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  fx.env.FAKE_INFO_FAIL = "1";
  const result = runRetention(fx);
  assert.equal(result.status, 3, result.stdout + result.stderr);
});

test("df no mide el proyecto y DockerRootDir mide 8 %: aborta con código 3", () => {
  const fx = fixture({ dfBefore: 50, dfAfter: 8 });
  makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  fx.env.FAKE_DF_FAIL_PATH = "opt-ds";
  const result = runRetention(fx);
  assert.equal(result.status, 3, result.stdout + result.stderr);
});

// Tramo real de retención del deploy (líneas entre "retention_rc=0" y el cierre del segundo if),
// extraído del fichero y ejecutado con set -euo pipefail. El retention del worktree es un doble
// que sale con el código pedido; todo vive en un mktemp, nunca en rutas del sistema.
function runDeployRetentionBlock(retentionRc, { body, env } = {}) {
  const lines = readFileSync(DEPLOY, "utf8").split("\n");
  const start = lines.indexOf("retention_rc=0");
  assert.ok(start >= 0, "el deploy debe iniciar la retención con retention_rc=0");
  const secondIf = lines.findIndex((line, index) => index > start && line.startsWith("if (( retention_rc != 0 ))"));
  assert.ok(secondIf > start, "debe existir el segundo if de retención");
  const end = lines.findIndex((line, index) => index > secondIf && line === "fi");
  assert.ok(end > secondIf, "el segundo if debe cerrarse con fi");
  const block = lines.slice(start, end + 1).join("\n");
  const dir = mkdtempSync(join(tmpdir(), "ds-deploy-retention-"));
  assert.ok(dir.startsWith(tmpdir()), "el directorio de dobles debe estar bajo mktemp");
  mkdirSync(join(dir, "scripts"));
  writeFileSync(join(dir, "scripts", "development-security-retention.sh"), body ?? `exit ${retentionRc}\n`);
  const harness = join(dir, "harness.sh");
  writeFileSync(harness, `set -euo pipefail\n${block}\necho deploy-continues\n`);
  try {
    return spawnSync("bash", [harness], { cwd: dir, encoding: "utf8", env: env ?? process.env });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("retención rc=0 no aborta el deploy: el tramo real avanza y no hay variable sin definir", () => {
  const result = runDeployRetentionBlock(0);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /deploy-continues/u);
  assert.doesNotMatch(result.stderr, /unbound variable/u);
});

test("retención rc=3 aborta el deploy con código 3 y mensaje", () => {
  const result = runDeployRetentionBlock(3);
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stderr, /development_security_disk_threshold_failed_deploy_aborted/u);
  assert.doesNotMatch(result.stdout, /deploy-continues/u);
});

test("retención rc=1 y rc=2 avisan y el deploy continúa", () => {
  for (const code of [1, 2]) {
    const result = runDeployRetentionBlock(code);
    assert.equal(result.status, 0, `rc=${code}: ${result.stdout}${result.stderr}`);
    assert.match(result.stdout, new RegExp(`development_security_retention_failed_continuing rc=${code}`, "u"));
    assert.match(result.stdout, /deploy-continues/u);
  }
});

// LAB de la ruta de retención del deploy: tramo real del deploy + retención real del worktree con
// docker y df simulados en un mktemp y releases sintéticas. Nunca toca /opt ni el Docker del host.
function runDeployLab({ dfBefore, dfAfter }) {
  const fx = fixture({ dfBefore, dfAfter });
  const names = makeReleases(fx, 14);
  writeFixtureFile(fx, "containers.tsv", []);
  const current = join(fx.releasesRoot, names[13]);
  const wrapper = `#!/usr/bin/env bash\nexec bash ${JSON.stringify(SCRIPT)} --mode apply --releases-root ${JSON.stringify(fx.releasesRoot)} --current ${JSON.stringify(current)}\n`;
  const result = runDeployRetentionBlock(undefined, { body: wrapper, env: fx.env });
  return { fx, names, result };
}

test("LAB retención: disco sano tras la poda deja avanzar al deploy y poda la release fuera de las 10 últimas", () => {
  const { fx, names, result } = runDeployLab({ dfBefore: 50, dfAfter: 50 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /deploy-continues/u);
  assert.ok(!existsSync(join(fx.releasesRoot, names[0])), "la release más antigua debe podarse");
  assert.ok(existsSync(join(fx.releasesRoot, names[13])), "la release actual debe conservarse");
  assert.ok(dockerLog(fx).includes("builder prune --force --filter until=168h"), "la poda real corre con dobles");
});

test("LAB retención: disco por debajo del 10 % tras la poda aborta el deploy con código 3", () => {
  const { result } = runDeployLab({ dfBefore: 50, dfAfter: 8 });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stderr, /development_security_disk_threshold_failed_deploy_aborted/u);
  assert.doesNotMatch(result.stdout, /deploy-continues/u);
});
