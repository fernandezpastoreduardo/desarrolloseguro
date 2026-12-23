// Política de repetición aislada (git-hooks.md, reglas 23-25): solo timeouts puros, nunca aserciones.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decideIsolatedRetries, parseVitestFailures } from "./test-retry-policy.mjs";

const TIMEOUT_A = [
  " FAIL  src/a.test.ts > suite > lenta",
  "Error: Test timed out in 5000ms.",
  "",
  " Test Files  1 failed (1)",
].join("\n");

test("un fallo de timeout puro se identifica por fichero y se puede repetir", () => {
  assert.deepEqual(parseVitestFailures(TIMEOUT_A), [{ file: "src/a.test.ts", retriable: true }]);
  assert.deepEqual(decideIsolatedRetries(TIMEOUT_A), {
    retry: ["src/a.test.ts"],
    blocked: false,
    reason: "timeout puro en 1 fichero",
  });
});

test("un hook que agota el tiempo también es timeout puro", () => {
  const output = " FAIL  src/b.test.ts [ src/b.test.ts ]\nError: Hook timed out in 10000ms.\n";
  assert.deepEqual(decideIsolatedRetries(output).retry, ["src/b.test.ts"]);
});

test("la salida con códigos ANSI se interpreta igual", () => {
  const output = "\u001b[31m FAIL \u001b[39m src/a.test.ts > s\n\u001b[31mError: Test timed out in 5000ms.\u001b[39m\n";
  assert.deepEqual(decideIsolatedRetries(output).retry, ["src/a.test.ts"]);
});

test("un timeout con aserción en el mismo fichero no se repite y bloquea el gate", () => {
  const output = [
    " FAIL  src/a.test.ts > uno",
    "Error: Test timed out in 5000ms.",
    " FAIL  src/a.test.ts > dos",
    "AssertionError: expected 1 to be 2",
  ].join("\n");
  const decision = decideIsolatedRetries(output);
  assert.deepEqual(decision.retry, []);
  assert.equal(decision.blocked, true);
  assert.match(decision.reason, /src\/a\.test\.ts/u);
});

test("un timeout en un fichero y una aserción en otro no repite nada", () => {
  const output = [
    " FAIL  src/a.test.ts > lenta",
    "Error: Test timed out in 5000ms.",
    " FAIL  src/c.test.ts > falla",
    "AssertionError: expected true to be false",
  ].join("\n");
  const decision = decideIsolatedRetries(output);
  assert.deepEqual(decision.retry, []);
  assert.equal(decision.blocked, true);
});

test("un rechazo listen EPERM no se repite aunque aparezca como fallo de Vitest", () => {
  const output = " FAIL  src/srv.test.ts > servidor\nError: listen EPERM: operation not permitted 127.0.0.1:0\n";
  const decision = decideIsolatedRetries(output);
  assert.deepEqual(decision.retry, []);
  assert.equal(decision.blocked, true);
});

test("una salida sin fallos identificables no se repite", () => {
  const decision = decideIsolatedRetries("ESLint: 3 problems\n");
  assert.deepEqual(decision.retry, []);
  assert.equal(decision.blocked, true);
  assert.match(decision.reason, /sin fallos de Vitest identificables/u);
});

test("varios ficheros con timeout puro se repiten una vez cada uno, sin duplicados ni orden fijo", () => {
  const output = [
    " FAIL  src/z.test.ts > uno",
    "Error: Test timed out in 5000ms.",
    " FAIL  src/a.test.ts > dos",
    "Error: Test timed out in 5000ms.",
    " FAIL  src/a.test.ts > tres",
    "Error: Hook timed out in 5000ms.",
  ].join("\n");
  assert.deepEqual(decideIsolatedRetries(output).retry, ["src/a.test.ts", "src/z.test.ts"]);
});
