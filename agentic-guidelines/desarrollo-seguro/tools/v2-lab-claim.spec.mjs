// Prueba sin red: la petición del laboratorio debe llevar jobId UUID (el worker rechaza otros formatos).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLabClaim } from "./v2-lab-claim.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("el jobId del claim es un UUID", () => {
  const claim = buildLabClaim("example.org", "https://example.org/");
  assert.match(claim.jobId, UUID);
  assert.match(claim.analysisId, UUID);
  assert.equal(claim.hostname, "example.org");
  assert.equal(claim.targetUrl, "https://example.org/");
});
