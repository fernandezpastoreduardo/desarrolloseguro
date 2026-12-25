// Prueba unitaria sin red del control previo a deploy: lista de dominios, clasificación por códigos y tabla.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { authorizedDomainsFrom, classifyRun, runControl } from "./v2-lab-control.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SEVEN = [
  "desarrolloseguro.org", "grumphya.com", "casarurallola.com", "talentoypersonas.com",
  "bigmat.es", "cubbe.es", "heraldo.es",
];

test("la lista de dominios sale de v2-lab-run.mjs y tiene exactamente los 7 autorizados", async () => {
  const source = await readFile(join(HERE, "v2-lab-run.mjs"), "utf8");
  assert.deepEqual(authorizedDomainsFrom(source), SEVEN);
});

test("sin bloque AUTHORIZED_DOMAINS la lista es vacía (el control falla después, no acepta nada)", () => {
  assert.deepEqual(authorizedDomainsFrom("const x = 1;"), []);
});

test("informe validado: outcome ready_for_persistence o incomplete sin failureCode", () => {
  assert.deepEqual(classifyRun({ outcome: "incomplete", failureCode: null }, 0),
    { validated: true, outcome: "incomplete", failureCode: null, stage: null, errorCode: null });
  assert.equal(classifyRun({ outcome: "ready_for_persistence", failureCode: null }, 0).validated, true);
});

test("report_validation_failed en assembly no es informe validado y se reporta por código", () => {
  const row = classifyRun({ outcome: "failed", failureCode: "report_validation_failed", failedStage: "assembly" }, 0);
  assert.equal(row.validated, false);
  assert.equal(row.failureCode, "report_validation_failed");
  assert.equal(row.stage, "assembly");
});

test("sin fichero de salida o con error de ejecución: no validado, con código", () => {
  assert.deepEqual(classifyRun(null, 2), { validated: false, outcome: null, failureCode: "sin_salida", stage: null, errorCode: "exit_2" });
  const err = classifyRun({ error: { name: "TypeError", code: "ERR_X", message: "secreto de página" } }, 0);
  assert.equal(err.validated, false);
  assert.equal(err.errorCode, "ERR_X");
  assert.ok(!JSON.stringify(err).includes("secreto"));
});

test("runControl ejecuta un dominio cada vez, en serie, y falla si alguno no valida", async () => {
  const calls = [];
  const runner = async (worktree, domain) => {
    calls.push(domain);
    return domain === "cubbe.es"
      ? { exitCode: 0, result: { outcome: "failed", failureCode: "report_validation_failed", stage: "assembly" } }
      : { exitCode: 0, result: { outcome: "incomplete", failureCode: null } };
  };
  const { rows, ok } = await runControl({ worktree: "/wt", outDir: "/out", domains: SEVEN, runner });
  assert.deepEqual(calls, SEVEN);
  assert.equal(rows.length, 7);
  assert.equal(ok, false);
  assert.equal(rows.filter(({ validated }) => !validated).length, 1);
});

test("runControl con los 7 validados devuelve ok", async () => {
  const runner = async () => ({ exitCode: 0, result: { outcome: "ready_for_persistence", failureCode: null } });
  const { ok } = await runControl({ worktree: "/wt", outDir: "/out", domains: SEVEN, runner });
  assert.equal(ok, true);
});
