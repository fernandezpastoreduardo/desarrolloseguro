import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildPublicSiteAssets, fingerprintStylesheetName } from "./build-public-site-assets.mjs";

test("/app/ inlines its blocking scripts and the CSP allows exactly those bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ds-app-inline-"));
  try {
    await mkdir(join(directory, "assets"));
    const boot = "(function () {\r\n  window.booted = '$& $1';\r\n})();\r\n";
    await writeFile(join(directory, "assets/boot-0000.js"), boot);
    await writeFile(join(directory, "index.html"), `<!doctype html><html><head>
    <script vite-ignore src="/desarrollo-seguro/theme.js"></script>
    <script src="/app/assets/boot-0000.js"></script>
    <link rel="stylesheet" href="/app/assets/index.css">
  </head><body></body></html>`);
    await buildPublicSiteAssets(directory);
    const html = await readFile(join(directory, "index.html"), "utf8");
    assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/u, "no script request blocks the first paint of /app/");
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map(([, content]) => content);
    const theme = await readFile(join(directory, "desarrollo-seguro/theme.js"), "utf8");
    // El navegador normaliza CR LF a LF antes de calcular el resumen.
    assert.deepEqual(inline, [theme, boot].map((source) => source.replaceAll("\r\n", "\n")));
    assert.ok(html.indexOf("<script>") < html.indexOf("<link"), "the scripts keep their place before the stylesheet");
    const csp = await readFile(join(directory, "nginx-security-headers.conf"), "utf8");
    const scriptSrc = csp.match(/script-src ([^;]*);/u)[1];
    for (const content of inline) {
      assert.ok(scriptSrc.includes(`'sha256-${createHash("sha256").update(content).digest("base64")}'`), "inline script hash is in script-src");
    }
    assert.ok(scriptSrc.endsWith("'strict-dynamic'"));
    assert.doesNotMatch(csp, /unsafe-inline/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("/app/ refuses to inline a script that would end its own element", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ds-app-inline-"));
  try {
    await mkdir(join(directory, "assets"));
    await writeFile(join(directory, "assets/boot-0000.js"), 'var x = "</script>";\n');
    await writeFile(join(directory, "index.html"), '<script src="/app/assets/boot-0000.js"></script>');
    await assert.rejects(buildPublicSiteAssets(directory), /app_script_not_inlinable/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the public stylesheet name is a 16 hex content fingerprint", () => {
  assert.match(fingerprintStylesheetName("body{color:#000}"), /^site-[a-f0-9]{16}\.css$/u);
});

test("the fingerprint changes when the served CSS changes and stays stable otherwise", () => {
  const before = fingerprintStylesheetName("body{color:#000}");
  assert.equal(fingerprintStylesheetName("body{color:#000}"), before);
  assert.notEqual(fingerprintStylesheetName("body{color:#111}"), before);
});
