// Verificación del troceo de `agentic-guidelines/desarrollo-seguro/public-audit-v2-report-ui-tasks.md`.
//
// Uso:
//   node scripts/check-report-ui-tasks-split.mjs                    comprobaciones estructurales del repositorio
//   node scripts/check-report-ui-tasks-split.mjs --baseline <ruta>  además, equivalencia byte a byte con el original
//
// La equivalencia con el original solo se comprueba con --baseline (migración única): tras el troceo,
// las ediciones de cada tarea cambian el contenido expandido, así que no pueden fijarse en preflight.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  countHeadings,
  countSectionMarks,
  expandIndex,
  indexEntries,
  relativeLinkTargets,
} from "./report-ui-tasks-split.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_INDEX = join(
  REPO_ROOT,
  "agentic-guidelines/desarrollo-seguro/public-audit-v2-report-ui-tasks.md",
);

function firstDifferentLine(a, b) {
  const la = a.split("\n");
  const lb = b.split("\n");
  const max = Math.max(la.length, lb.length);
  for (let i = 0; i < max; i += 1) {
    if (la[i] !== lb[i]) return { line: i + 1, expected: la[i], actual: lb[i] };
  }
  return null;
}

function unresolvedTargets(text, baseDir) {
  return relativeLinkTargets(text)
    .map((target) => target.split("#")[0])
    .filter((target) => target !== "" && !existsSync(resolve(baseDir, target)));
}

// Devuelve { problems: string[], stats } sin lanzar excepciones: cada problema es una frase legible.
export function verifySplit({ indexPath = DEFAULT_INDEX, baselineText = null } = {}) {
  const problems = [];
  const indexDir = dirname(indexPath);
  const folderName = basename(indexPath, ".md");
  const fragmentsDir = join(indexDir, folderName);
  const indexText = readFileSync(indexPath, "utf8");
  const readFragment = (target) => readFileSync(resolve(indexDir, target), "utf8");

  const entries = indexEntries(indexText, folderName);
  const fragmentFiles = readdirSync(fragmentsDir).filter((f) => f.endsWith(".md")).sort();
  const referenced = entries.map((e) => basename(e.target));
  for (const file of fragmentFiles) {
    const count = referenced.filter((r) => r === file).length;
    if (count !== 1) problems.push(`${file} aparece ${count} veces en el índice (debe ser 1)`);
  }
  for (const r of referenced) {
    if (!fragmentFiles.includes(r)) problems.push(`el índice enlaza ${r}, que no existe`);
  }

  for (const entry of entries) {
    const path = resolve(indexDir, entry.target);
    if (!existsSync(path)) continue;
    const fragment = readFileSync(path, "utf8");
    const firstLine = fragment.split("\n")[0];
    if (firstLine !== `${entry.level} ${entry.label}`) {
      problems.push(`${entry.target} empieza por «${firstLine}», no por el encabezado del índice «${entry.level} ${entry.label}»`);
    }
    for (const bad of unresolvedTargets(fragment, dirname(path))) {
      problems.push(`${entry.target} enlaza ${bad}, que no resuelve desde su carpeta`);
    }
  }

  const indexUnresolved = unresolvedTargets(indexText, indexDir);
  for (const bad of indexUnresolved) problems.push(`el índice enlaza ${bad}, que no resuelve`);

  const expanded = expandIndex(indexText, folderName, readFragment);
  if (baselineText !== null) {
    if (expanded !== baselineText) {
      const diff = firstDifferentLine(baselineText, expanded);
      problems.push(
        `el índice expandido no es idéntico al original (línea ${diff.line}: esperada «${diff.expected}», obtenida «${diff.actual}»)`,
      );
    }
    const pairs = [
      ["encabezados", countHeadings],
      ["enlaces relativos", (t) => relativeLinkTargets(t).length],
      ["marcas §", countSectionMarks],
    ];
    for (const [name, count] of pairs) {
      const expectedCount = count(baselineText);
      const actualCount = count(expanded);
      if (expectedCount !== actualCount) {
        problems.push(`${name}: original ${expectedCount}, expandido ${actualCount}`);
      }
    }
  }

  return {
    problems,
    stats: {
      fragments: fragmentFiles.length,
      indexEntries: entries.length,
      headings: countHeadings(expanded),
      relativeLinks: relativeLinkTargets(expanded).length,
      sectionMarks: countSectionMarks(expanded),
    },
  };
}

function main(argv) {
  const at = argv.indexOf("--baseline");
  const baselineText = at === -1 ? null : readFileSync(argv[at + 1], "utf8");
  const { problems, stats } = verifySplit({ baselineText });
  console.log(JSON.stringify({ baseline: baselineText !== null, ...stats, problems }, null, 2));
  if (problems.length > 0) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
