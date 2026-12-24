#!/usr/bin/env node
// Paridad de imágenes del laboratorio LAB-04 (norma 24): las imágenes deben construirse del código actual del árbol.
// Cada imagen de desarrollo seguro lleva la etiqueta com.desarrolloseguro.source-tree = árbol git de apps/desarrollo-seguro
// (scripts/build-production-images.sh). El laboratorio falla antes de crear recursos si falta, no coincide o el árbol
// de origen tiene cambios sin commitear.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SOURCE_TREE_LABEL = "com.desarrolloseguro.source-tree";
export const SOURCE_PATH = "apps/desarrollo-seguro";
const TREE_PATTERN = /^[0-9a-f]{40}$/u;

/**
 * Función pura. Devuelve la lista de incumplimientos (vacía si todo coincide).
 * @param {{ expectedTree: string, dirty: boolean, images: Array<{ ref: string, labels: Record<string, string> }> }} input
 */
export function findImageParityIssues({ expectedTree, dirty, images }) {
  if (typeof expectedTree !== "string" || !TREE_PATTERN.test(expectedTree)) {
    throw new Error("expected_tree_invalid");
  }
  const issues = [];
  if (dirty) issues.push({ ref: "<source>", code: "dirty_source" });
  for (const { ref, labels } of images) {
    const actual = labels?.[SOURCE_TREE_LABEL];
    if (actual === undefined || actual === "" || actual === "<no value>") {
      issues.push({ ref, code: "missing_label" });
    } else if (actual !== expectedTree) {
      issues.push({ ref, code: "tree_mismatch", expected: expectedTree, actual });
    }
  }
  return issues;
}

function git(root, args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
}

function inspectLabels(ref) {
  // Plantilla de Go: un valor vacío o ausente se devuelve como "<no value>".
  const raw = execFileSync("docker", [
    "image", "inspect", "--format", `{{ index .Config.Labels "${SOURCE_TREE_LABEL}" }}`, ref,
  ], { encoding: "utf8" }).trim();
  return { [SOURCE_TREE_LABEL]: raw };
}

/** Uso: node lab-04-image-parity.mjs <raíz-del-repo> <imagen>... Sale con código 1 y lista los incumplimientos. */
function main(argv) {
  const [root, ...refs] = argv;
  if (!root || refs.length === 0) throw new Error("uso: lab-04-image-parity.mjs <raiz> <imagen>...");
  const expectedTree = git(root, ["rev-parse", `HEAD:${SOURCE_PATH}`]);
  const dirty = git(root, ["status", "--porcelain", "--", SOURCE_PATH]) !== "";
  const images = refs.map((ref) => ({ ref, labels: inspectLabels(ref) }));
  const issues = findImageParityIssues({ expectedTree, dirty, images });
  if (issues.length > 0) {
    process.stderr.write(`LAB-04 paridad de imágenes: FALLA (árbol esperado ${expectedTree})\n`);
    for (const issue of issues) process.stderr.write(`${JSON.stringify(issue)}\n`);
    process.stderr.write("Reconstruye las imágenes con scripts/build-production-images.sh desde este árbol.\n");
    process.exit(1);
  }
  process.stdout.write(`LAB-04 paridad de imágenes: OK (árbol ${expectedTree}, ${refs.length} imágenes)\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
