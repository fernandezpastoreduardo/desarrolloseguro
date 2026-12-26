import { describe, expect, it } from "vitest";
import { parsePublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
import { isPublicAuditV2TransparencyUnmeasuredList, publicAuditV2TransparencyUnmeasured } from "./public-audit-v2-transparency-causes.js";
import { publishPublicAuditV2Transparency, withinPublicAuditV2TransparencyLimit } from "./public-audit-v2-transparency-stage.js";

/* Ninguna comprobación de Transparencia puede tumbar ni alargar el análisis. */
describe("límite de Transparencia", () => {
  it("lo que lanza o no termina queda sin dato, dentro del límite, y dice cuál de las dos cosas pasó", async () => {
    const failures: string[] = [];
    const record = (failure: string) => { failures.push(failure); };
    await expect(withinPublicAuditV2TransparencyLimit(async () => { throw new Error("boom"); }, 1_000, record)).resolves.toBeNull();
    const started = performance.now();
    await expect(withinPublicAuditV2TransparencyLimit(() => new Promise<never>(() => undefined), 50, record)).resolves.toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
    await expect(withinPublicAuditV2TransparencyLimit(async () => 7, 1_000, record)).resolves.toBe(7);
    expect(failures).toEqual(["error", "timeout"]);
  });

  it("sin lectura, o si interpretarla falla, publica todas las señales sin medir", () => {
    const broken = { get controlNodes(): never { throw new Error("boom"); } };
    for (const facts of [null, broken as never]) {
      let interpretFailed = false;
      const measurement = publishPublicAuditV2Transparency(facts, null, "2026-12-25T10:00:00.000Z", () => { interpretFailed = true; });
      expect(interpretFailed).toBe(facts !== null);
      expect(parsePublicAuditTransparencyMeasurementV1(measurement)).toEqual(measurement);
      expect(new Set(measurement.signals.map(({ state }) => state))).toEqual(new Set(["not_measured"]));
      expect(measurement.declaration).toBeNull();
    }
  });
});

describe("causas de lo que queda sin medir", () => {
  const measurement = publishPublicAuditV2Transparency(null, null, "2026-12-25T10:00:00.000Z", () => undefined);
  const trace = {
    read: null, probe: null, interpretFailed: false, unread: [], pageComplete: true, controlsRead: true,
    privacyProbe: null, documentCheckFailed: false,
  };
  const causes = (changes: Partial<Parameters<typeof publicAuditV2TransparencyUnmeasured>[1]>) =>
    publicAuditV2TransparencyUnmeasured(measurement, { ...trace, ...changes });

  it.each([
    [{ read: "timeout" }, "TR-A1:read_timeout"],
    [{ unread: [{ input: "privacy_links", failure: "error" }] }, "TR-A1:input_read_failed"],
    [{ probe: "error" }, "TR-A1:probe_failed"],
    [{ privacyProbe: { outcome: "unknown", cause: "loads_disagree" } }, "TR-A1:loads_disagree"],
    [{ documentCheckFailed: true }, "TR-A2:document_check_failed"],
    [{ pageComplete: false }, "TR-A3:page_incomplete"],
    [{}, "TR-D1:not_observed_by_version"],
  ] as const)("%j", (changes, expected) => {
    const result = causes(changes);

    expect(result).toContain(expected);
    expect(result).toHaveLength(measurement.signals.length);
    expect(isPublicAuditV2TransparencyUnmeasuredList(result)).toBe(true);
  });

  it("rechaza causas o señales que no son del catálogo", () => {
    for (const value of ["TR-A1:https://example.org/", "TR-Z9:read_failed", "TR-A1:read_failed:x"]) {
      expect(isPublicAuditV2TransparencyUnmeasuredList([value])).toBe(false);
    }
  });
});
