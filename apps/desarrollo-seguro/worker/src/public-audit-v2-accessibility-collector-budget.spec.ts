import { describe, expect, it } from "vitest";
import { fakeBrowser } from "./public-audit-v2-accessibility-collector-doubles.js";
import { createPlaywrightAccessibilityLoadRunner } from "./public-audit-v2-accessibility-collector-playwright.js";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";

/* Presupuesto de peticiones y bytes de la medición de accesibilidad (H3): aplicado, compartido entre cargas y con
 * desbordamiento => la carga falla y el perfil queda «No evaluada». */

const CODES = ["language_not_declared", "page_title_missing"] as const;
const TARGET = "https://example.org/";
const MIB = 1024 * 1024;
const OBSERVED_AT = "2026-12-24T10:00:00.000Z";

describe("presupuesto de la medición de accesibilidad (H3)", () => {
  it("una carga que supera el cupo de peticiones por carga falla (no se evalúa una página incompleta)", async () => {
    const browser = fakeBrowser([{ snapshots: [[]], queryNodeIds: [[]], requests: 501 }]);
    const runLoad = createPlaywrightAccessibilityLoadRunner({ browser, targetUrl: TARGET, now: () => 0, timeoutMs: 15_000 });

    await expect(runLoad("desktop", 1, CODES)).rejects.toThrow("accessibility_request_budget_exceeded");
  });

  it("el cupo de peticiones de la etapa se comparte entre cargas: la tercera carga desborda", async () => {
    const browser = fakeBrowser([{ snapshots: [[]], queryNodeIds: [[]], requests: 400 }]);
    const runLoad = createPlaywrightAccessibilityLoadRunner({ browser, targetUrl: TARGET, now: () => 0, timeoutMs: 15_000 });

    expect(await runLoad("desktop", 1, CODES)).toHaveLength(CODES.length);
    expect(await runLoad("desktop", 2, CODES)).toHaveLength(CODES.length);
    await expect(runLoad("desktop", 3, CODES)).rejects.toThrow("accessibility_request_budget_exceeded");
  });

  it("el cupo de bytes recibidos se comparte entre cargas: la segunda carga supera los 48 MiB y falla", async () => {
    const browser = fakeBrowser([{ snapshots: [[]], queryNodeIds: [[]], receivedBytes: 30 * MIB }]);
    const runLoad = createPlaywrightAccessibilityLoadRunner({ browser, targetUrl: TARGET, now: () => 0, timeoutMs: 15_000 });

    expect(await runLoad("desktop", 1, CODES)).toHaveLength(CODES.length);
    await expect(runLoad("desktop", 2, CODES)).rejects.toThrow("accessibility_byte_budget_exceeded");
  });

  it("un desbordamiento deja los dos perfiles «No evaluada» (not_measured_failed) en la etapa", async () => {
    const browser = fakeBrowser([{ snapshots: [[]], queryNodeIds: [[]], requests: 501 }]);
    const runLoad = createPlaywrightAccessibilityLoadRunner({ browser, targetUrl: TARGET, now: () => 0, timeoutMs: 15_000 });

    const stage = await runPublicAuditV2AccessibilityStage({ targetUrl: TARGET, observedAt: () => OBSERVED_AT, runLoad });

    expect(stage.accessibilityMeasurements.map((row) => row.status)).toEqual(["not_measured_failed", "not_measured_failed"]);
  });
});
