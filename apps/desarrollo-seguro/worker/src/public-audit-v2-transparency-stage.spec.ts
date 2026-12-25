import { describe, expect, it } from "vitest";
import { parsePublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
import { publishPublicAuditV2Transparency, withinPublicAuditV2TransparencyLimit } from "./public-audit-v2-transparency-stage.js";

/* Ninguna comprobación de Transparencia puede tumbar ni alargar el análisis. */
describe("límite de Transparencia", () => {
  it("lo que lanza o no termina queda sin dato, dentro del límite", async () => {
    await expect(withinPublicAuditV2TransparencyLimit(async () => { throw new Error("boom"); }, 1_000)).resolves.toBeNull();
    const started = performance.now();
    await expect(withinPublicAuditV2TransparencyLimit(() => new Promise<never>(() => undefined), 50)).resolves.toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
    await expect(withinPublicAuditV2TransparencyLimit(async () => 7, 1_000)).resolves.toBe(7);
  });

  it("sin lectura, o si interpretarla falla, publica todas las señales sin medir", () => {
    const broken = { get controlNodes(): never { throw new Error("boom"); } };
    for (const facts of [null, broken as never]) {
      const measurement = publishPublicAuditV2Transparency(facts, null, "2026-12-25T10:00:00.000Z");
      expect(parsePublicAuditTransparencyMeasurementV1(measurement)).toEqual(measurement);
      expect(new Set(measurement.signals.map(({ state }) => state))).toEqual(new Set(["not_measured"]));
      expect(measurement.declaration).toBeNull();
    }
  });
});
