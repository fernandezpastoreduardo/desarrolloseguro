import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getPublicAuditCausalRuleRefsV1 } from "./public-audit-causal-rule-catalog-v1.js";
import { parsePublicAuditCaptureDeterministicFactsV2 } from "./public-audit-capture-deterministic-facts-v2.js";
import { parsePublicAuditRunV2 } from "./public-audit-run-v2.js";
import { parsePublicAuditPublicReportV2, parsePublicAuditStoredReportV2 } from "./public-audit-published-report-v2.js";
import { PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1 } from "./public-audit-transparency-v1.js";

const AGGREGATE_URL = new URL("../../test-fixtures/public-audit-v2-browser-aggregate.json", import.meta.url);

/** La peor declaración posible: nota mínima, para que cualquier fuga a la nota global se vea. */
const WORST = {
  measurementVersion: "public-audit-transparency-v1",
  observedAt: "2026-12-25T10:00:00.000Z",
  signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => code === "TR-B5" || code === "TR-B6"
    ? { code, state: "not_measured" }
    : code === "TR-B1"
    ? { code, state: "detected", clicks: { accept: 1, reject: 4, rejectOnFirstLayer: false } }
    : code === "TR-C1" ? { code, state: "detected", count: 900 }
    : code === "TR-B2" || code === "TR-C2" ? { code, state: "detected", count: 3 } : { code, state: "detected" }),
  declaration: null,
};

function load() {
  const aggregate = JSON.parse(readFileSync(AGGREGATE_URL, "utf8")) as { run: unknown; captureFacts: unknown; report: Record<string, unknown> };
  const run = parsePublicAuditRunV2(aggregate.run, { facts: parsePublicAuditCaptureDeterministicFactsV2(aggregate.captureFacts) });
  const context = { run, causalRuleRefs: getPublicAuditCausalRuleRefsV1("public-audit-fact-grouping-v1") };
  return { report: aggregate.report, stored: (input: unknown) => parsePublicAuditStoredReportV2(input, context) };
}

describe("transparencyMeasurement en el informe publicado V2: peso cero", () => {
  it("no cambia nota, rúbrica, cobertura, estado ni ningún otro campo", () => {
    const { report, stored } = load();
    const without = stored(report);
    const { transparencyMeasurement, ...rest } = stored({ ...report, transparencyMeasurement: WORST });

    expect(transparencyMeasurement).toEqual(WORST);
    expect(rest).toEqual(without);
    expect(without).not.toHaveProperty("transparencyMeasurement");
  });

  it("el parser público lo admite con el mismo resultado", () => {
    const { report, stored } = load();
    const published = stored(report);
    const { transparencyMeasurement, ...rest } = parsePublicAuditPublicReportV2({ ...published, transparencyMeasurement: WORST });

    expect(transparencyMeasurement).toEqual(WORST);
    expect(rest).toEqual(parsePublicAuditPublicReportV2(published));
  });

  it("rechaza el informe con una declaración que lleve nombres", () => {
    const { report, stored } = load();
    expect(() => stored({ ...report, transparencyMeasurement: { ...WORST, partnerNames: ["x"] } }))
      .toThrow("public_audit_published_report_v2_invalid");
  });
});
