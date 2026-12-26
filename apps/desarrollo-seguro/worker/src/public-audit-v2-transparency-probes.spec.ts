import { describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { probePublicAuditV2Transparency } from "./public-audit-v2-transparency-probes.js";

/** Página cuya petición del documento falla `failures` veces, como cuando el proxy de salida no admite otro túnel. */
function pageRejectingConnections(failures: number) {
  const calls = { evaluate: 0 };
  const page = {
    evaluate: async () => {
      calls.evaluate += 1;
      if (calls.evaluate <= failures) throw new TypeError("Failed to fetch");
      return "ok";
    },
    waitForTimeout: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
  } as unknown as Page;
  return { page, calls };
}

const probe = (page: Page, budgetMs: number, signal = new AbortController().signal) => probePublicAuditV2Transparency({
  page,
  openContext: () => Promise.reject(new Error("no_extra_load")),
  privacyUrl: "https://sitio.example/privacidad",
  confirmAbsence: null,
  controls: null,
  budgetMs,
  signal,
});

describe("TR-A2 cuando la conexión de la comprobación no sale", () => {
  it("repite la petición hasta que sale", async () => {
    const { page, calls } = pageRejectingConnections(5);
    await expect(probe(page, 8_000)).resolves.toMatchObject({ privacyResponse: "ok", documentCheckFailed: false });
    expect(calls.evaluate).toBe(6);
  });

  it("deja de repetir a los 5 s y queda sin medir, sin gastar el resto del plazo", async () => {
    const { page, calls } = pageRejectingConnections(Number.MAX_SAFE_INTEGER);
    const startedAt = performance.now();
    await expect(probe(page, 8_000)).resolves.toMatchObject({ privacyResponse: null, documentCheckFailed: true });
    expect(performance.now() - startedAt).toBeLessThan(6_000);
    expect(calls.evaluate).toBeGreaterThan(1);
  }, 10_000);

  it("no repite fuera del plazo ni tras cancelar", async () => {
    const short = pageRejectingConnections(Number.MAX_SAFE_INTEGER);
    await expect(probe(short.page, 300)).resolves.toMatchObject({ privacyResponse: null, documentCheckFailed: true });
    expect(short.calls.evaluate).toBe(1);

    const stop = new AbortController();
    const aborted = pageRejectingConnections(Number.MAX_SAFE_INTEGER);
    setTimeout(() => stop.abort(), 100);
    await expect(probe(aborted.page, 8_000, stop.signal)).resolves.toMatchObject({ documentCheckFailed: true });
    expect(aborted.calls.evaluate).toBeLessThanOrEqual(2);
  });
});
