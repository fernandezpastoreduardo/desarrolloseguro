import { spawnSync } from "node:child_process";
import { packageFilterArguments, selectPreCommitScope } from "./pre-commit-scope.mjs";

function run(command, args) {
  process.stdout.write(`pre-commit> ${command} ${args.join(" ")}\n`);
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const staged = spawnSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMRD"], {
  encoding: "utf8",
});
if (staged.status !== 0) {
  process.stderr.write("pre-commit: could not read the staged files\n");
  process.exit(1);
}

const scope = selectPreCommitScope(staged.stdout.split("\n").filter(Boolean));
if (scope.kind === "none") {
  process.stdout.write("pre-commit: documentation only; the full gate runs on pre-push and in CI.\n");
} else if (scope.kind === "full") {
  run("pnpm", ["quality:check"]);
} else {
  const filters = packageFilterArguments(scope.packages);
  process.stdout.write(`pre-commit: packages ${scope.packages.join(", ")} and their dependents.\n`);
  for (const script of ["lint", "typecheck"]) run("pnpm", [...filters, "run", script]);
  run("pnpm", [...filters, "--workspace-concurrency=1", "run", "test"]);
  run("pnpm", [...filters, "run", "build"]);
}
