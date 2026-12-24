import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildPublicSiteAssets, fingerprintStylesheetName } from "./build-public-site-assets.mjs";

const themePath = join(dirname(fileURLToPath(import.meta.url)), "../../../../desarrollo-seguro/theme.js");
const BOOT = 'window.__boot = "$& $1";\n';
const CSS = 'body{background:url(data:image/png;base64,AA==)}\n';
const APP_HTML = `<!doctype html><html><head>
    <script vite-ignore src="/desarrollo-seguro/theme.js"></script>
    <script src="/app/assets/boot-abc12345.js"></script>
    <link rel="stylesheet" crossorigin href="/app/assets/index-abc12345.css">
  </head><body><div id="root"></div></body></html>`;

const hashOf = (content) => `'sha256-${createHash("sha256").update(content).digest("base64")}'`;
const normalized = (content) => content.replace(/\r\n?/gu, "\n");

async function buildApp({ html = APP_HTML, boot = BOOT, css = CSS } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "ds-app-inline-"));
  try {
    await mkdir(join(directory, "assets"));
    await writeFile(join(directory, "index.html"), html);
    await writeFile(join(directory, "assets/boot-abc12345.js"), boot);
    await writeFile(join(directory, "assets/index-abc12345.css"), css);
    await buildPublicSiteAssets(directory);
    const header = await readFile(join(directory, "nginx-security-headers.conf"), "utf8");
    return {
      html: await readFile(join(directory, "index.html"), "utf8"),
      policy: header.match(/Content-Security-Policy "([^"]+)"/u)[1],
      assets: await readdir(join(directory, "assets")),
      publicFiles: await readdir(join(directory, "desarrollo-seguro")),
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const directive = (policy, name) => policy.split("; ").find((entry) => entry.startsWith(`${name} `)).split(" ").slice(1);

test("the app document inlines theme.js, the boot script and the entry stylesheet in place", async () => {
  const { html } = await buildApp();
  const theme = normalized(await readFile(themePath, "utf8"));
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/u);
  assert.doesNotMatch(html, /rel="stylesheet"/u);
  assert.deepEqual([...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map(([, body]) => body), [theme, BOOT]);
  assert.deepEqual([...html.matchAll(/<style>([\s\S]*?)<\/style>/gu)].map(([, body]) => body), [CSS]);
  assert.ok(html.indexOf("<style>") > html.lastIndexOf("</script>"), "the stylesheet keeps its place after the scripts");
});

test("the CSP authorizes exactly the inlined content, without unsafe-inline", async () => {
  const { policy } = await buildApp();
  const theme = normalized(await readFile(themePath, "utf8"));
  assert.deepEqual(directive(policy, "style-src"), ["'self'", hashOf(CSS)]);
  for (const content of [theme, BOOT]) assert.ok(directive(policy, "script-src").includes(hashOf(content)));
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-hashes/u);
});

test("the inlined boot script is removed from the distribution and theme.js stays for the static pages", async () => {
  const { assets, publicFiles } = await buildApp();
  assert.deepEqual(assets.filter((name) => name.startsWith("boot-")), []);
  assert.ok(publicFiles.includes("theme.js"));
});

test("the inlined entry stylesheet is removed from the distribution, as the boot script is", async () => {
  const { assets } = await buildApp();
  assert.deepEqual(assets.filter((name) => name.startsWith("index-")), []);
});

test("line endings are normalized to what the browser hashes", async () => {
  const { html, policy } = await buildApp({ boot: "a();\r\nb();\r\n" });
  assert.ok(html.includes("<script>a();\nb();\n</script>"));
  assert.ok(directive(policy, "script-src").includes(hashOf("a();\nb();\n")));
});

test("the build fails instead of publishing a document it cannot inline safely", async () => {
  await assert.rejects(buildApp({ boot: 'a("</script>");' }), /app_index_inline_unsafe_content/u);
  await assert.rejects(buildApp({ boot: 'a("<!--");' }), /app_index_inline_unsafe_content/u);
  await assert.rejects(buildApp({ css: 'a::after{content:"</style>"}' }), /app_index_inline_unsafe_content/u);
  await assert.rejects(buildApp({ css: "body{background:url(./foto.png)}" }), /app_index_inline_relative_url/u);
  await assert.rejects(buildApp({ css: '@import "x.css";' }), /app_index_inline_relative_url/u);
  await assert.rejects(buildApp({ html: APP_HTML.replace(/<link [^>]*>/u, "") }), /app_index_inline_tag_missing/u);
  await assert.rejects(buildApp({ html: APP_HTML.replace(/<script src="\/app[^>]*><\/script>/u, "") }), /app_index_inline_tag_missing/u);
  await assert.rejects(
    buildApp({ html: APP_HTML.replace("</head>", '<script type="module" src="/app/assets/boot-abc12345.js"></script></head>') }),
    /app_index_inline_tag_left/u,
  );
});

test("the public stylesheet name is a 16 hex content fingerprint", () => {
  assert.match(fingerprintStylesheetName("body{color:#000}"), /^site-[a-f0-9]{16}\.css$/u);
});

test("the fingerprint changes when the served CSS changes and stays stable otherwise", () => {
  const before = fingerprintStylesheetName("body{color:#000}");
  assert.equal(fingerprintStylesheetName("body{color:#000}"), before);
  assert.notEqual(fingerprintStylesheetName("body{color:#111}"), before);
});
