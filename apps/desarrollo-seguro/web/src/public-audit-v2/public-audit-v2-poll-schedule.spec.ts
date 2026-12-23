import { describe, expect, it } from "vitest";
import { fitsWaitBudget, MAX_ACCUMULATED_WAIT_MS, pollDelayMs } from "./public-audit-v2-poll-schedule.js";

describe("poll schedule", () => {
  it("waits 5 s twice, then grows by 1.5 up to 20 s", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 500].map((unchanged) => pollDelayMs(unchanged)))
      .toEqual([5000, 5000, 7500, 11250, 16875, 20000, 20000, 20000]);
  });

  it("scales the whole sequence and its cap with the initial delay", () => {
    expect([0, 2, 3, 20].map((unchanged) => pollDelayMs(unchanged, 1000))).toEqual([1000, 1500, 2250, 4000]);
  });

  it("allows up to ten minutes of accumulated wait", () => {
    expect(MAX_ACCUMULATED_WAIT_MS).toBe(600_000);
    expect(fitsWaitBudget(580_000, 20_000)).toBe(true);
    expect(fitsWaitBudget(580_001, 20_000)).toBe(false);
  });
});
