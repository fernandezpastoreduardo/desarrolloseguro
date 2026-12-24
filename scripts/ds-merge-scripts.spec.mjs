// Pruebas de scripts/ds-sync-main.sh y scripts/ds-safe-merge.sh con un repositorio temporal y un `gh` falso.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const SYNC = resolve("scripts/ds-sync-main.sh");
const SAFE_MERGE = resolve("scripts/ds-safe-merge.sh");
const IDENTITY = {
  GIT_AUTHOR_NAME: "Prueba",
  GIT_AUTHOR_EMAIL: "prueba@example.invalid",
  GIT_COMMITTER_NAME: "Prueba",
  GIT_COMMITTER_EMAIL: "prueba@example.invalid",
};

// Entorno sin variables GIT_* heredadas (un hook puede fijarlas) más la identidad de prueba.
function cleanEnv(extra = {}) {
  const env = { ...process.env, ...IDENTITY, ...extra };
  for (const key of Object.keys(env)) {
    if (key.startsWith("GIT_") && !(key in IDENTITY)) delete env[key];
  }
  return env;
}

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: cleanEnv() });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

// Origen bare con un commit en main, y un clon de trabajo en main.
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "ds-merge-scripts-"));
  const origin = join(root, "origin.git");
  const work = join(root, "work");
  const seed = join(root, "seed");
  git(root, ["init", "-q", "--bare", "-b", "main", origin]);
  git(root, ["-c", "init.defaultBranch=main", "init", "-q", seed]);
  await writeFile(join(seed, "a.txt"), "uno\n");
  git(seed, ["add", "a.txt"]);
  git(seed, ["commit", "-q", "-m", "inicial"]);
  git(seed, ["push", "-q", origin, "main"]);
  git(root, ["clone", "-q", origin, work]);
  return { root, origin, work, seed };
}

async function pushNewCommitToOrigin({ seed, origin }, name) {
  await writeFile(join(seed, `${name}.txt`), `${name}\n`);
  git(seed, ["add", `${name}.txt`]);
  git(seed, ["commit", "-q", "-m", name]);
  git(seed, ["push", "-q", origin, "main"]);
}

function runSync(cwd) {
  return spawnSync("bash", [SYNC], { cwd, encoding: "utf8", env: cleanEnv() });
}

test("ds-sync-main avanza main al origen con fast-forward", async () => {
  const repo = await fixture();
  try {
    await pushNewCommitToOrigin(repo, "nuevo");
    const result = runSync(repo.work);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^SYNC_OK 0 0$/m);
    assert.equal(git(repo.work, ["rev-parse", "main"]), git(repo.work, ["rev-parse", "origin/main"]));
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});

test("ds-sync-main no toca nada con cambios sin confirmar en ficheros versionados", async () => {
  const repo = await fixture();
  try {
    await pushNewCommitToOrigin(repo, "nuevo");
    await writeFile(join(repo.work, "a.txt"), "modificado\n");
    const before = git(repo.work, ["rev-parse", "main"]);
    const result = runSync(repo.work);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /SYNC_SKIP_DIRTY/);
    assert.equal(git(repo.work, ["rev-parse", "main"]), before);
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});

test("ds-sync-main no hace nada si la rama actual no es main", async () => {
  const repo = await fixture();
  try {
    await pushNewCommitToOrigin(repo, "nuevo");
    git(repo.work, ["switch", "-q", "-c", "feature/prueba"]);
    const before = git(repo.work, ["rev-parse", "HEAD"]);
    const result = runSync(repo.work);
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), "");
    assert.equal(git(repo.work, ["rev-parse", "HEAD"]), before);
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});

test("ds-sync-main falla sin fusionar si main tiene commits locales que impiden el fast-forward", async () => {
  const repo = await fixture();
  try {
    await writeFile(join(repo.work, "local.txt"), "local\n");
    git(repo.work, ["add", "local.txt"]);
    git(repo.work, ["commit", "-q", "-m", "local"]);
    await pushNewCommitToOrigin(repo, "remoto");
    const before = git(repo.work, ["rev-parse", "main"]);
    const result = runSync(repo.work);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /SYNC_FAIL_NOT_FAST_FORWARD/);
    assert.equal(git(repo.work, ["rev-parse", "main"]), before);
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});

// gh falso: responde según los argumentos y registra cada llamada en FAKE_GH_LOG.
const FAKE_GH = `#!/bin/sh
echo "$*" >> "$FAKE_GH_LOG"
case "$*" in
  "repo view"*) echo "owner/repo" ;;
  *"--json state,baseRefName"*) printf '%s\\n' "$FAKE_PR_STATE" ;;
  *"--json state -q .state"*) printf '%s\\n' "$FAKE_FINAL_STATE" ;;
  "api repos/owner/repo/branches/main"*)
    # Desde la segunda consulta de main devuelve FAKE_MAIN_SHA_LATE si está definido (main avanzó).
    n=$(grep -c "branches/main" "$FAKE_GH_LOG")
    if [ "$n" -ge 2 ] && [ -n "\${FAKE_MAIN_SHA_LATE:-}" ]; then printf '%s\\n' "$FAKE_MAIN_SHA_LATE"; else printf '%s\\n' "$FAKE_MAIN_SHA"; fi ;;
  "api repos/owner/repo/actions/runs"*) printf '%s\\n' "$FAKE_RUN" ;;
  *"--json mergeCommit"*) printf '%s\\n' "$FAKE_MERGE_OID" ;;
  "api repos/owner/repo/commits/"*) printf '%s\\n' "$FAKE_MERGE_PARENT" ;;
  "pr merge"*) echo merged ;;
esac
exit 0
`;

async function fakeGhEnvironment(overrides) {
  const dir = await mkdtemp(join(tmpdir(), "ds-fake-gh-"));
  const bin = join(dir, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "gh"), FAKE_GH);
  await chmod(join(bin, "gh"), 0o755);
  const base = {
    FAKE_GH_LOG: join(dir, "gh.log"),
    FAKE_PR_STATE: "OPEN\tmain\tHEADSHA\tfeature/x",
    FAKE_FINAL_STATE: "MERGED",
    FAKE_MAIN_SHA: "NEWSHA",
    FAKE_RUN: "1\tcompleted\tsuccess\tNEWSHA",
    FAKE_MERGE_OID: "MERGEOID",
    FAKE_MERGE_PARENT: "NEWSHA",
    ...overrides,
  };
  return { dir, env: { PATH: `${bin}:${process.env.PATH}`, ...base } };
}

async function runSafeMerge(repo, overrides) {
  const fake = await fakeGhEnvironment(overrides);
  const result = spawnSync("bash", [SAFE_MERGE, "7"], {
    cwd: repo.work,
    encoding: "utf8",
    env: cleanEnv(fake.env),
  });
  const log = await readFile(fake.env.FAKE_GH_LOG, "utf8").catch(() => "");
  await rm(fake.dir, { recursive: true, force: true });
  return { status: result.status, stdout: result.stdout, log };
}

test("ds-safe-merge fusiona con CI verde sobre la base actual y sincroniza main", async () => {
  const repo = await fixture();
  try {
    const result = await runSafeMerge(repo, {});
    assert.equal(result.status, 0, result.stdout);
    assert.match(result.stdout, /PR 7: MERGED/);
    assert.match(result.log, /pr merge 7 --merge --match-head-commit HEADSHA/);
    assert.doesNotMatch(result.log, /pr close|pr reopen/);
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});

test("ds-safe-merge relanza CI (código 2) si la CI probó contra una base anterior de main", async () => {
  const repo = await fixture();
  try {
    const result = await runSafeMerge(repo, { FAKE_RUN: "1\tcompleted\tsuccess\tOLDSHA" });
    assert.equal(result.status, 2);
    assert.match(result.stdout, /Base obsoleta/);
    assert.match(result.log, /pr close 7/);
    assert.match(result.log, /pr reopen 7/);
    assert.doesNotMatch(result.log, /pr merge/);
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});

test("ds-safe-merge no fusiona con CI pendiente, roja o inexistente (código 3)", async () => {
  const repo = await fixture();
  try {
    for (const run of ["1\tin_progress\t\tNEWSHA", "1\tcompleted\tfailure\tNEWSHA", ""]) {
      const result = await runSafeMerge(repo, { FAKE_RUN: run });
      assert.equal(result.status, 3, `run ${JSON.stringify(run)}: ${result.stdout}`);
      assert.doesNotMatch(result.log, /pr merge/);
    }
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});

test("ds-safe-merge rechaza PR no abierto o con base distinta de main (código 4)", async () => {
  const repo = await fixture();
  try {
    const closed = await runSafeMerge(repo, { FAKE_PR_STATE: "CLOSED\tmain\tHEADSHA\tx" });
    assert.equal(closed.status, 4);
    assert.match(closed.stdout, /no está OPEN/);
    const otherBase = await runSafeMerge(repo, { FAKE_PR_STATE: "OPEN\tdevelop\tHEADSHA\tx" });
    assert.equal(otherBase.status, 4);
    assert.match(otherBase.stdout, /no main/);
    assert.doesNotMatch(otherBase.log, /pr merge/);
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});

test("ds-safe-merge no fusiona si main avanza entre la comprobación de base y la fusión (código 2)", async () => {
  const repo = await fixture();
  try {
    // La primera consulta ve NEWSHA (la CI probó contra NEWSHA); antes de fusionar main ya es LATESHA.
    const result = await runSafeMerge(repo, { FAKE_MAIN_SHA_LATE: "LATESHA" });
    assert.equal(result.status, 2, result.stdout);
    assert.match(result.stdout, /Base obsoleta/);
    assert.doesNotMatch(result.log, /pr merge/);
    assert.match(result.log, /pr close 7/);
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});

test("ds-safe-merge falla (código 5) si la fusión quedó sobre una base distinta de la comprobada", async () => {
  const repo = await fixture();
  try {
    // La fusión real tiene como primer padre otro SHA: main avanzó dentro de la ventana no cubierta por la re-verificación.
    const result = await runSafeMerge(repo, { FAKE_MERGE_PARENT: "OTHERSHA" });
    assert.equal(result.status, 5, result.stdout);
    assert.match(result.stdout, /BASE NO PROBADA/);
    assert.match(result.log, /pr merge 7/);
  } finally {
    await rm(repo.root, { recursive: true, force: true });
  }
});
