import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withHeavySlot } from "./heavy-gate.mjs";
import { packageFilterArguments, selectPreCommitScope } from "./pre-commit-scope.mjs";
import { captureTree, recordGateStamp } from "./gate-stamp-recorder.mjs";
import { RETRY_LOG_ENV, readRetryRecords } from "./test-retry-log.mjs";

function run(command, args) {
  process.stdout.write(`pre-commit> ${command} ${args.join(" ")}\n`);
  const result = spawnSync(command, args, { stdio: "inherit" });
  return result.status ?? 1;
}

// Registro temporal de repeticiones aisladas: fuera del repositorio, borrado al terminar.
function openRetryLog() {
  const directory = mkdtempSync(join(tmpdir(), "ds-gate-retry-"));
  const path = join(directory, "retry.log");
  process.env[RETRY_LOG_ENV] = path;
  return {
    read: () =>
      readRetryRecords(path).map((record) => ({ file: record.file, package: record.package, result: record.result })),
    close: () => {
      delete process.env[RETRY_LOG_ENV];
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

// Gates del alcance packages: lint fuera del semáforo; typecheck, test y build dentro de una plaza.
async function runPackagesGate(packages) {
  const filters = packageFilterArguments(packages);
  process.stdout.write(`pre-commit: packages ${packages.join(", ")} and their dependents.\n`);
  const lint = run("pnpm", [...filters, "run", "lint"]);
  if (lint !== 0) return lint;
  return withHeavySlot(
    () => {
      for (const args of [
        [...filters, "run", "typecheck"],
        [...filters, "--workspace-concurrency=1", "run", "test"],
        [...filters, "run", "build"],
      ]) {
        const status = run("pnpm", args);
        if (status !== 0) return status;
      }
      return 0;
    },
    { label: "pre-commit typecheck, test y build" },
  );
}

async function main() {
  const staged = spawnSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMRD"], {
    encoding: "utf8",
  });
  if (staged.status !== 0) {
    process.stderr.write("pre-commit: could not read the staged files\n");
    return 1;
  }

  const scope = selectPreCommitScope(staged.stdout.split("\n").filter(Boolean));
  if (scope.kind === "none") {
    process.stdout.write("pre-commit: documentation only; the full gate runs on pre-push and in CI.\n");
    return 0;
  }

  const retryLog = openRetryLog();
  try {
    // El índice se captura antes del gate: el sello solo se escribe si no cambia durante el gate.
    const treeBefore = captureTree(process.cwd());
    const status =
      scope.kind === "full"
        ? await withHeavySlot(() => run("pnpm", ["quality:check"]), { label: "pre-commit quality:check" })
        : await runPackagesGate(scope.packages);
    if (status !== 0) return status;

    const stamp = recordGateStamp({
      cwd: process.cwd(),
      scope,
      treeBefore,
      isolatedRetries: retryLog.read(),
    });
    process.stdout.write(
      stamp.recorded
        ? `pre-commit: sello de gate ${scope.kind === "full" ? "completo" : "parcial"} escrito en ${stamp.path}\n`
        : `pre-commit: sin sello de gate (${stamp.reason}); el push decidirá si ejecuta quality:check.\n`,
    );
    return 0;
  } finally {
    retryLog.close();
  }
}

process.exitCode = await main();
