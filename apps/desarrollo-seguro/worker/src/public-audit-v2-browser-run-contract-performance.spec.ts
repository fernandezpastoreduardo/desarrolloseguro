import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION } from "./public-audit-v2-browser-run-contract.js";
import {
  PublicAuditV2BrowserContractError,
  parsePublicAuditV2BrowserRunInput,
  parsePublicAuditV2PerformanceRunOutputText,
  serializePublicAuditV2PerformanceRunOutput,
} from "./public-audit-v2-browser-run-contract.js";
import { notMeasuredPerformanceRows } from "./public-audit-v2-performance-run.js";

/* Contrato de la ejecución de rendimiento (tarea 7b): entrada con `performance` y salida con dos filas. */

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174010";
const REFS = { mobile: "3f0c9a52-1d7e-4b8a-9c3e-2a6f5d4b1e10", desktop: "8d1e2f3a-4b5c-4d6e-8f70-123456789abc" };
const BUDGET = { timeoutMs: 120_000, maxRequests: 1_000, maxReceivedBytes: 48 * 1024 * 1024 };
const input = (changes: Record<string, unknown> = {}) => ({
  protocolVersion: 1, requestId: REQUEST_ID, targetUrl: "https://example.org/", budget: BUDGET, ...changes,
});

describe("entrada de rendimiento del contrato V2", () => {
  it("acepta performance: true y lo conserva en la forma canónica", () => {
    expect(parsePublicAuditV2BrowserRunInput(input({ performance: true })).performance).toBe(true);
  });

  it("sin la clave, la entrada no pide rendimiento", () => {
    expect(parsePublicAuditV2BrowserRunInput(input())).not.toHaveProperty("performance");
  });

  it.each([
    ["no booleano", { performance: "yes" }],
    ["combinada con afterReject", { performance: true, afterReject: true }],
    ["combinada con cookieless", { performance: true, cookieless: true }],
    ["combinada con legitimateInterestOptions", { performance: true, legitimateInterestOptions: true }],
  ])("rechaza %s con input_performance_invalid", (_label, changes) => {
    const error = capture(() => parsePublicAuditV2BrowserRunInput(input(changes)));
    expect(error).toBeInstanceOf(PublicAuditV2BrowserContractError);
    expect((error as PublicAuditV2BrowserContractError).issues).toContain("input_performance_invalid");
  });
});

describe("salida de rendimiento del contrato V2", () => {
  const rows = () => notMeasuredPerformanceRows(REFS, "2026-12-19T10:00:00.000Z");
  const output = (changes: Record<string, unknown> = {}) => ({
    protocolVersion: PUBLIC_AUDIT_V2_BROWSER_RUN_PROTOCOL_VERSION, requestId: REQUEST_ID, performanceMeasurements: rows(), ...changes,
  });

  it("serializa y vuelve a leer las dos filas, validadas con el parser de core", () => {
    const line = serializePublicAuditV2PerformanceRunOutput(output(), { requestId: REQUEST_ID });
    expect(line.endsWith("\n")).toBe(true);
    expect(parsePublicAuditV2PerformanceRunOutputText(line, { requestId: REQUEST_ID }).performanceMeasurements).toEqual(rows());
  });

  it("rechaza un requestId distinto de la petición", () => {
    const line = JSON.stringify(output());
    const error = capture(() => parsePublicAuditV2PerformanceRunOutputText(line, { requestId: "123e4567-e89b-42d3-a456-426614174099" }));
    expect((error as PublicAuditV2BrowserContractError).issues).toEqual(["output_request_id_mismatch"]);
  });

  it("rechaza una observación o claves extra en lugar de filas", () => {
    expect(capture(() => parsePublicAuditV2PerformanceRunOutputText(JSON.stringify(output({ observation: {} })), { requestId: REQUEST_ID })))
      .toMatchObject({ issues: ["output_shape_invalid"] });
  });

  it("rechaza filas que no cumplen el contrato (una sola fila o perfil repetido)", () => {
    const [mobile] = rows();
    expect(capture(() => parsePublicAuditV2PerformanceRunOutputText(JSON.stringify(output({ performanceMeasurements: [mobile] })), { requestId: REQUEST_ID })))
      .toMatchObject({ issues: ["output_shape_invalid"] });
    expect(capture(() => parsePublicAuditV2PerformanceRunOutputText(JSON.stringify(output({ performanceMeasurements: [mobile, mobile] })), { requestId: REQUEST_ID })))
      .toMatchObject({ issues: ["output_shape_invalid"] });
  });
});

function capture(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("expected a contract error");
}
