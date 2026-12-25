import assert from "node:assert/strict";
import { test } from "node:test";
import {
  IMMUTABLE_CACHE_CONTROL,
  NO_STORE_CACHE_CONTROL,
  REVALIDATE_CACHE_CONTROL,
  isFingerprintedAssetPath,
  publicCacheControl,
} from "./public-cache-policy.mjs";

test("assets with a content fingerprint are immutable", () => {
  assert.equal(publicCacheControl("/app/assets/index-AbC12_xy.js"), IMMUTABLE_CACHE_CONTROL);
  assert.equal(publicCacheControl("/app/assets/index-AbC12_xy.css"), IMMUTABLE_CACHE_CONTROL);
  assert.equal(publicCacheControl("/app/assets/site-0123456789abcdef.css"), IMMUTABLE_CACHE_CONTROL);
  assert.equal(publicCacheControl("/app/assets/ROUTE-0123456789abcdef.JS"), IMMUTABLE_CACHE_CONTROL);
});

test("the app entry, the plain stylesheet alias and SPA fallbacks are never stored", () => {
  for (const pathname of ["/app/", "/app/index.html", "/app/site.css", "/app/v2/"]) {
    assert.equal(publicCacheControl(pathname), NO_STORE_CACHE_CONTROL, pathname);
  }
});

test("HTML and the public root are never stored", () => {
  for (const pathname of ["/", "/desarrollo-seguro/", "/desarrollo-seguro/metodologia.html", "/desarrollo-seguro/actualidad/brechas-2026.HTML"]) {
    assert.equal(publicCacheControl(pathname), NO_STORE_CACHE_CONTROL, pathname);
  }
});

test("the root favicon is revalidated like any unfingerprinted public resource", () => {
  assert.equal(publicCacheControl("/favicon.ico"), REVALIDATE_CACHE_CONTROL);
});

test("public resources without a fingerprint must be revalidated", () => {
  for (const pathname of [
    "/desarrollo-seguro/theme.js",
    "/desarrollo-seguro/badge-widget.js",
    "/desarrollo-seguro/assets/desarrollo-seguro-logo-v1.svg",
    "/desarrollo-seguro/assets/home/area-method.webp",
  ]) {
    assert.equal(publicCacheControl(pathname), REVALIDATE_CACHE_CONTROL, pathname);
  }
});

test("only content-fingerprinted app assets qualify for immutable caching", () => {
  assert.equal(isFingerprintedAssetPath("/app/assets/index.js"), false, "no fingerprint");
  assert.equal(isFingerprintedAssetPath("/app/assets/logo-abc.png"), false, "images are not covered by the pattern");
  assert.equal(isFingerprintedAssetPath("/desarrollo-seguro/assets/x-0123456789.js"), false, "public prefix is not app");
  assert.notEqual(publicCacheControl("/app/assets/index.js"), IMMUTABLE_CACHE_CONTROL);
  assert.notEqual(publicCacheControl("/desarrollo-seguro/theme-0123456789.js"), IMMUTABLE_CACHE_CONTROL);
});
