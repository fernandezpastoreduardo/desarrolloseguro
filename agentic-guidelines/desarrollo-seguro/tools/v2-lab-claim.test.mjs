// Prueba del driver de laboratorio V2: el jobId debe ser UUID (contrato public-audit-v2-browser-run-contract.ts, isUuid).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLabClaim } from "./v2-lab-claim.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

test("jobId del claim de laboratorio es UUID", () => {
  const claim = buildLabClaim("cubbe.es", "https://cubbe.es/");
  assert.match(claim.jobId, UUID);
  assert.match(claim.analysisId, UUID);
});
