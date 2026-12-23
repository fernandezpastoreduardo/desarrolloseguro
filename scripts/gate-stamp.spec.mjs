import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  STAMP_CLOCK_SKEW_MS,
  STAMP_MAX_AGE_MS,
  buildStamp,
  checkStamp,
  computeFingerprint,
  isGateInputPath,
  stampFileName,
  stampRefusalReason,
} from "./gate-stamp-model.mjs";
import { inspectStamp, stampDirectory, writeStamp } from "./gate-stamp-store.mjs";
import { decidePrePush, parsePushLines } from "./pre-push-decision.mjs";

const TREE = "a".repeat(40);
const OTHER_TREE = "b".repeat(40);
const NOW = 1_800_000_000_000;
const ZERO = "0".repeat(40);
const FINGERPRINT = computeFingerprint({
  nodeVersion: "v26.0.0",
  files: [{ path: "pnpm-lock.yaml", content: "lock-a" }],
});

function validStamp(overrides = {}) {
  return { ...buildStamp({ tree: TREE, fingerprint: FINGERPRINT, nodeVersion: "v26.0.0", createdAt: NOW }), ...overrides };
}

test("la huella cambia con el lockfile y distingue fichero ausente de vacío", () => {
  const base = { nodeVersion: "v26.0.0", files: [{ path: "pnpm-lock.yaml", content: "lock-a" }] };
  const changed = { nodeVersion: "v26.0.0", files: [{ path: "pnpm-lock.yaml", content: "lock-b" }] };
  assert.notEqual(computeFingerprint(base), computeFingerprint(changed));
  const absent = { nodeVersion: "v26.0.0", files: [{ path: "pnpm-lock.yaml", content: null }] };
  const empty = { nodeVersion: "v26.0.0", files: [{ path: "pnpm-lock.yaml", content: "" }] };
  assert.notEqual(computeFingerprint(absent), computeFingerprint(empty));
});

test("la huella no depende del orden de los ficheros ni de la versión de Node omitida", () => {
  const files = [
    { path: "scripts/heavy-gate.mjs", content: "x" },
    { path: "package.json", content: "y" },
  ];
  assert.equal(
    computeFingerprint({ nodeVersion: "v26.0.0", files }),
    computeFingerprint({ nodeVersion: "v26.0.0", files: [...files].reverse() }),
  );
  assert.notEqual(
    computeFingerprint({ nodeVersion: "v26.0.0", files }),
    computeFingerprint({ nodeVersion: "v27.0.0", files }),
  );
});

test("los package.json versionados y los ficheros del gate son entradas de la huella", () => {
  assert.equal(isGateInputPath("apps/desarrollo-seguro/core/package.json"), true);
  assert.equal(isGateInputPath("package.json"), true);
  assert.equal(isGateInputPath("scripts/heavy-gate.mjs"), true);
  assert.equal(isGateInputPath("doc/development.md"), false);
});

test("un sello con todos los campos coincidentes es válido", () => {
  assert.deepEqual(checkStamp(validStamp(), { tree: TREE, fingerprint: FINGERPRINT, now: NOW }), { valid: true });
});

test("un sello falta, o no es un objeto, es inválido con motivo", () => {
  assert.equal(checkStamp(null, { tree: TREE, fingerprint: FINGERPRINT, now: NOW }).valid, false);
  assert.match(checkStamp([], { tree: TREE, fingerprint: FINGERPRINT, now: NOW }).reason, /no es un objeto/u);
});

test("cada campo incorrecto invalida el sello con su motivo", () => {
  const context = { tree: TREE, fingerprint: FINGERPRINT, now: NOW };
  const cases = [
    [{ schema: 2 }, /schema/u],
    [{ gate: "lint" }, /gate distinto/u],
    [{ scope: "packages" }, /alcance distinto de full/u],
    [{ tree: OTHER_TREE }, /árbol no coincide/u],
    [{ fingerprint: "c".repeat(64) }, /huella de gate distinta/u],
    [{ createdAt: "ayer" }, /createdAt no es un número/u],
    [{ createdAt: NOW + STAMP_CLOCK_SKEW_MS + 1 }, /fecha futura/u],
    [{ createdAt: NOW - STAMP_MAX_AGE_MS - 1 }, /caducado/u],
  ];
  for (const [overrides, pattern] of cases) {
    const verdict = checkStamp(validStamp(overrides), context);
    assert.equal(verdict.valid, false, JSON.stringify(overrides));
    assert.match(verdict.reason, pattern);
  }
});

test("un sello de hace exactamente 7 días sigue siendo válido", () => {
  const stamp = validStamp({ createdAt: NOW - STAMP_MAX_AGE_MS });
  assert.equal(checkStamp(stamp, { tree: TREE, fingerprint: FINGERPRINT, now: NOW }).valid, true);
});

test("el sello solo se escribe con alcance full, índice estable, árbol limpio y git disponible", () => {
  const good = {
    scopeKind: "full",
    treeBefore: TREE,
    treeAfter: TREE,
    workingTreeClean: true,
    commonDirectory: "/repo/.git",
  };
  assert.equal(stampRefusalReason(good), null);
  assert.equal(stampRefusalReason({ ...good, scopeKind: "packages" }), null);
  assert.match(stampRefusalReason({ ...good, scopeKind: "none" }), /no se escribe sello/u);
  assert.match(stampRefusalReason({ ...good, scopeKind: "otro" }), /no se escribe sello/u);
  assert.match(stampRefusalReason({ ...good, treeAfter: OTHER_TREE }), /índice cambió/u);
  assert.match(stampRefusalReason({ ...good, workingTreeClean: false }), /cambios sin preparar/u);
  assert.match(stampRefusalReason({ ...good, commonDirectory: null }), /sin git-common-dir/u);
  assert.match(stampRefusalReason({ ...good, treeBefore: null }), /no se pudo calcular/u);
});

test("el almacén escribe atómicamente y el pre-push lee el sello del árbol y huella correctos", () => {
  const root = mkdtempSync(join(tmpdir(), "ds-stamp-store-"));
  try {
    const directory = stampDirectory(root);
    const path = writeStamp(directory, validStamp(), FINGERPRINT);
    assert.equal(path, join(directory, stampFileName({ tree: TREE, fingerprint: FINGERPRINT })));
    assert.deepEqual(readdirSync(directory), [stampFileName({ tree: TREE, fingerprint: FINGERPRINT })]);
    const stored = inspectStamp(directory, { tree: TREE, fingerprint: FINGERPRINT, now: NOW });
    assert.equal(stored.valid, true);
    assert.equal(stored.tree, TREE);
    assert.equal(stored.stamp.scope, "full");
    const missing = inspectStamp(directory, { tree: OTHER_TREE, fingerprint: FINGERPRINT, now: NOW });
    assert.equal(missing.valid, false);
    assert.match(missing.reason, /sin sello/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("un sello corrupto o cuyo contenido no coincide con su nombre se reporta como corrupto", () => {
  const root = mkdtempSync(join(tmpdir(), "ds-stamp-corrupt-"));
  try {
    const directory = stampDirectory(root);
    mkdirSync(directory, { recursive: true });
    const name = stampFileName({ tree: TREE, fingerprint: FINGERPRINT });
    writeFileSync(join(directory, name), "{no es json");
    assert.match(inspectStamp(directory, { tree: TREE, fingerprint: FINGERPRINT, now: NOW }).reason, /JSON no válido/u);
    writeFileSync(join(directory, name), JSON.stringify(validStamp({ tree: OTHER_TREE })));
    assert.match(inspectStamp(directory, { tree: TREE, fingerprint: FINGERPRINT, now: NOW }).reason, /árbol no coincide/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("el pre-push parsea las líneas de Git y omite quality:check solo con sellos válidos", () => {
  const pushes = parsePushLines(`refs/heads/a 1111 refs/heads/a 2222\n\n`);
  assert.deepEqual(pushes, [{ localRef: "refs/heads/a", localSha: "1111", remoteRef: "refs/heads/a", remoteSha: "2222" }]);
  assert.deepEqual(decidePrePush(pushes, () => ({ valid: true, tree: TREE })).runGate, false);
  assert.equal(decidePrePush(pushes, () => ({ valid: false, reason: "sin sello" })).runGate, true);
});

test("un push que solo borra refs no ejecuta quality:check", () => {
  const pushes = parsePushLines(`(delete) ${ZERO} refs/heads/old 1111\n`);
  assert.equal(decidePrePush(pushes, () => assert.fail("no debe verificar")).runGate, false);
});

test("un push con varias refs solo omite el gate si todas tienen sello válido", () => {
  const pushes = parsePushLines(`refs/heads/a 1111 refs/heads/a 0\nrefs/heads/b 2222 refs/heads/b 0\n`);
  const verdicts = { 1111: { valid: true, tree: TREE }, 2222: { valid: false, reason: "sin sello" } };
  const decision = decidePrePush(pushes, (sha) => verdicts[sha]);
  assert.equal(decision.runGate, true);
  assert.match(decision.messages.join("\n"), /refs\/heads\/b sin sello válido/u);
});

test("una ref sin commit local ejecuta el gate", () => {
  const pushes = parsePushLines(`refs/heads/a ${ZERO} refs/heads/a 1111\n`);
  assert.equal(decidePrePush(pushes, () => ({ valid: true })).runGate, true);
});
