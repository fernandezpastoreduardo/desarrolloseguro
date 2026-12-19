import { describe, expect, it, vi } from "vitest";
import {
  PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES,
  runPublicAuditV2BrowserExecutor,
} from "./public-audit-v2-browser-executor-entrypoint.js";
import { serializePublicAuditV2BrowserRunInput } from "./public-audit-v2-browser-run-contract.js";
import { PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES, PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS } from "./public-audit-v2-performance-budget-limits.js";
import { notMeasuredPerformanceRows } from "./public-audit-v2-performance-run.js";

/* Ejecutor V2 con entrada de rendimiento (tarea 7b): dobles de la etapa; la ejecución real está en el recorrido con Chromium. */

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174010";
const PROXY_URL = "http://10.0.0.5:3128";
const REFS = { mobile: "3f0c9a52-1d7e-4b8a-9c3e-2a6f5d4b1e10", desktop: "8d1e2f3a-4b5c-4d6e-8f70-123456789abc" };
const ROWS = notMeasuredPerformanceRows(REFS, "2026-12-19T10:00:00.000Z");
const STAGE_BUDGET = {
  timeoutMs: 120_000,
  maxRequests: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS,
  maxReceivedBytes: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES,
};

function executor(line: string, measurePerformance = vi.fn(async () => ROWS), observe = vi.fn()) {
  const lines: string[] = [];
  const exitCode = runPublicAuditV2BrowserExecutor({
    readInput: async () => line,
    writeLine: (written) => lines.push(written),
    proxyUrl: PROXY_URL,
    observe,
    measurePerformance,
  });
  return { exitCode, lines, measurePerformance, observe };
}

const performanceLine = (changes: Record<string, unknown> = {}) => serializePublicAuditV2BrowserRunInput({
  protocolVersion: 1, requestId: REQUEST_ID, targetUrl: "https://example.org/", budget: STAGE_BUDGET, performance: true, ...changes,
});

describe("runPublicAuditV2BrowserExecutor con entrada de rendimiento", () => {
  it("ejecuta solo la etapa con el proxy del coordinador y escribe una línea con las dos filas", async () => {
    const { exitCode, lines, measurePerformance, observe } = executor(performanceLine());

    expect(await exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(measurePerformance).toHaveBeenCalledWith({ targetUrl: "https://example.org/", proxyUrl: PROXY_URL });
    expect(observe).not.toHaveBeenCalled();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ protocolVersion: 1, requestId: REQUEST_ID });
    expect(JSON.parse(lines[0]!).performanceMeasurements).toHaveLength(2);
  });

  it("con un presupuesto que no es el de la etapa responde budget_unsupported sin medir", async () => {
    const { exitCode, lines, measurePerformance } = executor(performanceLine({
      budget: { ...STAGE_BUDGET, maxReceivedBytes: 64 * 1024 * 1024 },
    }));

    expect(await exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
    expect(JSON.parse(lines[0]!)).toEqual({ protocolVersion: 1, failure: { codes: ["budget_unsupported"] } });
    expect(measurePerformance).not.toHaveBeenCalled();
  });

  it("si la etapa lanza, responde runtime_failed en una sola línea", async () => {
    const { exitCode, lines } = executor(performanceLine(), vi.fn(async () => {
      throw new Error("unexpected");
    }));

    expect(await exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
    expect(JSON.parse(lines[0]!)).toEqual({ protocolVersion: 1, failure: { codes: ["runtime_failed"] } });
  });

  it("si la etapa devuelve algo que no son filas válidas, falla con su código de contrato y no escribe filas", async () => {
    const { exitCode, lines } = executor(performanceLine(), vi.fn(async () => [{ status: "measured" }] as never));

    expect(await exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toEqual({ protocolVersion: 1, failure: { codes: ["output_shape_invalid"] } });
  });
});
