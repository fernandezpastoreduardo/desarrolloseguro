import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as sass from "sass";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, "../../../..");
const sourcePath = resolve(repositoryRoot, "desarrollo-seguro/styles.scss");
const defaultOutputDirectory = resolve(scriptDirectory, "../dist");
const htmlPages = [
  "index.html",
  "actualidad.html",
  "actualidad/brechas-2026.html",
  "actualidad/patrones-brechas-diciembre-2026.html",
  "actualidad/riesgos-tras-una-brecha.html",
  "actualidad/rastreo-en-internet.html",
  "actualidad/vias-legales-brecha.html",
  "actualidad/cookies-y-rastreo.html",
  "actualidad/aviso-cookies-proveedores.html",
  "metodologia.html",
  "para-personas.html",
  "para-empresas.html",
  "privacidad.html",
  "politica-de-privacidad.html",
  "sello.html",
  "condiciones-de-uso.html",
  "verificar.html",
];
const publicScripts = ["badge-widget.js", "first-entry-notice.js", "home-placeholder-rotator.js", "meadow.js", "navigation-capability.js", "navigation.js", "pointer-glow.js", "scroll-reveal.js", "theme.js", "verificar.js"];
const publicAssets = [
  "assets/desarrollo-seguro-logo-v1.svg",
  "assets/desarrollo-seguro-isotype-v1.svg",
  "assets/favicon.svg",
  "assets/favicon.ico",
  "assets/grumphya-mascot-isotype.svg",
  "assets/home/area-analysis.jpg",
  "assets/home/area-analysis.webp",
  "assets/home/area-method.jpg",
  "assets/home/area-method.webp",
  "assets/audiences/para-personas.jpg",
  "assets/audiences/para-personas.webp",
  "assets/audiences/para-empresas.jpg",
  "assets/audiences/para-empresas.webp",
  "assets/actualidad/brechas-2026.jpg",
  "assets/actualidad/brechas-2026.webp",
  "assets/actualidad/patrones-brechas-2026.jpg",
  "assets/actualidad/patrones-brechas-2026.webp",
  "assets/actualidad/patrones-brechas-2026.svg",
  "assets/actualidad/aviso-brecha.jpg",
  "assets/actualidad/aviso-brecha.webp",
  "assets/actualidad/servicios-externos.jpg",
  "assets/actualidad/servicios-externos.webp",
  "assets/actualidad/vias-legales-brecha.jpg",
  "assets/actualidad/vias-legales-brecha.webp",
  "assets/actualidad/cookies-rastreo.jpg",
  "assets/actualidad/cookies-rastreo.webp",
  "assets/actualidad/consentimiento-cookies.jpg",
  "assets/actualidad/consentimiento-cookies.webp",
];
const badgeWidgetStylesPath = resolve(repositoryRoot, "desarrollo-seguro/badge-widget.scss");
const badgeWidgetLogoPath = resolve(repositoryRoot, "desarrollo-seguro/assets/desarrollo-seguro-logo-v1.svg");

// Nombre con huella de contenido de la hoja pública: cambia siempre que cambia el CSS servido.
export function fingerprintStylesheetName(css) {
  const digest = createHash("sha256").update(css).digest("hex").slice(0, 16);
  return `site-${digest}.css`;
}

export async function buildPublicSiteAssets(outputDirectory = defaultOutputDirectory) {
  const { css } = sass.compile(sourcePath, { style: "compressed", sourceMap: false });
  const { css: badgeWidgetCss } = sass.compile(badgeWidgetStylesPath, { style: "compressed", sourceMap: false });
  const logoSvg = await readFile(badgeWidgetLogoPath, "utf8");
  const stylesheetName = fingerprintStylesheetName(css);
  const assetDirectory = join(outputDirectory, "assets");
  const publicSiteDirectory = join(outputDirectory, "desarrollo-seguro");
  await Promise.all([
    mkdir(assetDirectory, { recursive: true }),
    mkdir(publicSiteDirectory, { recursive: true }),
  ]);
  await Promise.all([
    writeFile(join(assetDirectory, stylesheetName), css),
    writeFile(join(outputDirectory, "site.css"), css),
  ]);

  await Promise.all(htmlPages.map(async (page) => {
    const source = await readFile(join(repositoryRoot, "desarrollo-seguro", page), "utf8");
    let generated = source.replaceAll("/app/site.css", `/app/assets/${stylesheetName}`);
    if (generated === source) throw new Error("public_site_stylesheet_reference_missing");
    const target = join(publicSiteDirectory, page);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, generated);
  }));
  await Promise.all(publicScripts.map(async (script) => {
    let source = await readFile(join(repositoryRoot, "desarrollo-seguro", script), "utf8");
    if (script === "badge-widget.js") {
      source = source
        .replace('const BADGE_WIDGET_STYLES = "__DS_BADGE_WIDGET_STYLES__";', `const BADGE_WIDGET_STYLES = ${JSON.stringify(badgeWidgetCss)};`)
        .replace('const BADGE_WIDGET_LOGO_SVG = "__DS_BADGE_WIDGET_LOGO_SVG__";', `const BADGE_WIDGET_LOGO_SVG = ${JSON.stringify(logoSvg)};`);
      if (source.includes('const BADGE_WIDGET_STYLES = "__DS_BADGE_WIDGET_STYLES__";') ||
        source.includes('const BADGE_WIDGET_LOGO_SVG = "__DS_BADGE_WIDGET_LOGO_SVG__";')) {
        throw new Error("badge_widget_asset_injection_failed");
      }
    }
    if (script === "verificar.js") source = await bundleVerifierModule(source);
    await writeFile(join(publicSiteDirectory, script), source);
  }));
  await Promise.all(htmlPages.map(async (page) => {
    const target = join(publicSiteDirectory, page);
    await writeFile(target, await addScriptIntegrity(await readFile(target, "utf8"), outputDirectory));
  }));
  // /app/ lleva incrustados theme.js de la web pública (debe existir ya) y el guion de arranque: como
  // peticiones aparte bloqueaban el primer pintado.
  const appIndexPath = join(outputDirectory, "index.html");
  let appScriptHashes = [];
  try {
    const inlined = await inlineScripts(await readFile(appIndexPath, "utf8"), outputDirectory);
    await writeFile(appIndexPath, inlined.html);
    appScriptHashes = inlined.hashes;
  } catch (error) {
    if (!isFileMissing(error)) throw error;
  }
  await Promise.all(publicAssets.map(async (asset) => {
    const source = await readFile(join(repositoryRoot, "desarrollo-seguro", asset));
    const target = join(publicSiteDirectory, asset);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, source);
  }));
  const scriptHashes = await collectScriptHashes(
    await Promise.all(htmlPages.map((page) => readFile(join(publicSiteDirectory, page), "utf8"))),
    outputDirectory,
  );
  for (const hash of appScriptHashes) scriptHashes.add(hash);
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data:",
    "style-src 'self'",
    `script-src ${[...scriptHashes].sort((left, right) => left.localeCompare(right, "en")).join(" ")} 'strict-dynamic'`,
    "connect-src 'self'",
  ].join("; ");
  await writeFile(join(outputDirectory, "nginx-security-headers.conf"),
    `add_header Content-Security-Policy \"${csp}\" always;\n`);
  return stylesheetName;
}

function isFileMissing(error) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function addScriptIntegrity(html, outputDirectory) {
  const tags = [...html.matchAll(/<script\b([^>]*?)\bsrc=(['"])([^'"]+)\2([^>]*)>/giu)];
  for (const match of tags.reverse()) {
    const [tag, before, quote, source, after] = match;
    const content = await readFile(resolveScriptPath(source, outputDirectory));
    const integrity = `sha256-${createHash("sha256").update(content).digest("base64")}`;
    const attributes = `${before}${after}`;
    const crossOrigin = /\bcrossorigin(?:\s|=|$)/iu.test(attributes) ? "" : ' crossorigin="anonymous"';
    html = `${html.slice(0, match.index)}<script${attributes} src=${quote}${source}${quote} integrity="${integrity}"${crossOrigin}>${html.slice(match.index + tag.length)}`;
  }
  return html;
}

// Sustituye cada <script src> clásico por su contenido y devuelve el resumen que la CSP debe admitir.
async function inlineScripts(html, outputDirectory) {
  const tags = [...html.matchAll(/<script\b[^>]*?\bsrc=(['"])([^'"]+)\1[^>]*><\/script>/giu)];
  const hashes = [];
  for (const match of tags.reverse()) {
    const [tag, , source] = match;
    // El navegador normaliza los saltos de línea antes de calcular el resumen del guion incrustado.
    const content = (await readFile(resolveScriptPath(source, outputDirectory), "utf8")).replace(/\r\n?/gu, "\n");
    if (/\btype=/iu.test(tag) || /<\/script|<!--/iu.test(content)) throw new Error("app_script_not_inlinable");
    hashes.push(`'sha256-${createHash("sha256").update(content).digest("base64")}'`);
    html = `${html.slice(0, match.index)}<script>${content}</script>${html.slice(match.index + tag.length)}`;
  }
  return { html, hashes };
}

async function bundleVerifierModule(source) {
  const importStatement = 'import { verifyReportBadge } from "./badge-api.mjs";';
  if (!source.includes(importStatement)) throw new Error("verification_module_import_missing");
  const badgeApi = (await readFile(join(repositoryRoot, "desarrollo-seguro/badge-api.mjs"), "utf8"))
    .replace(/^export (?=(?:const|async function) )/gmu, "");
  return source.replace(importStatement, `const verifyReportBadge = (() => {\n${badgeApi}\n  return verifyReportBadge;\n})();`);
}

async function collectScriptHashes(htmlDocuments, outputDirectory) {
  const hashes = new Set();
  for (const html of htmlDocuments) {
    const sources = [...html.matchAll(/<script\b[^>]*?\bsrc=(['"])([^'"]+)\1[^>]*>/giu)];
    for (const [, , source] of sources) {
      const content = await readFile(resolveScriptPath(source, outputDirectory));
      hashes.add(`'sha256-${createHash("sha256").update(content).digest("base64")}'`);
    }
  }
  if (hashes.size === 0) throw new Error("public_site_script_hashes_missing");
  return hashes;
}

function resolveScriptPath(source, outputDirectory) {
  const url = new URL(source, "https://desarrolloseguro.org");
  if (url.origin !== "https://desarrolloseguro.org" || url.search || url.hash) {
    throw new Error("public_site_script_source_invalid");
  }
  if (url.pathname.startsWith("/app/")) return join(outputDirectory, url.pathname.slice("/app/".length));
  if (url.pathname.startsWith("/desarrollo-seguro/")) {
    return join(outputDirectory, url.pathname.slice(1));
  }
  throw new Error("public_site_script_source_invalid");
}

function getOutputDirectory(argv) {
  const optionIndex = argv.indexOf("--output-dir");
  if (optionIndex === -1) return defaultOutputDirectory;
  const outputDirectory = argv[optionIndex + 1];
  if (!outputDirectory) throw new Error("public_site_output_directory_missing");
  return resolve(outputDirectory);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  buildPublicSiteAssets(getOutputDirectory(process.argv.slice(2)))
    .then((stylesheetName) => process.stdout.write(`Generated fingerprinted public stylesheet ${stylesheetName}.\n`))
    .catch(() => {
      process.stderr.write("public_site_asset_build_failed\n");
      process.exitCode = 1;
    });
}
