import assert from "node:assert/strict";
import { test } from "node:test";
import { verdictOf } from "./web-verdict.mjs";

const complete = { job: { state: "complete" }, report: { status: "complete" }, pageErrors: [] };

test("un informe completo pintado sin errores es correcto", () => {
  assert.deepEqual(verdictOf(complete), { ok: true });
});

test("un informe incompleto es un fallo aunque se pinte", () => {
  assert.deepEqual(verdictOf({ ...complete, report: { status: "incomplete" } }), { ok: false, failure: "report_incomplete" });
});

test("un trabajo incompleto es un fallo", () => {
  assert.deepEqual(verdictOf({ ...complete, job: { state: "incomplete" } }), { ok: false, failure: "job_incomplete" });
});

test("sin informe o con errores de página no hay resultado correcto", () => {
  assert.deepEqual(verdictOf({ ...complete, report: null }), { ok: false, failure: "report_missing" });
  assert.deepEqual(verdictOf({ ...complete, pageErrors: ["TypeError"] }), { ok: false, failure: "page_errors" });
});
