import { spawnSync } from "node:child_process";
import { withHeavySlot } from "./heavy-gate.mjs";
import { packageFilterArguments, selectPreCommitScope } from "./pre-commit-scope.mjs";
import { captureTree, recordFullGateStamp } from "./gate-stamp-recorder.mjs";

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
  const treeBefore = captureTree(process.cwd());
  await withHeavySlot(() => run("pnpm", ["quality:check"]), { label: "pre-commit quality:check" });
  // El gate ha pasado: el sello solo se escribe si el alcance era completo y el árbol no cambió.
  const stamp = recordFullGateStamp({ cwd: process.cwd(), scopeKind: scope.kind, treeBefore });
  process.stdout.write(
    stamp.recorded
      ? `pre-commit: sello de gate escrito en ${stamp.path}\n`
      : `pre-commit: sin sello de gate (${stamp.reason}); el push ejecutará quality:check completo.\n`,
  );
} else {
  const filters = packageFilterArguments(scope.packages);
  process.stdout.write(`pre-commit: packages ${scope.packages.join(", ")} and their dependents.\n`);
  run("pnpm", [...filters, "run", "lint"]);
  await withHeavySlot(
    () => {
      run("pnpm", [...filters, "run", "typecheck"]);
      run("pnpm", [...filters, "--workspace-concurrency=1", "run", "test"]);
      run("pnpm", [...filters, "run", "build"]);
    },
    { label: "pre-commit typecheck, test y build" },
  );
}
