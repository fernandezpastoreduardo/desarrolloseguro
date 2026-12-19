import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createPublicAuditCausalValidationV1 } from "./public-audit-causal-validation-v1.js";
import { parsePublicAuditCaptureDeterministicFactsV2 } from "./public-audit-capture-deterministic-facts-v2.js";
import { publishDeterministicMeasurementsV1 } from "./public-audit-published-deterministic-measurements-v1.js";
import {
  parsePublicAuditPublicReportV2,
  parsePublicAuditPublishedReportV2,
  parsePublicAuditStoredReportV2,
} from "./public-audit-published-report-v2.js";
import { parsePublicAuditRunV2, type PublicAuditRunV2 } from "./public-audit-run-v2.js";

/**
 * Informe V2 completo con hechos de navegador antes de la elección (cookies, web storage, peticiones a terceros) y
 * hallazgo legal. El agregado lo genera el worker (`worker/src/public-audit-browser-aggregate-fixture-v2.spec.ts`).
 */

type Row = Record<string, unknown>;
type Aggregate = {
  run: unknown;
  captureFacts: unknown;
  report: { reportId: string; summaryCode: string; deterministicMeasurements: { evidence: Row[] } & Record<string, unknown> } & Record<string, unknown>;
};

const FIXTURE_URL = new URL("../../test-fixtures/public-audit-v2-browser-aggregate.json", import.meta.url);
const CAUSAL = createPublicAuditCausalValidationV1();
const SOURCE: Aggregate = JSON.parse(readFileSync(FIXTURE_URL, "utf8"));

function aggregate(): Aggregate {
  return structuredClone(SOURCE);
}

function runOf(input: Aggregate): PublicAuditRunV2 {
  return parsePublicAuditRunV2(input.run, {
    facts: parsePublicAuditCaptureDeterministicFactsV2(input.captureFacts),
  });
}

const publishedContext = (run: PublicAuditRunV2) => ({
  run,
  causalRuleRefs: CAUSAL.causalRuleRefs,
  validateCausalGroup: CAUSAL.validateCausalGroup,
});
const storedContext = (run: PublicAuditRunV2) => ({ run, causalRuleRefs: CAUSAL.causalRuleRefs });

function rowsOf(report: Aggregate["report"], kind: string): Row[] {
  return report.deterministicMeasurements.evidence.filter((row) => row.kind === kind);
}

/** Every entry point that receives a published report must reject the same invalid payload. */
function expectRejectedByEveryParser(run: PublicAuditRunV2, report: unknown) {
  expect(() => parsePublicAuditPublicReportV2(report)).toThrow();
  expect(() => parsePublicAuditStoredReportV2(report, storedContext(run))).toThrow();
  expect(() => parsePublishedFor(report, run)).toThrow();
}

function parsePublishedFor(report: unknown, run: PublicAuditRunV2) {
  return parsePublicAuditPublishedReportV2(report, publishedContext(run));
}

describe("public audit published report V2 with browser facts", () => {
  it("round-trips the complete report through the public, stored and causal parsers", () => {
    const input = aggregate();
    const run = runOf(input);

    const publicReport = parsePublicAuditPublicReportV2(input.report);
    const storedReport = parsePublicAuditStoredReportV2(input.report, storedContext(run));
    const publishedReport = parsePublishedFor(input.report, run);

    for (const parsed of [publicReport, storedReport, publishedReport]) {
      expect(parsed.reportId).toBe(input.report.reportId);
      expect(parsed.summaryCode).toBe("confirmed_legal_violation");
      expect(parsed.findings.map((finding) => finding.findingCode)).toContain("tracking_storage_before_choice");
      expect(parsed.deterministicMeasurements).toEqual(input.report.deterministicMeasurements);
      expect(parsed.evidence.map((row) => row.type)).toEqual(expect.arrayContaining(["cookie", "web_storage", "third_party_request"]));
    }
    expect(storedReport).toEqual(publicReport);
    expect(publishedReport).toEqual(publicReport);
  });

  it("publishes browser rows without catalogVersion and keeps unrecognized storage keys as labels", () => {
    const input = aggregate();
    const run = runOf(input);
    const serialized = JSON.stringify(input.report);

    expect(serialized).not.toContain("synthetic-catalog-v1");
    expect(serialized).not.toContain("consent-state");
    expect(serialized).toContain("clave no reconocida #1");
    expect(JSON.stringify(run.deterministicMeasurements)).toContain("synthetic-catalog-v1");
    expect(publishDeterministicMeasurementsV1(run.deterministicMeasurements)).toEqual(input.report.deterministicMeasurements);
  });

  it("keeps reading complete reports published before completedProofs existed, deriving the proofs conservatively", () => {
    const LEGACY_REF = "c0000000-0000-4000-8000-000000000030";
    for (const [status, expected] of [["measured", ["stored", "repeated"]], ["not_measured_budget", []]] as const) {
      const input = aggregate();
      const run = runOf(input);
      // Fila `identifier_measurement` con la forma anterior al campo `completedProofs` (informes del 2026-12-19).
      (input.report.evidence as Row[]).push({
        evidenceRef: LEGACY_REF, type: "identifier_measurement", phase: "before_consent",
        observedAt: "2026-12-16T10:00:01.000Z", status,
      });

      const publicReport = parsePublicAuditPublicReportV2(input.report);
      const storedReport = parsePublicAuditStoredReportV2(input.report, storedContext(run));
      const publishedReport = parsePublishedFor(input.report, run);

      for (const parsed of [publicReport, storedReport, publishedReport]) {
        expect(parsed.reportId).toBe(input.report.reportId);
        expect(parsed.evidence.find((row) => row.evidenceRef === LEGACY_REF)).toEqual({
          evidenceRef: LEGACY_REF, type: "identifier_measurement", phase: "before_consent",
          observedAt: "2026-12-16T10:00:01.000Z", status, completedProofs: [...expected],
        });
      }
    }
  });

  it("keeps the internal causal check on the complete measurement that carries catalogVersion", () => {
    const input = aggregate();
    const run = runOf(input);
    const validateCausalGroup = () => false;

    expect(() => parsePublicAuditPublishedReportV2(input.report, {
      ...publishedContext(run), validateCausalGroup,
    })).toThrow();
    expect(() => parsePublicAuditStoredReportV2(input.report, storedContext(run))).not.toThrow();
  });

  it("rejects a published browser row that carries catalogVersion in its recognition", () => {
    const input = aggregate();
    const run = runOf(input);
    const cookie = rowsOf(input.report, "cookie").find((row) => row.recognition !== null)!;
    cookie.recognition = { ...(cookie.recognition as Row), catalogVersion: "synthetic-catalog-v1" };

    expectRejectedByEveryParser(run, input.report);
  });

  it("rejects an unknown browser row kind", () => {
    const input = aggregate();
    const run = runOf(input);
    input.report.deterministicMeasurements.evidence.push({
      ...rowsOf(input.report, "cookie")[0], kind: "cookie_value",
    });

    expectRejectedByEveryParser(run, input.report);
  });

  it("rejects extra fields in a browser row, such as a value or URL", () => {
    const input = aggregate();
    const run = runOf(input);
    rowsOf(input.report, "third_party_request")[0].requestUrl = "https://ads.example.net/pixel?id=secret";

    expectRejectedByEveryParser(run, input.report);
  });

  it("rejects a malformed browser row (invalid enumeration and wrong checkpoint)", () => {
    const badSameSite = aggregate();
    rowsOf(badSameSite.report, "cookie")[0].sameSite = "sometimes";
    expectRejectedByEveryParser(runOf(badSameSite), badSameSite.report);

    const afterAction = aggregate();
    rowsOf(afterAction.report, "web_storage")[0].checkpoint = "after_action";
    expectRejectedByEveryParser(runOf(afterAction), afterAction.report);
  });

  it("rejects an unrecognized storage key published with its real name", () => {
    const input = aggregate();
    const run = runOf(input);
    const unrecognized = rowsOf(input.report, "web_storage").find((row) => row.recognition === null)!;
    unrecognized.keyName = "consent-state";

    expect(() => parsePublicAuditPublicReportV2(input.report)).toThrow();
    expect(() => parsePublicAuditStoredReportV2(input.report, storedContext(run))).toThrow();
  });

  it("accepts a browser row measured after rejecting (rejected/after_action) and rejects other phase/checkpoint pairs", () => {
    const rejectedRow = (overrides: Row): Row => ({
      ...rowsOf(SOURCE.report, "cookie")[0],
      evidenceRef: "7d1f0c3e-2b8a-4c5d-9e6f-1a2b3c4d5e6f",
      ...overrides,
    });

    const accepted = aggregate();
    accepted.report.deterministicMeasurements.evidence.push(rejectedRow({ phase: "rejected", checkpoint: "after_action" }));
    expect(() => parsePublicAuditPublicReportV2(accepted.report)).not.toThrow();

    for (const overrides of [
      { phase: "rejected", checkpoint: "initial" },
      { phase: "before_consent", checkpoint: "after_action" },
      { phase: "accepted", checkpoint: "after_action" },
      { phase: "withdrawn", checkpoint: "after_reload" },
    ]) {
      const invalid = aggregate();
      invalid.report.deterministicMeasurements.evidence.push(rejectedRow(overrides));
      expect(() => parsePublicAuditPublicReportV2(invalid.report), JSON.stringify(overrides)).toThrow();
    }
  });

  it("rejects a published browser row that does not match the run measurement", () => {
    const input = aggregate();
    const run = runOf(input);
    input.report.deterministicMeasurements.evidence.push({
      ...rowsOf(input.report, "third_party_request")[0], statusCode: 404,
    });

    expect(() => parsePublicAuditStoredReportV2(input.report, storedContext(run))).toThrow();
    expect(() => parsePublishedFor(input.report, run)).toThrow();
  });
});
