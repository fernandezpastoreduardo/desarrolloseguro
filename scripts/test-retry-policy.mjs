// Política pura de repetición aislada de tests (git-hooks.md, reglas 23-25).
// Solo un fichero cuyos fallos son todos timeouts puros se repite una vez; cualquier otro fallo bloquea.
// Sin E/S: la ejecución de Vitest vive en vitest-run-with-retry.mjs.

const ANSI_PATTERN = /\u001b\[[0-9;]*m/gu;
const FAIL_LINE_PATTERN = /^\s*FAIL\s+(?:\[\s*)?(\S+)/u;
const TIMEOUT_PATTERN = /\b(?:Test|Hook) timed out in \d+ms\b/u;
const ASSERTION_PATTERN = /AssertionError|\bExpected\b|\bReceived\b|\bexpected\b/u;

// Agrupa los bloques «FAIL <fichero>» de la salida. Un bloque va desde su línea FAIL hasta la siguiente.
// retriable: todos los bloques del fichero son timeouts y no contienen marcadores de aserción.
export function parseVitestFailures(text) {
  const blocks = [];
  let current = null;
  for (const line of text.replace(ANSI_PATTERN, "").split("\n")) {
    const match = FAIL_LINE_PATTERN.exec(line);
    if (match) {
      current = { file: match[1], body: [] };
      blocks.push(current);
    } else if (current !== null) {
      current.body.push(line);
    }
  }
  const retriableByFile = new Map();
  for (const block of blocks) {
    const body = block.body.join("\n");
    const retriable = TIMEOUT_PATTERN.test(body) && !ASSERTION_PATTERN.test(body);
    retriableByFile.set(block.file, (retriableByFile.get(block.file) ?? true) && retriable);
  }
  return [...retriableByFile].map(([file, retriable]) => ({ file, retriable }));
}

// Devuelve { retry: [ficheros a repetir una vez], blocked, reason }.
// blocked: true si el gate debe fallar sin repetir nada.
export function decideIsolatedRetries(text) {
  const failures = parseVitestFailures(text);
  if (failures.length === 0) {
    return { retry: [], blocked: true, reason: "sin fallos de Vitest identificables" };
  }
  const blockingFiles = failures.filter((failure) => !failure.retriable).map((failure) => failure.file);
  if (blockingFiles.length > 0) {
    return { retry: [], blocked: true, reason: `fallo distinto de timeout en ${blockingFiles.join(", ")}` };
  }
  const retry = failures.map((failure) => failure.file).sort();
  const count = retry.length;
  return { retry, blocked: false, reason: `timeout puro en ${count} fichero${count === 1 ? "" : "s"}` };
}
