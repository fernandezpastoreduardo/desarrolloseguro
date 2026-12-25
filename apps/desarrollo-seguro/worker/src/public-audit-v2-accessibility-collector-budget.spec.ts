import { describe, expect, it } from "vitest";
import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import { fakeBrowser } from "./public-audit-v2-accessibility-collector-doubles.js";
import { createPlaywrightAccessibilityLoadRunner } from "./public-audit-v2-accessibility-collector-playwright.js";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";
import {
  ACCESSIBILITY_LOAD_MAX_RECEIVED_BYTES,
  ACCESSIBILITY_LOAD_MAX_REQUESTS,
  ACCESSIBILITY_LOAD_TIMEOUT_MS,
  ACCESSIBILITY_MAX_LOADS,
  ACCESSIBILITY_STAGE_BUDGET,
} from "./public-audit-v2-accessibility-budget.js";

/* El presupuesto nunca deja un perfil «No evaluada» (decisión 3): el cupo es de cada carga, al agotarlo se deja de
 * cargar y se mide lo que hay, y la suma de las seis cargas posibles cabe en el presupuesto de la ejecución. */

const CODES = ["language_not_declared", "page_title_missing"] as const;
const TARGET = "https://example.org/";
const MIB = 1024 * 1024;
const OBSERVED_AT = "2026-12-24T10:00:00.000Z";
const runner = (script: Parameters<typeof fakeBrowser>[0][number]) =>
  createPlaywrightAccessibilityLoadRunner({ browser: fakeBrowser([script]), targetUrl: TARGET, now: () => 0, timeoutMs: 15_000 });
const stageStatuses = async (script: Parameters<typeof fakeBrowser>[0][number]) => {
  const stage = await runPublicAuditV2AccessibilityStage({ targetUrl: TARGET, observedAt: () => OBSERVED_AT, runLoad: runner(script) });
  return stage.accessibilityMeasurements.map((row) => row.status);
};

describe("presupuesto de la medición de accesibilidad", () => {
  it("las seis cargas posibles caben en el presupuesto de la ejecución, que no supera los topes de V1", () => {
    expect(ACCESSIBILITY_MAX_LOADS).toBe(6);
    expect(ACCESSIBILITY_MAX_LOADS * ACCESSIBILITY_LOAD_MAX_REQUESTS).toBeLessThanOrEqual(ACCESSIBILITY_STAGE_BUDGET.maxRequests);
    expect(ACCESSIBILITY_MAX_LOADS * ACCESSIBILITY_LOAD_MAX_RECEIVED_BYTES).toBeLessThan(ACCESSIBILITY_STAGE_BUDGET.maxReceivedBytes);
    expect(ACCESSIBILITY_MAX_LOADS * ACCESSIBILITY_LOAD_TIMEOUT_MS).toBeLessThan(ACCESSIBILITY_STAGE_BUDGET.timeoutMs);
    expect(ACCESSIBILITY_STAGE_BUDGET.timeoutMs).toBeLessThanOrEqual(PRIVACY_BROWSER_BUDGET.durationMs);
    expect(ACCESSIBILITY_STAGE_BUDGET.maxRequests).toBeLessThanOrEqual(PRIVACY_BROWSER_BUDGET.requests);
    expect(ACCESSIBILITY_STAGE_BUDGET.maxReceivedBytes).toBeLessThanOrEqual(PRIVACY_BROWSER_BUDGET.receivedBytes);
  });

  it("una página con más peticiones que el cupo se mide igualmente en los dos perfiles", async () => {
    expect(await stageStatuses({ snapshots: [[]], queryNodeIds: [[]], requests: 2_000 })).toEqual(["measured", "measured"]);
  });

  it("una página con más bytes que el cupo detiene la carga y se mide igualmente", async () => {
    const stops: string[] = [];
    const script = { snapshots: [[]], queryNodeIds: [[]], receivedBytes: 70 * MIB, onSend: (method: string) => stops.push(method) };

    expect(await stageStatuses(script)).toEqual(["measured", "measured"]);
    expect(stops).toContain("Page.stopLoading");
  });

  it("si el evento load no llega a tiempo se mide la página ya construida", async () => {
    expect(await runner({ snapshots: [[]], queryNodeIds: [[]], loadTimesOut: true })("mobile", 1, CODES)).toHaveLength(CODES.length);
  });

  it("imágenes, vídeo y tipografías no salen a la red: no consumen presupuesto", async () => {
    const outcomes: string[] = [];
    await runner({ snapshots: [[]], queryNodeIds: [[]], resources: ["image", "font", "media", "script"], onResource: (o) => outcomes.push(o) })("mobile", 1, CODES);

    expect(outcomes).toEqual(["image:fulfilled", "font:aborted", "media:aborted", "script:continued"]);
  });
});
