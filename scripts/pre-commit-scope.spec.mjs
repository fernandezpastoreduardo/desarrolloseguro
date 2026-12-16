import assert from "node:assert/strict";
import test from "node:test";
import { packageFilterArguments, selectPreCommitScope } from "./pre-commit-scope.mjs";

test("a commit that only touches documentation runs no package gate", () => {
  assert.deepEqual(selectPreCommitScope(["doc/ci-cd.md", "agentic-guidelines/desarrollo-seguro/x.md"]), {
    kind: "none",
    packages: [],
  });
});

test("package changes select those packages, ignoring accompanying documentation", () => {
  assert.deepEqual(
    selectPreCommitScope(["apps/desarrollo-seguro/worker/src/a.ts", "doc/x.md", "apps/desarrollo-seguro/api/src/b.ts"]),
    { kind: "packages", packages: ["api", "worker"] },
  );
});

test("anything outside the packages widens the scope to the full gate", () => {
  for (const file of ["scripts/x.mjs", "Dockerfile", "pnpm-lock.yaml", ".github/workflows/ci.yml", ".husky/pre-commit", "package.json"]) {
    assert.equal(selectPreCommitScope(["apps/desarrollo-seguro/core/src/a.ts", file]).kind, "full", file);
  }
});

test("package filters include dependents of each changed package", () => {
  assert.deepEqual(packageFilterArguments(["core", "web"]), [
    "--filter",
    "...{./apps/desarrollo-seguro/core}",
    "--filter",
    "...{./apps/desarrollo-seguro/web}",
  ]);
});
