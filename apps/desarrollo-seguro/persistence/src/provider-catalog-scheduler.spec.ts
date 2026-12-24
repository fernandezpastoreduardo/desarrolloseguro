import { afterEach, describe, expect, it, vi } from "vitest";
import {
  nextProviderCatalogRefresh,
  runProviderCatalogScheduler,
  toMadridLocalDate,
} from "./provider-catalog-scheduler.js";

describe("provider catalog monthly schedule", () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ["2026-01-01T01:59:59.000Z", "2026-01-01T02:00:00.000Z"],
    ["2026-03-01T01:59:59.000Z", "2026-03-01T02:00:00.000Z"],
    ["2026-10-01T00:59:59.000Z", "2026-10-01T01:00:00.000Z"],
    ["2026-11-01T01:00:00.000Z", "2026-11-01T02:00:00.000Z"],
    ["2026-11-01T02:00:00.000Z", "2026-12-01T02:00:00.000Z"],
    ["2026-12-01T03:00:00.000Z", "2027-01-01T02:00:00.000Z"],
    ["2026-12-31T23:59:59.000Z", "2027-01-01T02:00:00.000Z"],
  ])("returns 03:00 Madrid after %s", (now, expected) => {
    expect(nextProviderCatalogRefresh(new Date(now)).toISOString()).toBe(expected);
  });

  it("rejects an invalid clock", () => {
    expect(() => nextProviderCatalogRefresh(new Date(Number.NaN))).toThrow("provider_catalog_clock_invalid");
  });

  it("keys refresh days by Madrid calendar date, not UTC date", () => {
    expect(toMadridLocalDate(new Date("2026-10-31T23:30:00.000Z"))).toBe("2026-11-01");
    expect(() => toMadridLocalDate(new Date(Number.NaN))).toThrow("provider_catalog_clock_invalid");
  });

  it.each([999, 1.5, Number.NaN])("rejects retry delay %s without refreshing", async (retryDelayMs) => {
    const refresh = vi.fn(async () => {});

    await expect(runProviderCatalogScheduler({
      signal: new AbortController().signal,
      now: () => new Date("2026-01-01T01:59:59.000Z"),
      refresh,
      retryDelayMs,
      wait: async () => false,
    })).rejects.toThrow("provider_catalog_retry_delay_invalid");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("ignores a wake-up before the due time and refreshes only at the due time", async () => {
    const controller = new AbortController();
    let now = new Date("2026-01-01T01:59:59.000Z");
    const waits: number[] = [];
    const refreshedAt: string[] = [];
    const refresh = vi.fn(async () => {
      refreshedAt.push(now.toISOString());
      controller.abort();
    });
    const scheduler = runProviderCatalogScheduler({
      signal: controller.signal,
      now: () => now,
      refresh,
      wait: async (delay) => {
        waits.push(delay);
        if (waits.length === 1) return true;
        now = new Date(now.getTime() + delay);
        return true;
      },
    });
    await scheduler;
    expect(refreshedAt).toEqual(["2026-01-01T02:00:00.000Z"]);
    expect(waits).toEqual([1_000, 1_000]);
  });

  it("does not refresh twice on the same Madrid day and caps the wait at the timer limit", async () => {
    const controller = new AbortController();
    let now = new Date("2026-11-01T02:10:00.000Z");
    const waits: number[] = [];
    const refresh = vi.fn<(scheduledAt: Date) => Promise<void>>(async () => {});
    const scheduler = runProviderCatalogScheduler({
      signal: controller.signal,
      now: () => now,
      refresh,
      wait: async (delay) => {
        waits.push(delay);
        if (waits.length === 2) {
          controller.abort();
          return false;
        }
        now = new Date(now.getTime() + delay);
        return true;
      },
    });
    await scheduler;
    expect(refresh.mock.calls.map(([at]) => at.toISOString())).toEqual(["2026-11-01T02:00:00.000Z"]);
    expect(waits).toEqual([0, 2_147_000_000]);
  });

  it("reports a failed refresh, waits the default retry delay, then reports success", async () => {
    const controller = new AbortController();
    let attempts = 0;
    const refresh = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("temporary source failure");
    });
    const onError = vi.fn();
    const onSuccess = vi.fn(() => controller.abort());
    const waits: number[] = [];
    await runProviderCatalogScheduler({
      signal: controller.signal,
      now: () => new Date("2026-11-01T02:10:00.000Z"),
      refresh,
      onError,
      onSuccess,
      wait: async (delay) => {
        waits.push(delay);
        return true;
      },
    });
    expect(onError).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith();
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([0, 15 * 60 * 1_000, 0]);
  });

  it("uses the real timer when no wait function is injected", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-01T01:59:59.000Z") });
    const controller = new AbortController();
    const refreshedAt: string[] = [];
    const scheduler = runProviderCatalogScheduler({
      signal: controller.signal,
      refresh: async () => {
        refreshedAt.push(new Date().toISOString());
        controller.abort();
      },
    });
    await vi.advanceTimersByTimeAsync(1_000);
    await scheduler;
    expect(refreshedAt).toEqual(["2026-11-01T02:00:00.000Z"]);
  });

  it("runs refresh when due and stops after abort", async () => {
    const controller = new AbortController();
    let now = new Date("2026-01-01T01:59:59.000Z");
    const refresh = vi.fn(async () => { controller.abort(); });
    const scheduler = runProviderCatalogScheduler({
      signal: controller.signal,
      now: () => now,
      refresh,
      wait: async (delay) => {
        now = new Date(now.getTime() + delay);
        return true;
      },
    });
    await scheduler;
    expect(refresh).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledWith(new Date("2026-01-01T02:00:00.000Z"));
  });

  it("runs immediately after startup when day one has passed 03:00 Madrid", async () => {
    const controller = new AbortController();
    const refresh = vi.fn(async () => { controller.abort(); });
    const scheduler = runProviderCatalogScheduler({
      signal: controller.signal,
      now: () => new Date("2026-11-01T02:10:00.000Z"),
      refresh,
      wait: async () => true,
    });
    await scheduler;
    expect(refresh).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledWith(new Date("2026-11-01T02:00:00.000Z"));
  });

  it("retries a failed refresh on the same Madrid day", async () => {
    const controller = new AbortController();
    let attempts = 0;
    const refresh = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("temporary source failure");
      controller.abort();
    });
    const scheduler = runProviderCatalogScheduler({
      signal: controller.signal,
      now: () => new Date("2026-11-01T02:10:00.000Z"),
      refresh,
      retryDelayMs: 1_000,
      wait: async (delay) => delay === 0 || delay === 1_000,
    });
    await scheduler;
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
