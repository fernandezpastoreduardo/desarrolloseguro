import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES, runPublicAuditV2BrowserExecutor } from "./public-audit-v2-browser-executor-entrypoint.js";
import {
  parsePublicAuditV2AccessibilityRunOutputText,
  serializePublicAuditV2BrowserRunInput,
} from "./public-audit-v2-browser-run-contract.js";
import { ACCESSIBILITY_STAGE_BUDGET } from "./public-audit-v2-accessibility-budget.js";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";
import { loadResultFixture } from "./public-audit-v2-accessibility-confirmation-fixtures.js";

/* Ejecutor V2 con entrada de accesibilidad: dobles de la etapa; la ejecución real está en el recorrido con Chromium. */

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174020";
const PROXY_URL = "http://10.0.0.5:3128";
const OBSERVED_AT = "2026-12-24T10:00:00.000Z";

async function rowsFixture() {
  const result = await runPublicAuditV2AccessibilityStage({
    targetUrl: "https://example.org/",
    observedAt: () => OBSERVED_AT,
    runLoad: async (profile, loadNumber, codes) => codes.map((code) => loadResultFixture(profile, loadNumber, code, "evaluated_pass")),
  });
  return [...result.accessibilityMeasurements];
}

function executor(line: string, measureAccessibility = vi.fn(rowsFixture), observe = vi.fn(), measurePerformance = vi.fn()) {
  const lines: string[] = [];
  const exitCode = runPublicAuditV2BrowserExecutor({
    readInput: async () => line,
    writeLine: (written) => lines.push(written),
    proxyUrl: PROXY_URL,
    observe,
    measurePerformance,
    measureAccessibility,
  });
  return { exitCode, lines, measureAccessibility, observe, measurePerformance };
}

const accessibilityLine = (changes: Record<string, unknown> = {}) => serializePublicAuditV2BrowserRunInput({
  protocolVersion: 1, requestId: REQUEST_ID, targetUrl: "https://example.org/", budget: ACCESSIBILITY_STAGE_BUDGET, accessibility: true, ...changes,
});

describe("runPublicAuditV2BrowserExecutor con entrada de accesibilidad", () => {
  it("ejecuta solo la etapa con el proxy del coordinador y escribe una línea con las dos filas", async () => {
    const { exitCode, lines, measureAccessibility, observe, measurePerformance } = executor(accessibilityLine());

    expect(await exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(measureAccessibility).toHaveBeenCalledWith({ targetUrl: "https://example.org/", proxyUrl: PROXY_URL, stageTimeoutMs: ACCESSIBILITY_STAGE_BUDGET.timeoutMs });
    expect(observe).not.toHaveBeenCalled();
    expect(measurePerformance).not.toHaveBeenCalled();
    expect(lines).toHaveLength(1);
    const parsed = parsePublicAuditV2AccessibilityRunOutputText(lines[0]!, { requestId: REQUEST_ID });
    expect(parsed.accessibilityMeasurements.map((row) => row.profile)).toEqual(["mobile", "desktop"]);
  });

  it("el tiempo del presupuesto de la entrada es el tiempo efectivo de la etapa (H4)", async () => {
    const { exitCode, measureAccessibility } = executor(accessibilityLine({ budget: { ...ACCESSIBILITY_STAGE_BUDGET, timeoutMs: 30_000 } }));

    expect(await exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(measureAccessibility).toHaveBeenCalledWith(expect.objectContaining({ stageTimeoutMs: 30_000 }));
  });

  it("con un presupuesto distinto del de la etapa responde budget_unsupported sin medir", async () => {
    const { exitCode, lines, measureAccessibility } = executor(accessibilityLine({
      budget: { ...ACCESSIBILITY_STAGE_BUDGET, maxReceivedBytes: 48 * 1024 * 1024 },
    }));

    expect(await exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
    expect(JSON.parse(lines[0]!)).toEqual({ protocolVersion: 1, failure: { codes: ["budget_unsupported"] } });
    expect(measureAccessibility).not.toHaveBeenCalled();
  });

  it("si la etapa lanza, responde runtime_failed en una sola línea", async () => {
    const { exitCode, lines } = executor(accessibilityLine(), vi.fn(async () => { throw new Error("boom"); }));

    expect(await exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
    expect(JSON.parse(lines[0]!)).toEqual({ protocolVersion: 1, failure: { codes: ["runtime_failed"] } });
  });
});
