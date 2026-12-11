import assert from "node:assert/strict";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import reportFixture from "./fixtures/public-audit-report-v2.json" with { type: "json" };
import {
  encodeLighthouseResponse,
  resolveLighthouseAssetPath,
  lighthouseMimeType,
  resolveLighthouseFixtureResponse,
} from "./lighthouse-static-server.mjs";

const DIST_DIRECTORY = "/workspace/apps/desarrollo-seguro/web/dist";
test("serves only the fixed synthetic public report and its empty history", () => {
  const report = resolveLighthouseFixtureResponse(
    "/api/desarrollo-seguro/v1/public-audit/reports/123e4567-e89b-42d3-a456-426614174200",
    reportFixture,
  );
  assert.equal(report?.statusCode, 200);
  assert.equal(report?.contentType, "application/json; charset=utf-8");
  assert.deepEqual(JSON.parse(report.body.toString("utf8")), reportFixture);

  const history = resolveLighthouseFixtureResponse(
    "/api/desarrollo-seguro/v1/public-audit/domains/example.org/history",
    reportFixture,
  );
  assert.equal(history?.statusCode, 200);
  assert.deepEqual(JSON.parse(history.body.toString("utf8")), []);
});

test("does not emulate arbitrary reports, hostnames, or API paths", () => {
  assert.equal(resolveLighthouseFixtureResponse(
    "/api/desarrollo-seguro/v1/public-audit/reports/123e4567-e89b-42d3-a456-426614174201",
    reportFixture,
  ), null);
  assert.equal(resolveLighthouseFixtureResponse(
    "/api/desarrollo-seguro/v1/public-audit/domains/other.example/history",
    reportFixture,
  ), null);
  assert.equal(resolveLighthouseFixtureResponse("/api/health", reportFixture), null);
  assert.equal(resolveLighthouseFixtureResponse(
    "https://external.example/api/desarrollo-seguro/v1/public-audit/reports/123e4567-e89b-42d3-a456-426614174200",
    reportFixture,
  ), null);
  assert.equal(resolveLighthouseFixtureResponse(
    "/api/desarrollo-seguro/v1/public-audit/reports/123e4567-e89b-42d3-a456-426614174200?debug=true",
    reportFixture,
  ), null);
});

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
