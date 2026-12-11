import assert from "node:assert/strict";
import test from "node:test";
import reportFixture from "./fixtures/public-audit-report-v2.json" with { type: "json" };
import { parsePublicAuditPublicReportV2 } from "../apps/desarrollo-seguro/core/dist/public-audit-published-report-v2.js";

test("the local Lighthouse report fixture passes the strict public V2 parser", () => {
  const report = parsePublicAuditPublicReportV2(reportFixture);

  assert.equal(report.policyVersion, "public-audit-published-report-v2");
  assert.equal(report.reportId, "123e4567-e89b-42d3-a456-426614174200");
  assert.equal(report.hostname, "example.org");
  assert.equal(report.finalHostname, "www.example.org");
});
