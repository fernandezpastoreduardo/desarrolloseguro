import assert from "node:assert/strict";
import { test } from "node:test";
import { fingerprintStylesheetName } from "./build-public-site-assets.mjs";

test("the public stylesheet name is a 16 hex content fingerprint", () => {
  assert.match(fingerprintStylesheetName("body{color:#000}"), /^site-[a-f0-9]{16}\.css$/u);
});

test("the fingerprint changes when the served CSS changes and stays stable otherwise", () => {
  const before = fingerprintStylesheetName("body{color:#000}");
  assert.equal(fingerprintStylesheetName("body{color:#000}"), before);
  assert.notEqual(fingerprintStylesheetName("body{color:#111}"), before);
});
