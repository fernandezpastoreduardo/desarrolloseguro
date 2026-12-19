import { describe, expect, it } from "vitest";
import * as core from "./index.js";
import {
  parsePublicAuditPerformanceMeasurementV1,
  parsePublicAuditPerformanceMeasurementsV1,
} from "./public-audit-performance-measurement-parser-v1.js";

describe("core exports for the performance measurement parser", () => {
  it("exposes both parsers from the index", () => {
    expect(core.parsePublicAuditPerformanceMeasurementV1).toBe(parsePublicAuditPerformanceMeasurementV1);
    expect(core.parsePublicAuditPerformanceMeasurementsV1).toBe(parsePublicAuditPerformanceMeasurementsV1);
  });
});

const EVIDENCE_MOBILE = "123e4567-e89b-42d3-a456-426614174301";
const EVIDENCE_DESKTOP = "123e4567-e89b-42d3-a456-426614174302";
const OBSERVED_AT = "2026-12-19T10:00:00.000Z";

const MEASURED_METRICS = {
  fcpMs: 1_250.5,
  lcpMs: 2_100,
  tbtMs: 180,
  cls: 0.05,
  ttfbMs: 320,
  transferBytes: 1_500_000,
};

const NULL_METRICS = {
  fcpMs: null,
  lcpMs: null,
  tbtMs: null,
  cls: null,
  ttfbMs: null,
  transferBytes: null,
};

function measuredRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    evidenceRef: EVIDENCE_MOBILE,
    profile: "mobile",
    throttling: "mobile_slow_4g_cpu4x",
    status: "measured",
    observedAt: OBSERVED_AT,
    metrics: { ...MEASURED_METRICS },
    score: 88,
    scoringVersion: "scan-performance-v1",
    ...overrides,
  };
}

function notMeasuredRow(status: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    evidenceRef: EVIDENCE_DESKTOP,
    profile: "desktop",
    throttling: "none",
    status,
    observedAt: OBSERVED_AT,
    metrics: { ...NULL_METRICS },
    score: null,
    scoringVersion: "scan-performance-v1",
    ...overrides,
  };
}

describe("public audit performance measurement contract v1", () => {
  it("accepts a measured row for each profile with its fixed throttling", () => {
    expect(parsePublicAuditPerformanceMeasurementV1(measuredRow())).toEqual({
      evidenceRef: EVIDENCE_MOBILE,
      profile: "mobile",
      throttling: "mobile_slow_4g_cpu4x",
      status: "measured",
      observedAt: OBSERVED_AT,
      metrics: MEASURED_METRICS,
      score: 88,
      scoringVersion: "scan-performance-v1",
    });
    expect(parsePublicAuditPerformanceMeasurementV1(measuredRow({
      evidenceRef: EVIDENCE_DESKTOP,
      profile: "desktop",
      throttling: "none",
    }))).toMatchObject({ profile: "desktop", throttling: "none", status: "measured" });
  });

  it("accepts not_measured_budget and not_measured_failed rows with null metrics and null score", () => {
    for (const status of ["not_measured_budget", "not_measured_failed"]) {
      expect(parsePublicAuditPerformanceMeasurementV1(notMeasuredRow(status))).toEqual({
        evidenceRef: EVIDENCE_DESKTOP,
        profile: "desktop",
        throttling: "none",
        status,
        observedAt: OBSERVED_AT,
        metrics: NULL_METRICS,
        score: null,
        scoringVersion: "scan-performance-v1",
      });
    }
  });

  it("accepts a measured row at the range limits", () => {
    const row = measuredRow({
      metrics: { fcpMs: 0, lcpMs: 60_000, tbtMs: 0, cls: 10, ttfbMs: 60_000, transferBytes: 24 * 1024 * 1024 },
      score: 0,
    });
    expect(parsePublicAuditPerformanceMeasurementV1(row).status).toBe("measured");
    expect(parsePublicAuditPerformanceMeasurementV1(measuredRow({ score: 100 })).status).toBe("measured");
  });

  it("rejects extra and missing top-level keys", () => {
    const row = measuredRow();
    expect(() => parsePublicAuditPerformanceMeasurementV1({ ...row, url: "https://example.test/a.js" })).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementV1({ ...row, note: "texto libre" })).toThrow();
    const { observedAt: _omitted, ...missing } = row;
    void _omitted;
    expect(() => parsePublicAuditPerformanceMeasurementV1(missing)).toThrow();
  });

  it("rejects extra and missing metric keys", () => {
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({
      metrics: { ...MEASURED_METRICS, speedIndexMs: 900 },
    }))).toThrow();
    const { cls: _omitted, ...withoutCls } = MEASURED_METRICS;
    void _omitted;
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({ metrics: withoutCls }))).toThrow();
  });

  it("rejects values outside the approved ranges", () => {
    const bad: Array<Partial<typeof MEASURED_METRICS>> = [
      { fcpMs: -1 },
      { lcpMs: 60_001 },
      { tbtMs: -0.5 },
      { ttfbMs: 60_001 },
      { cls: -0.01 },
      { cls: 10.01 },
      { transferBytes: -1 },
      { transferBytes: 24 * 1024 * 1024 + 1 },
      { transferBytes: 1.5 },
    ];
    for (const metrics of bad) {
      expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({
        metrics: { ...MEASURED_METRICS, ...metrics },
      }))).toThrow();
    }
  });

  it("rejects NaN and Infinity in metrics", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({
        metrics: { ...MEASURED_METRICS, lcpMs: value },
      }))).toThrow();
      expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({
        metrics: { ...MEASURED_METRICS, cls: value },
      }))).toThrow();
    }
  });

  it("rejects a measured row with any null metric", () => {
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({
      metrics: { ...MEASURED_METRICS, fcpMs: null },
    }))).toThrow();
  });

  it("rejects a measured row without a valid score", () => {
    for (const score of [null, -1, 101, 50.5, Number.NaN, "88"]) {
      expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({ score }))).toThrow();
    }
  });

  it("rejects not_measured_* rows that carry metrics or a score", () => {
    for (const status of ["not_measured_budget", "not_measured_failed"]) {
      expect(() => parsePublicAuditPerformanceMeasurementV1(notMeasuredRow(status, {
        metrics: { ...NULL_METRICS, fcpMs: 1_000 },
      }))).toThrow();
      expect(() => parsePublicAuditPerformanceMeasurementV1(notMeasuredRow(status, { score: 80 }))).toThrow();
    }
  });

  it("rejects unknown status, profile, throttling and scoring version", () => {
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({ status: "partial" }))).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({ profile: "tablet" }))).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({ throttling: "none" }))).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({ scoringVersion: "scan-performance-v2" }))).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementV1(notMeasuredRow("not_measured_budget", {
      profile: "mobile",
      throttling: "none",
    }))).toThrow();
  });

  it("rejects free text, URLs and non-canonical dates in identifiers and timestamps", () => {
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({
      evidenceRef: "https://example.test/evidence",
    }))).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({
      evidenceRef: "evidencia-libre",
    }))).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({
      observedAt: "19/12/2026 10:00",
    }))).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementV1(measuredRow({
      observedAt: "2026-12-19T12:00:00+02:00",
    }))).toThrow();
  });

  it("rejects non-object inputs", () => {
    for (const input of [null, undefined, "fila", 1, [], new Map()]) {
      expect(() => parsePublicAuditPerformanceMeasurementV1(input)).toThrow();
    }
  });

  it("only accepts evidence references that belong to the report when they are given", () => {
    const row = measuredRow();
    expect(parsePublicAuditPerformanceMeasurementV1(row, { evidenceRefs: [EVIDENCE_MOBILE] }).status).toBe("measured");
    expect(() => parsePublicAuditPerformanceMeasurementV1(row, { evidenceRefs: [EVIDENCE_DESKTOP] })).toThrow();
  });

  it("requires exactly one row per profile in the set", () => {
    const mobile = measuredRow();
    const desktop = measuredRow({ evidenceRef: EVIDENCE_DESKTOP, profile: "desktop", throttling: "none" });
    expect(parsePublicAuditPerformanceMeasurementsV1([mobile, desktop]).map((row) => row.profile)).toEqual([
      "mobile",
      "desktop",
    ]);
    expect(() => parsePublicAuditPerformanceMeasurementsV1([mobile])).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementsV1([mobile, mobile])).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementsV1([mobile, desktop, desktop])).toThrow();
    expect(() => parsePublicAuditPerformanceMeasurementsV1({ mobile, desktop })).toThrow();
  });
});
