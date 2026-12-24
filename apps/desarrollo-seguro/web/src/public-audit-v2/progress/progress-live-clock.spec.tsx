import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { PublicAuditV2ProgressPage } from "./progress-page.js";

const target = { jobId: "11111111-1111-4111-8111-111111111111", hostname: "example.org" };
const running: PublicAuditV2Job = {
  jobId: target.jobId, hostname: target.hostname, state: "running", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: "2026-12-15T10:00:05.000Z", finishedAt: null, progress: { stage: "capture", code: "started" },
  errorCode: null, failureCategory: null, failureStage: null, reportId: null,
};
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const meta = () => document.querySelector(".ds-progress__meta") as HTMLElement;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-15T10:00:10.000Z")); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

/** Sin nuevas consultas durante la prueba: lo que avance es solo el reloj de la página. */
function renderRunning() {
  const loadJob = vi.fn().mockResolvedValue(running);
  render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={{ intervalMs: 60_000 }} timeZone="UTC" />);
  return loadJob;
}

describe("reloj de la pantalla de progreso", () => {
  it("«lleva» avanza cada segundo sin consultar más al servidor", async () => {
    const loadJob = renderRunning();
    await tick(0);
    expect(meta().textContent).toBe("Empezó a las 10:00 · lleva 5 s");
    await tick(1000);
    expect(meta().textContent).toBe("Empezó a las 10:00 · lleva 6 s");
    await tick(1000);
    expect(meta().textContent).toBe("Empezó a las 10:00 · lleva 7 s");
    await tick(53_000);
    expect(meta().textContent).toBe("Empezó a las 10:00 · lleva 1 min 00 s");
    expect(loadJob).toHaveBeenCalledOnce();
  });

  it("el paso de los segundos no se anuncia a los lectores de pantalla", async () => {
    renderRunning();
    await tick(0);
    const region = screen.getByRole("status");
    const mutations = vi.fn();
    new MutationObserver(mutations).observe(region, { childList: true, characterData: true, subtree: true });
    const before = meta().textContent;
    await tick(5000);
    await Promise.resolve();
    expect(meta().textContent).not.toBe(before);
    expect(meta().closest("[aria-live], [role='status'], [role='alert']")).toBeNull();
    expect(mutations).not.toHaveBeenCalled();
  });

  it("al terminar muestra cuánto duró y ya no cambia", async () => {
    const loadJob = vi.fn()
      .mockResolvedValueOnce(running)
      .mockResolvedValue({ ...running, state: "failed", progress: null, finishedAt: "2026-12-15T10:01:10.000Z" });
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={{ intervalMs: 1000 }} timeZone="UTC" />);
    await tick(0);
    await tick(1000);
    const final = "Empezó a las 10:00 · terminó a las 10:01 · duró 1 min 05 s";
    expect(meta().textContent).toBe(final);
    await tick(600_000);
    expect(meta().textContent).toBe(final);
  });
});
