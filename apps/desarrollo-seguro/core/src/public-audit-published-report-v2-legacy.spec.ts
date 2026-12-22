import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getPublicAuditCausalRuleRefsV1 } from "./public-audit-causal-rule-catalog-v1.js";
import { parsePublicAuditCaptureDeterministicFactsV2 } from "./public-audit-capture-deterministic-facts-v2.js";
import { parsePublicAuditRunV2 } from "./public-audit-run-v2.js";
import { parsePublicAuditStoredReportV2 } from "./public-audit-published-report-v2.js";

/** Informe V2 real guardado antes de `consentStage`, `scoreV3` y `nonExemptCookiesBeforeChoice` (E6). */
const LEGACY_AGGREGATE_URL = new URL("../../test-fixtures/public-audit-v2-browser-aggregate.json", import.meta.url);
const NEW_FIELDS = ["consentStage", "scoreV3", "nonExemptCookiesBeforeChoice"] as const;

function legacyAggregate(): { run: unknown; captureFacts: unknown; report: Record<string, unknown> } {
  return JSON.parse(readFileSync(LEGACY_AGGREGATE_URL, "utf8"));
}

describe("E6: informe V2 publicado antes de las banderas nuevas", () => {
  it("el fixture no contiene los campos nuevos", () => {
    const serialized = JSON.stringify(legacyAggregate().report);
    for (const field of NEW_FIELDS) {
      expect(serialized).not.toContain(`"${field}"`);
    }
  });

  it("el parser de core acepta el informe antiguo sin añadir campos nuevos", () => {
    const aggregate = legacyAggregate();
    const captureFacts = parsePublicAuditCaptureDeterministicFactsV2(aggregate.captureFacts);
    const run = parsePublicAuditRunV2(aggregate.run, { facts: captureFacts });

    const report = parsePublicAuditStoredReportV2(aggregate.report, {
      run,
      causalRuleRefs: getPublicAuditCausalRuleRefsV1("public-audit-fact-grouping-v1"),
    });

    expect(report.policyVersion).toBe("public-audit-published-report-v2");
    for (const field of NEW_FIELDS) {
      expect(report).not.toHaveProperty(field);
    }
  });
});
