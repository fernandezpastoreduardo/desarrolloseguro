import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:https";
import { gunzipSync } from "node:zlib";
import {
  createLighthouseStaticServer,
  encodeLighthouseResponse,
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

function fetchHttps(port, path) {
  return new Promise((resolveFetch, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method: "GET", rejectUnauthorized: false }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolveFetch({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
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
