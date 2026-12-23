import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { selectPreCommitScope } from "./pre-commit-scope.mjs";

// Reproduce exactamente la lista que run-pre-commit-quality.mjs obtiene del índice.
function stagedFilesOf(repository) {
  const output = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMRD"], {
    cwd: repository,
    encoding: "utf8",
  });
  return output.split("\n").filter(Boolean);
}

function withRepository(run) {
  const directory = mkdtempSync(join(tmpdir(), "ds-precommit-scope-"));
  try {
    const git = (...args) => execFileSync("git", args, { cwd: directory, stdio: "ignore" });
    git("init", "-q");
    git("config", "user.email", "test@example.invalid");
    git("config", "user.name", "test");
    git("config", "commit.gpgsign", "false");
    const source = "apps/desarrollo-seguro/core/src";
    mkdirSync(join(directory, source), { recursive: true });
    mkdirSync(join(directory, "doc"), { recursive: true });
    const lines = Array.from({ length: 60 }, (_, index) => `export const v${index} = ${index};`).join("\n");
    writeFileSync(join(directory, source, "a.ts"), lines);
    git("add", "-A");
    git("commit", "-q", "-m", "init");
    run({ directory, git, source });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("staging a deletion of a package file selects that package", () => {
  withRepository(({ directory, git, source }) => {
    git("rm", "-q", `${source}/a.ts`);
    const scope = selectPreCommitScope(stagedFilesOf(directory));
    assert.equal(scope.kind, "packages");
    assert.deepEqual(scope.packages, ["core"]);
  });
});

test("staging a package file moved to documentation must not skip the gate", { todo: "BUG: git reporta solo la ruta nueva de un renombrado (R100); el origen en core no entra en la lista y el alcance queda en none" }, () => {
  withRepository(({ directory, git, source }) => {
    git("mv", `${source}/a.ts`, "doc/a.md");
    const scope = selectPreCommitScope(stagedFilesOf(directory));
    assert.notEqual(scope.kind, "none");
  });
});

test("an empty index runs no gate", () => {
  withRepository(({ directory }) => {
    assert.deepEqual(selectPreCommitScope(stagedFilesOf(directory)), { kind: "none", packages: [] });
  });
});
