import { describe, expect, it, vi } from "vitest";
import type { BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import { runPublicAuditV2AccessibilityRun } from "./public-audit-v2-accessibility-run.js";

/* Ejecución de accesibilidad sin navegador real: si el lanzamiento falla, las dos filas quedan «No evaluada». */

const OBSERVED_AT = "2026-12-24T10:00:00.000Z";
const PROXY_URL = "http://10.0.0.5:3128";

describe("runPublicAuditV2AccessibilityRun", () => {
  it("si el navegador no se puede lanzar devuelve dos filas no medidas, una por perfil, sin lanzar", async () => {
    const launcher = vi.fn<BrowserLauncher>(async () => { throw new Error("launch_failed"); });
    const rows = await runPublicAuditV2AccessibilityRun({
      targetUrl: "https://example.org/",
      proxyUrl: PROXY_URL,
      launcher,
      observedAt: () => OBSERVED_AT,
    });

    expect(launcher).toHaveBeenCalledTimes(1);
    expect(rows.map((row) => row.profile)).toEqual(["mobile", "desktop"]);
    expect(rows.every((row) => row.status === "not_measured_failed")).toBe(true);
    expect(rows.every((row) => row.observedAt === OBSERVED_AT)).toBe(true);
  });

  it("el lanzador recibe el proxy de egreso del coordinador", async () => {
    const launcher = vi.fn<BrowserLauncher>(async () => { throw new Error("launch_failed"); });
    await runPublicAuditV2AccessibilityRun({ targetUrl: "https://example.org/", proxyUrl: PROXY_URL, launcher, observedAt: () => OBSERVED_AT });

    expect(launcher.mock.calls[0]?.[0]).toMatchObject({ headless: true, proxy: { server: "http://10.0.0.5:3128" } });
  });
});
