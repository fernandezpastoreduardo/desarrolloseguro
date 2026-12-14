import { describe, expect, it } from "vitest";
import { getPublicState } from "./public-domain-state.js";

const NOW = new Date("2026-11-30T12:00:00.000Z");
const COMPLETED_AT = new Date("2026-11-30T11:00:00.000Z");

function report(expiresAt: Date, completedAt = COMPLETED_AT) {
  return { completedAt, expiresAt };
}

function failure(failedAt: Date) {
  return { failedAt };
}

describe("getPublicState", () => {
  it("returns each public lifecycle state", () => {
    expect(getPublicState(false, false, report(new Date(NOW.getTime() + 1)), null, NOW))
      .toBe("fresh");
    expect(getPublicState(false, false, report(NOW), null, NOW)).toBe("stale");
    expect(getPublicState(false, false, report(new Date(NOW.getTime() - 1)), null, NOW))
      .toBe("stale");
    expect(getPublicState(false, true, null, null, NOW)).toBe("updating");
    expect(getPublicState(false, false, null, null, NOW)).toBe("not_scanned");
    expect(getPublicState(true, false, null, null, NOW)).toBe("unavailable");
    expect(getPublicState(false, false, null, failure(NOW), NOW)).toBe("failed");
  });

  it("gives opt-out precedence over update, failure, and report", () => {
    expect(getPublicState(
      true,
      true,
      report(new Date(NOW.getTime() + 1)),
      failure(new Date(NOW.getTime() + 2)),
      NOW,
    )).toBe("unavailable");
  });

  it("gives update precedence over a later failure and an expired report", () => {
    expect(getPublicState(
      false,
      true,
      report(new Date(NOW.getTime() - 1)),
      failure(new Date(NOW.getTime() + 1)),
      NOW,
    )).toBe("updating");
  });

  it("reports a failure when no report exists", () => {
    expect(getPublicState(false, false, null, failure(NOW), NOW)).toBe("failed");
  });

  it("lets only a failure later than the report completion override the report", () => {
    const currentReport = report(new Date(NOW.getTime() + 1));

    expect(getPublicState(
      false,
      false,
      currentReport,
      failure(new Date(COMPLETED_AT.getTime() + 1)),
      NOW,
    )).toBe("failed");
    expect(getPublicState(
      false,
      false,
      currentReport,
      failure(COMPLETED_AT),
      NOW,
    )).toBe("fresh");
    expect(getPublicState(
      false,
      false,
      currentReport,
      failure(new Date(COMPLETED_AT.getTime() - 1)),
      NOW,
    )).toBe("fresh");
  });

  it("uses an injected time and treats expiry equality as stale", () => {
    const futureExpiry = new Date(NOW.getTime() + 1);
    expect(getPublicState(false, false, report(futureExpiry), null, NOW)).toBe("fresh");
    expect(getPublicState(false, false, report(futureExpiry), null, futureExpiry)).toBe("stale");
  });
});
