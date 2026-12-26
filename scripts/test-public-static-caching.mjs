// Integración: sirve el sitio construido con nginx real (imagen de producción) y comprueba las cabeceras de
// caché de cada tipo de respuesta. Contrato: agentic-guidelines/desarrollo-seguro/static-cache-versioning.md.
// Requiere Docker. El contenedor es efímero: se elimina al terminar, también si falla.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { publicCacheControl } from "./public-cache-policy.mjs";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const NGINX_IMAGE = "nginx:1.30-alpine";
const containerName = `ds-static-cache-${process.pid}-${Date.now()}`;
const ephemeralLabel = `com.desarrolloseguro.ephemeral=${containerName}`;

function docker(args) {
  return spawnSync("docker", args, { encoding: "utf8" });
}

const workDirectory = await mkdtemp(join(tmpdir(), "development-security-static-cache-"));
let started = false;
try {
  // 1. Construye el sitio público y la hoja con huella, como en la imagen de producción.
  const outputDirectory = join(workDirectory, "dist");
  const build = spawnSync(
    process.execPath,
    [join(repositoryRoot, "apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs"), "--output-dir", outputDirectory],
    { encoding: "utf8" },
  );
  assert.equal(build.status, 0, build.stderr || build.stdout);

  // 2. Usa la configuración de producción sin el bloque de la API (no hay upstream en esta prueba).
  const productionConfiguration = await readFile(join(repositoryRoot, "docker/nginx-development-security.conf"), "utf8");
  const apiBlock = /\n    location \^~ \/api\/desarrollo-seguro\/v1\/ \{[\s\S]*?\n    \}\n/u;
  assert.match(productionConfiguration, apiBlock, "the production API block must be present to be removed");
  const testConfiguration = productionConfiguration.replace(apiBlock, "\n");
  assert.doesNotMatch(testConfiguration, /proxy_pass/u);
  await writeFile(join(workDirectory, "default.conf"), testConfiguration);
  await copyFile(join(outputDirectory, "nginx-security-headers.conf"), join(workDirectory, "csp.conf"));
  await chmod(workDirectory, 0o755);
  await chmod(outputDirectory, 0o755);
  spawnSync("chmod", ["-R", "a+rX", outputDirectory, workDirectory]);

  // 3. Arranca nginx con los mismos montajes que la imagen de producción (/app y /desarrollo-seguro).
  const run = docker([
    "run", "--detach", "--rm", "--name", containerName, "--label", ephemeralLabel,
    "--publish", "127.0.0.1::8080",
    "--volume", `${join(workDirectory, "default.conf")}:/etc/nginx/conf.d/default.conf:ro`,
    "--volume", `${join(workDirectory, "csp.conf")}:/etc/nginx/snippets/development-security-csp.conf:ro`,
    "--volume", `${outputDirectory}:/usr/share/nginx/html/app:ro`,
    "--volume", `${join(outputDirectory, "desarrollo-seguro")}:/usr/share/nginx/html/desarrollo-seguro:ro`,
    "--volume", `${join(repositoryRoot, "docker/security.txt")}:/usr/share/nginx/html/.well-known/security.txt:ro`,
    NGINX_IMAGE,
  ]);
  started = true;
  assert.equal(run.status, 0, run.stderr);
  const portLine = docker(["port", containerName, "8080"]).stdout.split("\n")[0];
  const baseUrl = `http://${portLine.replace(/^0\.0\.0\.0/u, "127.0.0.1")}`;
  await waitForServer(baseUrl);

  // 4. Recorrido: cada ruta debe responder con la política declarada en publicCacheControl.
  const html = await fetchText(`${baseUrl}/desarrollo-seguro/metodologia.html`);
  const stylesheetPath = html.match(/href="(\/app\/assets\/site-[a-f0-9]{16}\.css)"/u)?.[1];
  assert.ok(stylesheetPath, "the generated HTML must reference the fingerprinted stylesheet");

  const routes = [
    "/",
    "/desarrollo-seguro/",
    "/desarrollo-seguro/metodologia.html",
    "/desarrollo-seguro/theme.js",
    "/desarrollo-seguro/badge-widget.js",
    "/desarrollo-seguro/assets/desarrollo-seguro-logo-v1.svg",
    "/app/site.css",
    "/favicon.ico",
    stylesheetPath,
  ];
  for (const route of routes) {
    const response = await fetch(`${baseUrl}${route}`, { redirect: "manual" });
    assert.equal(response.status, 200, `${route} status ${response.status}`);
    assert.equal(
      response.headers.get("cache-control"),
      publicCacheControl(route),
      `${route} cache-control ${response.headers.get("cache-control")}`,
    );
  }

  // 5. Los recursos sin huella revalidan: ETag y 304 con If-None-Match.
  const script = await fetch(`${baseUrl}/desarrollo-seguro/theme.js`);
  const etag = script.headers.get("etag");
  assert.ok(etag, "unfingerprinted resources must carry an ETag");
  await script.arrayBuffer();
  const revalidated = await fetch(`${baseUrl}/desarrollo-seguro/theme.js`, { headers: { "If-None-Match": etag } });
  assert.equal(revalidated.status, 304, "a matching ETag must revalidate without a new body");
  await revalidated.arrayBuffer();

  // 6. El widget del sello conserva su CORP para embeds de terceros; el HTML no cachea con max-age.
  const badge = await fetch(`${baseUrl}/desarrollo-seguro/badge-widget.js`);
  assert.equal(badge.headers.get("cross-origin-resource-policy"), "cross-origin");
  await badge.arrayBuffer();
  const page = await fetch(`${baseUrl}/desarrollo-seguro/metodologia.html`);
  assert.equal(page.headers.get("cache-control"), "no-store");
  assert.ok(page.headers.get("content-security-policy"), "the CSP must still ship with HTML");
  await page.arrayBuffer();
  // 7. security.txt (RFC 9116): texto plano UTF-8 en la raíz, y la imagen de producción lo incluye.
  const securityTxt = await fetch(`${baseUrl}/.well-known/security.txt`, { redirect: "manual" });
  assert.equal(securityTxt.status, 200, `security.txt status ${securityTxt.status}`);
  assert.equal(securityTxt.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(securityTxt.headers.get("cache-control"), publicCacheControl("/.well-known/security.txt"));
  assert.equal(await securityTxt.text(), await readFile(join(repositoryRoot, "docker/security.txt"), "utf8"));
  const dockerfile = await readFile(join(repositoryRoot, "Dockerfile"), "utf8");
  assert.match(dockerfile, /^COPY docker\/security\.txt \/usr\/share\/nginx\/html\/\.well-known\/security\.txt$/mu);
  console.log(`public static caching integration passed against ${NGINX_IMAGE} (${routes.length} routes)`);
} finally {
  if (started) docker(["rm", "--force", "--volumes", containerName]);
  await rm(workDirectory, { recursive: true, force: true });
}

async function fetchText(url) {
  const response = await fetch(url, { redirect: "manual" });
  assert.equal(response.status, 200, `${url} status ${response.status}`);
  return response.text();
}

async function waitForServer(baseUrl) {
  let lastError;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/desarrollo-seguro/`, { redirect: "manual" });
      await response.arrayBuffer();
      if (response.status === 200) return;
      lastError = new Error(`status ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  throw new Error(`nginx did not become ready: ${lastError?.message ?? "unknown"}`);
}
