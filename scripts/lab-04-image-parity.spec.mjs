import assert from "node:assert/strict";
import test from "node:test";
import { SOURCE_TREE_LABEL, findImageParityIssues } from "./lab-04-image-parity.mjs";

const TREE = "a".repeat(40);
const OLD_TREE = "b".repeat(40);

function image(ref, tree) {
  return { ref, labels: tree === undefined ? {} : { [SOURCE_TREE_LABEL]: tree } };
}

test("la paridad pasa cuando todas las imágenes llevan el árbol de código actual y el árbol está limpio", () => {
  const issues = findImageParityIssues({
    expectedTree: TREE,
    dirty: false,
    images: [image("desarrolloseguro-api:x", TREE), image("desarrolloseguro-worker:x", TREE)],
  });
  assert.deepEqual(issues, []);
});

test("falla con missing_label cuando una imagen no lleva la etiqueta de árbol (imagen construida a mano)", () => {
  const issues = findImageParityIssues({
    expectedTree: TREE,
    dirty: false,
    images: [image("desarrolloseguro-worker:local-http1")],
  });
  assert.deepEqual(issues, [{ ref: "desarrolloseguro-worker:local-http1", code: "missing_label" }]);
});

test("falla con tree_mismatch cuando la imagen se construyó de otro código", () => {
  const issues = findImageParityIssues({
    expectedTree: TREE,
    dirty: false,
    images: [image("desarrolloseguro-executor:local-202612231752", OLD_TREE)],
  });
  assert.deepEqual(issues, [
    { ref: "desarrolloseguro-executor:local-202612231752", code: "tree_mismatch", expected: TREE, actual: OLD_TREE },
  ]);
});

test("falla con dirty_source si hay cambios sin commitear en apps/desarrollo-seguro aunque la etiqueta coincida", () => {
  const issues = findImageParityIssues({
    expectedTree: TREE,
    dirty: true,
    images: [image("desarrolloseguro-api:x", TREE)],
  });
  assert.deepEqual(issues, [{ ref: "<source>", code: "dirty_source" }]);
});

test("rechaza un árbol esperado vacío o mal formado (sin valor por defecto que esconda el error)", () => {
  assert.throws(() => findImageParityIssues({ expectedTree: "", dirty: false, images: [] }), /expected_tree_invalid/u);
  assert.throws(() => findImageParityIssues({ expectedTree: "xyz", dirty: false, images: [] }), /expected_tree_invalid/u);
});
