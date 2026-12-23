// Envoltorio de Vitest (git-hooks.md, reglas 23-25) con un paquete temporal y un binario vitest falso.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const WRAPPER = resolve(fileURLToPath(new URL(".", import.meta.url)), "vitest-run-with-retry.mjs");

const TIMEOUT_OUTPUT = " FAIL  src/a.test.ts > lenta\nError: Test timed out in 5000ms.\n\n Test Files  1 failed (1)\n";
const ASSERT_OUTPUT = " FAIL  src/a.test.ts > falla\nAssertionError: expected 1 to be 2\n";
const MIXED_OUTPUT = [
  " FAIL  src/a.test.ts > lenta",
  "Error: Test timed out in 5000ms.",
  " FAIL  src/c.test.ts > falla",
  "AssertionError: expected true to be false",
  "",
].join("\n");

// Binario vitest falso: la ejecución completa (un solo argumento) imprime FAKE_FULL_OUTPUT y falla;
// la aislada (vitest run <fichero>) sale con ISO_EXIT. Cada invocación se anota en FAKE_LOG.
const FAKE_VITEST = `#!/bin/sh
echo "$*" >> "$FAKE_LOG"
if [ "$#" -eq 1 ]; then
  cat "$FAKE_FULL_OUTPUT"
  exit "\${FULL_EXIT:-1}"
fi
exit "\${ISO_EXIT:-0}"
`;

function packageFixture({ fullOutput, fullExit = 1, isolatedExit = 0 }) {
  const root = mkdtempSync(join(tmpdir(), "ds-vitest-retry-"));
  const pkg = join(root, "web");
  const bin = join(pkg, "node_modules", ".bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "vitest"), FAKE_VITEST);
  chmodSync(join(bin, "vitest"), 0o755);
  writeFileSync(join(root, "full-output.txt"), fullOutput);
  const env = {
    ...process.env,
    FAKE_LOG: join(root, "vitest.log"),
    FAKE_FULL_OUTPUT: join(root, "full-output.txt"),
    FULL_EXIT: String(fullExit),
    ISO_EXIT: String(isolatedExit),
    DS_GATE_RETRY_LOG: join(root, "retry.log"),
  };
  return {
    root,
    pkg,
    env,
    run: () => spawnSync("node", [WRAPPER, "run"], { cwd: pkg, env, encoding: "utf8" }),
    calls: () => (existsSync(env.FAKE_LOG) ? readFileSync(env.FAKE_LOG, "utf8").trim().split("\n") : []),
    retryRecords: () =>
      existsSync(env.DS_GATE_RETRY_LOG)
        ? readFileSync(env.DS_GATE_RETRY_LOG, "utf8").trim().split("\n").map((line) => JSON.parse(line))
        : [],
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("un timeout que pasa en aislado deja el gate en verde, lo muestra y lo registra", () => {
  const f = packageFixture({ fullOutput: TIMEOUT_OUTPUT, isolatedExit: 0 });
  try {
    const result = f.run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /repetido en aislado: src\/a\.test\.ts: pasó/u);
    assert.deepEqual(f.calls(), ["run", "run src/a.test.ts"]);
    assert.deepEqual(f.retryRecords(), [{ file: "src/a.test.ts", package: basename(f.pkg), result: "passed" }]);
  } finally {
    f.cleanup();
  }
});

test("un timeout que vuelve a fallar en aislado hace fallar el gate", () => {
  const f = packageFixture({ fullOutput: TIMEOUT_OUTPUT, isolatedExit: 1 });
  try {
    const result = f.run();
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /repetido en aislado: src\/a\.test\.ts: falló/u);
    assert.deepEqual(f.retryRecords(), []);
  } finally {
    f.cleanup();
  }
});

test("un fallo de aserción nunca se repite", () => {
  const f = packageFixture({ fullOutput: ASSERT_OUTPUT, isolatedExit: 0 });
  try {
    const result = f.run();
    assert.notEqual(result.status, 0);
    assert.deepEqual(f.calls(), ["run"]);
    assert.doesNotMatch(result.stdout, /repetido en aislado/u);
  } finally {
    f.cleanup();
  }
});

test("si hay un fallo que no es timeout en otro fichero no se repite nada", () => {
  const f = packageFixture({ fullOutput: MIXED_OUTPUT, isolatedExit: 0 });
  try {
    const result = f.run();
    assert.notEqual(result.status, 0);
    assert.deepEqual(f.calls(), ["run"]);
  } finally {
    f.cleanup();
  }
});

test("sin fallos la ejecución pasa tal cual y no repite", () => {
  const f = packageFixture({ fullOutput: " Test Files  2 passed (2)\n", fullExit: 0 });
  try {
    const result = f.run();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(f.calls(), ["run"]);
    assert.deepEqual(f.retryRecords(), []);
  } finally {
    f.cleanup();
  }
});
