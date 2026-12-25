import { parsePublicAuditPerformanceMeasurementsV1 } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { runPublicAuditV2PerformanceStage } from "./public-audit-v2-performance-stage.js";
import type { PerformanceSessionPort } from "./public-audit-v2-performance-collector-session.js";

const EVIDENCE_REFS = { mobile: "11111111-1111-4111-8111-111111111111", desktop: "22222222-2222-4222-8222-222222222222" };

describe("etapa de rendimiento con un perfil parcial", () => {
  it("publica la fila parcial sin puntuación y conserva el diagnóstico del corte", async () => {
    const metrics = { fcpMs: 300, lcpMs: 39_200, tbtMs: 70, cls: 0.05, ttfbMs: 40, transferBytes: null };
    const result = await runPublicAuditV2PerformanceStage({
      targetUrl: "http://fixture.example.net/",
      sessions: {} as PerformanceSessionPort,
      now: () => 0,
      observedAt: () => "2026-12-25T10:00:00.000Z",
      evidenceRefs: EVIDENCE_REFS,
      collectProfile: async ({ settings }) => ({
        status: "measured_partial",
        profile: settings.profile,
        throttling: settings.throttlingLabel,
        usage: { requests: 1, receivedBytes: 1, elapsedMs: 65_001 },
        errorClass: "timeout",
        metrics,
      }),
    });
    const rows = parsePublicAuditPerformanceMeasurementsV1(result.rows);
    expect(rows.map(({ status, score }) => ({ status, score }))).toEqual([
      { status: "measured_partial", score: null },
      { status: "measured_partial", score: null },
    ]);
    expect(rows[0]?.metrics).toEqual(metrics);
    expect(result.diagnostics[0]).toMatchObject({ code: "partial_time_limit", failureCode: "time_limit", errorClass: "timeout" });
  });
});
