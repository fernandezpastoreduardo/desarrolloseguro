import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:https";
import { gunzipSync } from "node:zlib";
import { lighthouseApiFixtures } from "./lighthouse-api-fixtures.mjs";
import {
  createLighthouseStaticServer,
  encodeLighthouseResponse,
  readGeneratedContentSecurityPolicy,
  resolveLighthouseAssetPath,
  resolveLighthouseRoute,
  lighthouseMimeType,
} from "./lighthouse-static-server.mjs";

const DIST_DIRECTORY = "/workspace/apps/desarrollo-seguro/web/dist";

test("maps the app root and public assets to the built distribution", () => {
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/app/"), `${DIST_DIRECTORY}/index.html`);
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/app/assets/index-abc123.js"), `${DIST_DIRECTORY}/assets/index-abc123.js`);
});

test("rejects paths outside the app base and encoded traversal", () => {
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/api/health"), null);
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/app/%2e%2e/%2e%2e/etc/passwd"), null);
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/app/assets%2f..%2fsecret"), null);
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/app/%E0%A4%A"), null);
});

test("assigns browser MIME types to built assets", () => {
  assert.equal(lighthouseMimeType("index.html"), "text/html; charset=utf-8");
  assert.equal(lighthouseMimeType("bundle.js"), "text/javascript; charset=utf-8");
  assert.equal(lighthouseMimeType("styles.css"), "text/css; charset=utf-8");
  assert.equal(lighthouseMimeType("unknown.bin"), "application/octet-stream");
});

test("matches production gzip negotiation for text assets and keeps response metadata accurate", async () => {
  const source = Buffer.from("<!doctype html><main>Desarrollo Seguro</main>");
  const response = await encodeLighthouseResponse(
    "text/html; charset=utf-8",
    "br, gzip;q=0.8",
    source,
  );

  assert.equal(response.contentEncoding, "gzip");
  assert.equal(response.vary, "Accept-Encoding");
  assert.equal(response.contentLength, response.body.length);
  assert.deepEqual(gunzipSync(response.body), source);
});

test("does not compress when gzip is disabled, has an invalid quality, or the asset is binary", async () => {
  const source = Buffer.from([0, 1, 2, 3, 255]);

  const disabled = await encodeLighthouseResponse("text/css; charset=utf-8", "gzip;q=0", source);
  const invalidQuality = await encodeLighthouseResponse("text/css; charset=utf-8", "gzip;q=not-a-number", source);
  const missingQuality = await encodeLighthouseResponse("text/css; charset=utf-8", "gzip;q", source);
  const excessiveQuality = await encodeLighthouseResponse("text/css; charset=utf-8", "gzip;q=1.5", source);
  const binary = await encodeLighthouseResponse("image/webp", "gzip", source);

  assert.equal(disabled.contentEncoding, undefined);
  assert.equal(invalidQuality.contentEncoding, undefined);
  assert.equal(missingQuality.contentEncoding, undefined);
  assert.equal(excessiveQuality.contentEncoding, undefined);
  assert.equal(binary.contentEncoding, undefined);
  assert.deepEqual(disabled.body, source);
  assert.deepEqual(invalidQuality.body, source);
  assert.deepEqual(missingQuality.body, source);
  assert.deepEqual(excessiveQuality.body, source);
  assert.deepEqual(binary.body, source);
  assert.equal(disabled.contentLength, source.length);
  assert.equal(invalidQuality.contentLength, source.length);
  assert.equal(missingQuality.contentLength, source.length);
  assert.equal(excessiveQuality.contentLength, source.length);
  assert.equal(binary.contentLength, source.length);
});

test("maps the public home to its own directory without SPA fallback", () => {
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/desarrollo-seguro/"), `${DIST_DIRECTORY}/desarrollo-seguro/index.html`);
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/desarrollo-seguro/actualidad/brechas-2026.html"), `${DIST_DIRECTORY}/desarrollo-seguro/actualidad/brechas-2026.html`);
  assert.equal(resolveLighthouseRoute(DIST_DIRECTORY, "/desarrollo-seguro/").spaFallback, false);
  assert.equal(resolveLighthouseRoute(DIST_DIRECTORY, "/app/").spaFallback, true);
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/desarrollo-seguro/%2e%2e/%2e%2e/secret"), null);
  assert.equal(resolveLighthouseAssetPath(DIST_DIRECTORY, "/desarrollo-seguro/..%2f..%2fsecret"), null);
});

function fetchHttps(port, path, method = "GET") {
  return new Promise((resolveFetch, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method, rejectUnauthorized: false }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolveFetch({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.once("error", reject);
    req.end();
  });
}

test("serves the home and app routes from the built distribution with the right fallback", async () => {
  const workdir = mkdtempSync(join(tmpdir(), "ds-lighthouse-static-test-"));
  const dist = join(workdir, "dist");
  mkdirSync(join(dist, "desarrollo-seguro"), { recursive: true });
  writeFileSync(join(dist, "index.html"), "<!doctype html>APP");
  writeFileSync(join(dist, "desarrollo-seguro", "index.html"), "<!doctype html>HOME");
  const keyPath = join(workdir, "key.pem");
  const certPath = join(workdir, "cert.pem");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyPath, "-out", certPath,
    "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-days", "1",
  ], { stdio: "ignore" });
  const server = createLighthouseStaticServer({
    distDirectory: dist,
    key: readFileSync(keyPath),
    cert: readFileSync(certPath),
  });
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const { port } = server.address();
  try {
    const home = await fetchHttps(port, "/desarrollo-seguro/");
    assert.equal(home.status, 200);
    assert.equal(home.body, "<!doctype html>HOME");
    const missingHomePage = await fetchHttps(port, "/desarrollo-seguro/no-existe.html");
    assert.equal(missingHomePage.status, 404);
    const app = await fetchHttps(port, "/app/no-existe");
    assert.equal(app.status, 200);
    assert.equal(app.body, "<!doctype html>APP");
  } finally {
    await new Promise((resolveClose) => server.close(() => resolveClose()));
  }
});

test("serves only the two V2 API fixtures with no-store and keeps every other /api/ route at 404", async () => {
  const workdir = mkdtempSync(join(tmpdir(), "ds-lighthouse-api-test-"));
  const dist = join(workdir, "dist");
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, "index.html"), "<!doctype html>APP");
  const keyPath = join(workdir, "key.pem");
  const certPath = join(workdir, "cert.pem");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyPath, "-out", certPath,
    "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-days", "1",
  ], { stdio: "ignore" });
  const server = createLighthouseStaticServer({
    distDirectory: dist,
    key: readFileSync(keyPath),
    cert: readFileSync(certPath),
    apiFixtures: lighthouseApiFixtures(),
  });
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const { port } = server.address();
  const root = "/api/desarrollo-seguro/v1/public-audit-v2";
  const reportId = "123e4567-e89b-42d3-a456-426614174200";
  const jobId = "123e4567-e89b-42d3-a456-426614174299";
  try {
    const report = await fetchHttps(port, `${root}/reports/${reportId}`);
    assert.equal(report.status, 200);
    assert.equal(report.headers["cache-control"], "no-store");
    assert.equal(report.headers["content-type"], "application/json; charset=utf-8");
    assert.equal(JSON.parse(report.body).reportId, reportId);

    const job = await fetchHttps(port, `${root}/domains/example.org/jobs/${jobId}`);
    assert.equal(job.status, 200);
    assert.equal(job.headers["cache-control"], "no-store");
    assert.equal(JSON.parse(job.body).state, "running");

    const head = await fetchHttps(port, `${root}/reports/${reportId}`, "HEAD");
    assert.equal(head.status, 200);
    assert.equal(head.body, "");

    for (const path of [
      `${root}/reports/123e4567-e89b-42d3-a456-426614174201`,
      `${root}/domains/example.org/jobs/123e4567-e89b-42d3-a456-426614174201`,
      `${root}/domains/otro.example/jobs/${jobId}`,
      `${root}/domains/example.org/history`,
      "/api/desarrollo-seguro/v1/health",
    ]) {
      assert.equal((await fetchHttps(port, path)).status, 404, path);
    }
    assert.equal((await fetchHttps(port, `${root}/reports/${reportId}`, "POST")).status, 405);
  } finally {
    await new Promise((resolveClose) => server.close(() => resolveClose()));
  }
});

test("sends the generated Content-Security-Policy like production nginx, and none when the build has no policy file", async () => {
  const workdir = mkdtempSync(join(tmpdir(), "ds-lighthouse-csp-test-"));
  const dist = join(workdir, "dist");
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, "index.html"), "<!doctype html>APP");
  assert.equal(readGeneratedContentSecurityPolicy(dist), undefined);
  writeFileSync(join(dist, "nginx-security-headers.conf"), `add_header Content-Security-Policy "default-src 'self'; script-src 'sha256-abc' 'strict-dynamic'" always;\n`);
  assert.equal(readGeneratedContentSecurityPolicy(dist), "default-src 'self'; script-src 'sha256-abc' 'strict-dynamic'");
  writeFileSync(join(dist, "nginx-security-headers.conf"), "add_header X-Other nope always;\n");
  assert.throws(() => readGeneratedContentSecurityPolicy(dist), /lighthouse_csp_header_unreadable/);
  writeFileSync(join(dist, "nginx-security-headers.conf"), `add_header Content-Security-Policy "default-src 'self'" always;\n`);
  const keyPath = join(workdir, "key.pem");
  const certPath = join(workdir, "cert.pem");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyPath, "-out", certPath,
    "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-days", "1",
  ], { stdio: "ignore" });
  const server = createLighthouseStaticServer({ distDirectory: dist, key: readFileSync(keyPath), cert: readFileSync(certPath) });
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  try {
    const app = await fetchHttps(server.address().port, "/app/");
    assert.equal(app.headers["content-security-policy"], "default-src 'self'");
  } finally {
    await new Promise((resolveClose) => server.close(() => resolveClose()));
  }
});
