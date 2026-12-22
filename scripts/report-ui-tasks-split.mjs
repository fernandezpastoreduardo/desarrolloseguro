// Funciones puras del troceo del índice de briefs del informe V2.
//
// Una línea de índice con forma `### [título](<carpeta>/<id>.md)` (o `## [...]`) se sustituye por
// el contenido completo del fragmento. Los fragmentos viven en la carpeta homónima del índice y sus
// enlaces relativos se escriben desde esa carpeta (`../fichero.md`); al expandir se quita ese `../`
// para recuperar el texto original.

const INDEX_ENTRY = /^(#{2,3}) \[([^\]]+)\]\(([^()\s]+)\)$/;
const EXTERNAL_TARGET = /^(https?:|mailto:|#)/;

// Devuelve, para cada línea, si está dentro de un bloque de código delimitado por ```.
export function markCodeLines(text) {
  let inFence = false;
  return text.split("\n").map((line) => {
    if (line.startsWith("```")) {
      inFence = !inFence;
      return { line, code: true };
    }
    return { line, code: inFence };
  });
}

export function countHeadings(text) {
  return markCodeLines(text).filter(({ line, code }) => !code && /^#{1,6} /.test(line)).length;
}

export function relativeLinkTargets(text) {
  const targets = [];
  for (const { line, code } of markCodeLines(text)) {
    if (code) continue;
    for (const match of line.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (!EXTERNAL_TARGET.test(match[1])) targets.push(match[1]);
    }
  }
  return targets;
}

export function countSectionMarks(text) {
  return text.split("§").length - 1;
}

// Expande cada entrada de índice por el fragmento que indica. `readFragment(ruta)` devuelve el
// texto del fragmento; `folderName` es la carpeta de fragmentos (sin ruta del índice).
export function expandIndex(indexText, folderName, readFragment) {
  const entryPrefix = `${folderName}/`;
  return markCodeLines(indexText)
    .map(({ line, code }) => {
      const entry = code ? null : line.match(INDEX_ENTRY);
      if (!entry || !entry[3].startsWith(entryPrefix)) return line;
      const fragment = readFragment(entry[3]);
      if (!fragment.endsWith("\n")) throw new Error(`El fragmento ${entry[3]} debe terminar en salto de línea`);
      return fragment.slice(0, -1).replace(/\]\(\.\.\//g, "](");
    })
    .join("\n");
}

// Entradas de índice: { label, level, target, line }.
export function indexEntries(indexText, folderName) {
  const entries = [];
  for (const { line, code } of markCodeLines(indexText)) {
    if (code) continue;
    const match = line.match(INDEX_ENTRY);
    if (match && match[3].startsWith(`${folderName}/`)) {
      entries.push({ level: match[1], label: match[2], target: match[3], line });
    }
  }
  return entries;
}
