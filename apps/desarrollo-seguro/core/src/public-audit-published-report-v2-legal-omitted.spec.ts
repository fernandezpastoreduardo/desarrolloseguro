import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createPublicAuditCausalValidationV1 } from "./public-audit-causal-validation-v1.js";
import { parsePublicAuditCaptureDeterministicFactsV2 } from "./public-audit-capture-deterministic-facts-v2.js";
import {
  parsePublicAuditPublicReportV2,
  parsePublicAuditPublishedReportV2,
  parsePublicAuditStoredReportV2,
} from "./public-audit-published-report-v2.js";
import { parsePublicAuditRunV2, type PublicAuditRunV2 } from "./public-audit-run-v2.js";

/** AMT2: el contrato V2 acepta un informe sin `legalConsequences` y sigue aceptando informes antiguos con cuantías. */
const FIXTURE_URL = new URL("../../test-fixtures/public-audit-v2-browser-aggregate.json", import.meta.url);
const CAUSAL = createPublicAuditCausalValidationV1();

type Aggregate = {
  run: unknown;
  captureFacts: unknown;
  report: Record<string, unknown> & { reportId: string; legalConsequences: unknown[] };
};

function loadAggregate(): Aggregate {
  return JSON.parse(readFileSync(FIXTURE_URL, "utf8")) as Aggregate;
}

function runOf(input: Aggregate): PublicAuditRunV2 {
  return parsePublicAuditRunV2(input.run, {
    facts: parsePublicAuditCaptureDeterministicFactsV2(input.captureFacts),
  });
}

describe("AMT2 · informe V2 sin legalConsequences", () => {
  it("acepta un informe sin legalConsequences en los tres parsers y no lo devuelve", () => {
    const input = loadAggregate();
    const run = runOf(input);
    const report: Record<string, unknown> = structuredClone(input.report);
    delete report.legalConsequences;
    const stored = { run, causalRuleRefs: CAUSAL.causalRuleRefs };

    expect(() => parsePublicAuditPublicReportV2(report)).not.toThrow();
    expect(() => parsePublicAuditPublishedReportV2(report, { ...stored, validateCausalGroup: CAUSAL.validateCausalGroup })).not.toThrow();
    const parsed = parsePublicAuditStoredReportV2(report, stored);
    expect(parsed).not.toHaveProperty("legalConsequences");
    expect(parsed.reportId).toBe(input.report.reportId);
  });

  it("sigue aceptando un informe antiguo con legalConsequences y devuelve su contenido intacto", () => {
    const input = loadAggregate();
    const run = runOf(input);
    const stored = { run, causalRuleRefs: CAUSAL.causalRuleRefs };

    expect(input.report.legalConsequences.length).toBeGreaterThan(0);
    expect(parsePublicAuditStoredReportV2(input.report, stored).legalConsequences).toEqual(input.report.legalConsequences);
    expect(parsePublicAuditPublicReportV2(input.report).legalConsequences).toEqual(input.report.legalConsequences);
  });
});
