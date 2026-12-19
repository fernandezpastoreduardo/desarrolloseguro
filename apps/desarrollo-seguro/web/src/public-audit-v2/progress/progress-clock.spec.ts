import { describe, expect, it } from "vitest";
import { formatClock, formatElapsed } from "./progress-clock.js";

describe("progress clock", () => {
  it("formats the start time as HH:MM", () => {
    expect(formatClock("2026-12-19T10:42:30.000Z", "UTC")).toBe("10:42");
  });

  it("formats elapsed time in plain words", () => {
    expect(formatElapsed(0)).toBe("0 s");
    expect(formatElapsed(45_000)).toBe("45 s");
    expect(formatElapsed(80_000)).toBe("1 min 20 s");
    expect(formatElapsed(125_000)).toBe("2 min 05 s");
  });
});
