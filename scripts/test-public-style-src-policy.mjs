// Política de estilos de las páginas públicas: `style-src` sin 'unsafe-inline' (ver
// agentic-guidelines/desarrollo-seguro/csp-style-src-sin-unsafe-inline.md).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const publicSiteDirectory = join(repositoryRoot, "desarrollo-seguro");
const buildScriptPath = "apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs";

function styleSrcDirectives(policy) {
  return [...policy.matchAll(/(?:^|[;"])\s*style-src\s+([^;"]*)/gu)].map(([, sources]) => sources.trim());
}

// 1. La cabecera que genera la compilación.
const buildScript = await readFile(join(repositoryRoot, buildScriptPath), "utf8");
const buildStyleSrc = styleSrcDirectives(buildScript);
assert.deepEqual(buildStyleSrc, ["'self'"], "la CSP de la compilación fija style-src exactamente a 'self'");

const buildDirectory = await mkdtemp(join(tmpdir(), "development-security-style-src-"));
try {
  const build = spawnSync(process.execPath, [join(repositoryRoot, buildScriptPath), "--output-dir", buildDirectory], { encoding: "utf8" });
  assert.equal(build.status, 0, build.stderr || build.stdout);
  const headerSource = await readFile(join(buildDirectory, "nginx-security-headers.conf"), "utf8");
  const headerPolicy = headerSource.match(/add_header Content-Security-Policy "([^"]+)" always;/u)?.[1] ?? "";
  assert.ok(headerPolicy, "la compilación genera la cabecera CSP");
  assert.deepEqual(styleSrcDirectives(headerPolicy), ["'self'"], "la cabecera generada no admite estilos inline");
  assert.doesNotMatch(headerPolicy, /unsafe-inline/u, "la cabecera generada no contiene 'unsafe-inline'");
} finally {
  await rm(buildDirectory, { recursive: true, force: true });
}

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
assert.equal(declaringMeta.length, 9, "las nueve páginas con metaetiqueta CSP están cubiertas (verificar.html ya cumplía)");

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
