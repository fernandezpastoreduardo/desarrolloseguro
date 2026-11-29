import assert from "node:assert/strict";
import test from "node:test";
import { resolveLighthouseAssetPath, lighthouseMimeType } from "./lighthouse-static-server.mjs";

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
