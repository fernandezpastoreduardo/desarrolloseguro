import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Política de contexto de build: .dockerignore debe impedir que secretos locales
// entren en las capas intermedias ni en la caché de `COPY . .`, y no debe romper
// ningún COPY que tome fuentes del contexto (Dockerfile y docker/postgres/Dockerfile).

const DOCKERIGNORE_PATH = ".dockerignore";
const CONTEXT_DOCKERFILES = ["Dockerfile", "docker/postgres/Dockerfile"];

// Rutas sintéticas que nunca deben llegar al contexto de build.
const MUST_EXCLUDE = [
  ".audit-secrets/probe.txt",
  "apps/desarrollo-seguro/api/.audit-secrets/probe.txt",
  ".secrets/probe.txt",
  "apps/desarrollo-seguro/api/.secrets/probe.txt",
  ".env",
  ".env.local",
  ".env.production",
  "apps/desarrollo-seguro/api/.env",
  "apps/desarrollo-seguro/api/.env.local",
  "apps/desarrollo-seguro/worker/.env.production",
];

// Fuentes que el build necesita del contexto y que jamás deben quedar excluidas.
const MUST_KEEP = [
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  ".github/workflows/ci.yml",
  "scripts/executor-sandbox-probe.mjs",
  "docker/nginx-development-security.conf",
  "apps/desarrollo-seguro/persistence/migrations",
  "apps/desarrollo-seguro/worker/scripts/privacy-browser-fixture-smoke.mjs",
  "apps/desarrollo-seguro/worker/test/fixtures/https-fixture.cjs",
];

// Convierte un patrón de .dockerignore (con `*`, `?` y `**`) en expresión regular.
function patternToRegExp(pattern) {
  let source = "";
  let index = 0;
  while (index < pattern.length) {
    if (pattern.startsWith("**/", index)) {
      source += "(?:.*/)?";
      index += 3;
      continue;
    }
    if (pattern.startsWith("**", index)) {
      source += ".*";
      index += 2;
      continue;
    }
    const character = pattern[index];
    if (character === "*") source += "[^/]*";
    else if (character === "?") source += "[^/]";
    else source += character.replace(/[.+^${}()|[\]\\]/gu, "\\$&");
    index += 1;
  }
  return new RegExp(`^${source}$`, "u");
}

function parseDockerignore(text) {
  return text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => {
      const negated = line.startsWith("!");
      const body = (negated ? line.slice(1) : line)
        .replace(/^\.\//u, "")
        .replace(/^\/+/u, "")
        .replace(/\/+$/u, "");
      return { negated, regExp: patternToRegExp(body) };
    });
}

// Una ruta queda excluida si ella o algún directorio padre coincide con la última
// regla aplicable; las reglas `!` se evalúan en orden, como en Docker.
function isExcluded(path, rules) {
  const segments = path.split("/");
  const prefixes = segments.map((_, index) => segments.slice(0, index + 1).join("/"));
  let excluded = false;
  for (const rule of rules) {
    if (prefixes.some((prefix) => rule.regExp.test(prefix))) {
      excluded = !rule.negated;
    }
  }
  return excluded;
}

// Fuentes de COPY que leen del contexto (sin --from) en cada Dockerfile.
function contextCopySources(dockerfileText) {
  const sources = [];
  for (const rawLine of dockerfileText.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!/^COPY\s/u.test(line) || line.includes("--from=")) continue;
    const tokens = line
      .slice("COPY".length)
      .trim()
      .split(/\s+/u)
      .filter((token) => !token.startsWith("--"));
    sources.push(...tokens.slice(0, -1));
  }
  return sources.filter((source) => source !== ".");
}

const rules = parseDockerignore(await readFile(DOCKERIGNORE_PATH, "utf8"));
const problems = [];

for (const path of MUST_EXCLUDE) {
  if (!isExcluded(path, rules)) {
    problems.push(`.dockerignore debe excluir ${path}`);
  }
}

const dockerfiles = await Promise.all(
  CONTEXT_DOCKERFILES.map((file) => readFile(file, "utf8")),
);
const copySources = new Set([
  ...MUST_KEEP,
  ...dockerfiles.flatMap((text) => contextCopySources(text)),
]);
for (const source of copySources) {
  if (isExcluded(source, rules)) {
    problems.push(`.dockerignore excluye una fuente de COPY necesaria: ${source}`);
  }
}
assert.equal(
  problems.length,
  0,
  `Política de contexto Docker incumplida:\n- ${problems.join("\n- ")}`,
);
