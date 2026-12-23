// Sello parcial (scope packages): validez del sello y aceptación en el pre-push (git-hooks.md, reglas 21-22).
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPartialStamp, checkPartialStamp } from "./gate-stamp-model.mjs";
import { assessPartialStamp } from "./gate-stamp-partial.mjs";

const TREE = "a".repeat(40);
const FINGERPRINT = "b".repeat(64);
const NOW = 1_800_000_000_000;
const WEB_FILE = "apps/desarrollo-seguro/web/src/a.ts";
const API_FILE = "apps/desarrollo-seguro/api/src/b.ts";
const CORE_FILE = "apps/desarrollo-seguro/core/src/c.ts";
const FEATURE = "refs/heads/feat/x";

function partial(overrides = {}) {
  return buildPartialStamp({
    tree: TREE,
    fingerprint: FINGERPRINT,
    nodeVersion: "v26.13.1",
    createdAt: NOW,
    packages: ["web"],
    isolatedRetries: [],
    ...overrides,
  });
}

function verdictOf(stamp) {
  return checkPartialStamp(stamp, { tree: TREE, fingerprint: FINGERPRINT, now: NOW });
}

function assess(overrides = {}) {
  return assessPartialStamp({
    verdict: verdictOf(partial()),
    remoteRef: FEATURE,
    base: "c".repeat(40),
    diffFiles: [WEB_FILE],
    ...overrides,
  });
}

test("un sello parcial bien formado es válido y su alcance se conserva", () => {
  const verdict = verdictOf(partial());
  assert.deepEqual(verdict, { valid: true, packages: ["web"] });
});

test("un sello parcial con paquetes mal formados o desordenados es corrupto", () => {
  assert.match(verdictOf({ ...partial(), packages: [] }).reason, /packages/u);
  assert.match(verdictOf({ ...partial(), packages: ["web", "api"] }).reason, /ordenad|duplicad/u);
  assert.match(verdictOf({ ...partial(), packages: ["web", "web"] }).reason, /ordenad|duplicad/u);
  assert.match(verdictOf({ ...partial(), packages: "web" }).reason, /packages/u);
  assert.match(verdictOf({ ...partial(), packages: undefined }).reason, /packages/u);
  assert.match(verdictOf({ ...partial(), packages: ["web", 7] }).reason, /packages/u);
});

test("un sello parcial no vale como sello completo ni al revés", () => {
  assert.equal(verdictOf({ ...partial(), scope: "full" }).valid, false);
  assert.equal(verdictOf({ ...partial(), isolatedRetries: "no" }).valid, false);
  assert.match(verdictOf({ ...partial(), gate: "otro" }).reason, /gate/u);
  assert.match(verdictOf({ ...partial(), tree: "d".repeat(40) }).reason, /árbol/u);
  assert.match(verdictOf({ ...partial(), fingerprint: "e".repeat(64) }).reason, /huella/u);
  assert.match(verdictOf({ ...partial(), createdAt: NOW - 8 * 24 * 60 * 60 * 1000 }).reason, /caducado/u);
});

test("el sello parcial válido se acepta para una rama de agente con cambios de un solo paquete", () => {
  assert.deepEqual(assess(), { accepted: true, reason: "sello parcial aceptado: diff solo en web" });
});

test("las ramas main e integracion/* nunca aceptan sello parcial", () => {
  assert.equal(assess({ remoteRef: "refs/heads/main" }).accepted, false);
  assert.match(assess({ remoteRef: "refs/heads/main" }).reason, /main/u);
  const integration = assess({ remoteRef: "refs/heads/integracion/lote-ui-5" });
  assert.equal(integration.accepted, false);
  assert.match(integration.reason, /integracion/u);
});

test("sin base calculable el gate es completo", () => {
  const decision = assess({ base: null });
  assert.equal(decision.accepted, false);
  assert.match(decision.reason, /base/u);
});

test("un diff vacío o solo documental no acepta el sello parcial", () => {
  assert.equal(assess({ diffFiles: [] }).accepted, false);
  const docs = assess({ diffFiles: ["doc/development.md"] });
  assert.equal(docs.accepted, false);
  assert.match(docs.reason, /alcance none/u);
});

test("un diff con ficheros de la raíz (alcance full) no acepta el sello parcial", () => {
  const decision = assess({ diffFiles: [WEB_FILE, "scripts/otro-script.mjs"] });
  assert.equal(decision.accepted, false);
  assert.match(decision.reason, /alcance full/u);
});

test("tocar un fichero de la huella del gate, un lockfile o un package.json fuerza el gate completo", () => {
  for (const file of [
    "pnpm-lock.yaml",
    "package.json",
    "apps/desarrollo-seguro/web/package.json",
    ".husky/pre-push",
    "scripts/gate-stamp-partial.mjs",
  ]) {
    const decision = assess({ diffFiles: [WEB_FILE, file] });
    assert.equal(decision.accepted, false, file);
    assert.match(decision.reason, /huella|gate/u, file);
  }
});

test("un paquete del diff fuera del sello (también dependientes) fuerza el gate completo", () => {
  const api = assess({ diffFiles: [WEB_FILE, API_FILE] });
  assert.equal(api.accepted, false);
  assert.match(api.reason, /api/u);
  assert.equal(assess({ diffFiles: [CORE_FILE] }).accepted, false);
});

test("un sello inválido se rechaza con su propio motivo", () => {
  const decision = assess({ verdict: { valid: false, reason: "sello caducado (más de 7 días)" } });
  assert.equal(decision.accepted, false);
  assert.equal(decision.reason, "sello caducado (más de 7 días)");
});

test("el sello parcial de varios paquetes acepta un diff contenido en ellos", () => {
  const decision = assess({
    verdict: verdictOf(partial({ packages: ["api", "web"] })),
    diffFiles: [API_FILE, WEB_FILE],
  });
  assert.equal(decision.accepted, true);
});

test("buildPartialStamp incluye packages ordenados e isolatedRetries", () => {
  const stamp = buildPartialStamp({
    tree: TREE,
    fingerprint: FINGERPRINT,
    nodeVersion: "v26",
    createdAt: NOW,
    packages: ["web", "api"],
    isolatedRetries: [{ file: "src/a.test.ts", package: "web", result: "passed" }],
  });
  assert.equal(stamp.scope, "packages");
  assert.deepEqual(stamp.packages, ["api", "web"]);
  assert.equal(stamp.isolatedRetries.length, 1);
});
