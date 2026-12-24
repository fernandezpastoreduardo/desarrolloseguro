// Política de estilos: `style-src` sin 'unsafe-inline' (ver
// agentic-guidelines/desarrollo-seguro/csp-style-src-sin-unsafe-inline.md). Los únicos estilos
// incrustados son los de /app/, autorizados por el hash de su contenido (app-html-incrustado.md).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const publicSiteDirectory = join(repositoryRoot, "desarrollo-seguro");
const buildScriptPath = "apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs";

function styleSrcDirectives(policy) {
  return [...policy.matchAll(/(?:^|[;"])\s*style-src\s+([^;"]*)/gu)].map(([, sources]) => sources.trim());
}

const hashOf = (content) => `'sha256-${createHash("sha256").update(content).digest("base64")}'`;

// Regla: style-src es 'self' más, exactamente, el sha256 de cada <style> del documento.
function assertStylePolicy(policy, html) {
  const directives = styleSrcDirectives(policy);
  assert.equal(directives.length, 1, "hay una sola directiva style-src");
  const styles = [...html.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/giu)].map(([, content]) => content);
  assert.deepEqual(
    directives[0].split(/\s+/u).sort(),
    ["'self'", ...styles.map(hashOf)].sort(),
    "style-src solo admite 'self' y los hashes del contenido incrustado",
  );
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-hashes/u, "la cabecera no contiene 'unsafe-inline' ni 'unsafe-hashes'");
  assert.doesNotMatch(html, /\sstyle="/u, "el documento no usa atributos style=");
}

// La regla rechaza lo que debe rechazar.
const sample = "<style>a{color:red}</style>";
assertStylePolicy(`style-src 'self' ${hashOf("a{color:red}")}`, sample);
assert.throws(() => assertStylePolicy(`style-src 'self' ${hashOf("a{color:blue}")}`, sample), /hashes del contenido/u, "hash erróneo");
assert.throws(() => assertStylePolicy("style-src 'self'", sample), /hashes del contenido/u, "<style> sin hash");
assert.throws(() => assertStylePolicy(`style-src 'self' ${hashOf("a{color:red}")}`, "<p></p>"), /hashes del contenido/u, "hash sin contenido");
assert.throws(() => assertStylePolicy("style-src 'self' 'unsafe-inline'", sample), /hashes del contenido/u, "unsafe-inline");

// 1. La cabecera que genera la compilación, sin y con el documento de /app/.
const buildScript = await readFile(join(repositoryRoot, buildScriptPath), "utf8");
assert.doesNotMatch(buildScript, /unsafe-inline|unsafe-hashes/u, "la compilación no menciona fuentes inseguras");

async function buildPolicy(appFiles) {
  const buildDirectory = await mkdtemp(join(tmpdir(), "development-security-style-src-"));
  try {
    await mkdir(join(buildDirectory, "assets"));
    for (const [name, content] of Object.entries(appFiles)) await writeFile(join(buildDirectory, name), content);
    const build = spawnSync(process.execPath, [join(repositoryRoot, buildScriptPath), "--output-dir", buildDirectory], { encoding: "utf8" });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const headerSource = await readFile(join(buildDirectory, "nginx-security-headers.conf"), "utf8");
    const policy = headerSource.match(/add_header Content-Security-Policy "([^"]+)" always;/u)?.[1] ?? "";
    assert.ok(policy, "la compilación genera la cabecera CSP");
    const html = appFiles["index.html"] === undefined ? "" : await readFile(join(buildDirectory, "index.html"), "utf8");
    return { policy, html };
  } finally {
    await rm(buildDirectory, { recursive: true, force: true });
  }
}

const publicOnly = await buildPolicy({});
assertStylePolicy(publicOnly.policy, publicOnly.html);

const app = await buildPolicy({
  "index.html": '<!doctype html><head><script src="/desarrollo-seguro/theme.js"></script><script src="/app/assets/boot-abc12345.js"></script><link rel="stylesheet" href="/app/assets/index-abc12345.css"></head>',
  "assets/boot-abc12345.js": "void 0;\n",
  "assets/index-abc12345.css": "body{color:#000}\n",
});
assert.match(app.html, /<style>body\{color:#000\}\n<\/style>/u, "/app/ incrusta su hoja de entrada");
assertStylePolicy(app.policy, app.html);

// 2. Metaetiquetas CSP y estilos en las páginas públicas estáticas.
const htmlFiles = (await readdir(publicSiteDirectory, { recursive: true }))
  .filter((path) => path.endsWith(".html"))
  .map((path) => join(publicSiteDirectory, path));
assert.ok(htmlFiles.length >= 7, "se encuentran las páginas públicas");
const declaringMeta = [];
for (const file of htmlFiles) {
  const html = await readFile(file, "utf8");
  const name = relative(repositoryRoot, file).replaceAll("\\", "/");
  assert.doesNotMatch(html, /\sstyle="/u, `${name} no usa atributos style=`);
  assert.doesNotMatch(html, /<style[\s>]/u, `${name} no contiene elementos <style>`);
  const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/u)?.[1];
  if (meta === undefined) continue;
  declaringMeta.push(name);
  assert.deepEqual(styleSrcDirectives(meta), ["'self'"], `${name} declara style-src 'self' sin 'unsafe-inline'`);
  assert.doesNotMatch(meta, /unsafe-inline/u, `${name} no contiene 'unsafe-inline'`);
}
assert.equal(declaringMeta.length, 8, "las ocho páginas con metaetiqueta CSP están cubiertas (verificar.html ya cumplía)");

// 3. El widget de sello no inserta <style>: aplica sus estilos como hoja construible.
const widgetSource = await readFile(join(publicSiteDirectory, "badge-widget.js"), "utf8");
assert.doesNotMatch(widgetSource, /createElement\(["']style["']\)/u, "el widget no crea elementos <style>");
assert.doesNotMatch(widgetSource, /\.textContent\s*=\s*BADGE_WIDGET_STYLES/u, "el widget no escribe CSS como texto en el documento");
assert.match(widgetSource, /new CSSStyleSheet\(\)/u, "el widget crea una hoja construible");
assert.match(widgetSource, /replaceSync\(BADGE_WIDGET_STYLES\)/u, "el CSS compilado entra en la hoja construible");
assert.match(widgetSource, /document\.adoptedStyleSheets/u, "la hoja se adopta en el documento");
assert.match(widgetSource, /styles_unsupported/u, "sin hojas construibles el sello queda oculto con diagnóstico");

// 4. La decisión del desarrollador (2026-12-24) queda registrada en la especificación.
const spec = await readFile(join(repositoryRoot, "agentic-guidelines/desarrollo-seguro/csp-style-src-sin-unsafe-inline.md"), "utf8");
assert.match(spec, /Decidido por el desarrollador 2026-12-24/u, "la especificación registra la decisión sobre navegadores sin adoptedStyleSheets");

process.stdout.write("Public style-src policy passed.\n");
