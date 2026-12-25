import { describe, expect, it } from "vitest";
import { PublicAuditV2OriginQuota } from "./public-audit-v2-origin-quota.js";

const T0 = 1_000_000;
describe("PublicAuditV2OriginQuota", () => {
  it("lets one origin queue three analyses and then asks it to wait, without affecting another origin", () => {
    const quota = new PublicAuditV2OriginQuota();
    for (const job of ["a", "b", "c"]) {
      expect(quota.retryAfterSeconds("203.0.113.1", T0)).toBeNull();
      quota.record("203.0.113.1", job, T0);
    }
    expect(quota.retryAfterSeconds("203.0.113.1", T0 + 1_000)).toBe(599);
    expect(quota.retryAfterSeconds("203.0.113.2", T0)).toBeNull();
  });

  it("counts a job once, and frees the origin after ten minutes", () => {
    const quota = new PublicAuditV2OriginQuota();
    quota.record("o", "a", T0); quota.record("o", "a", T0 + 1); quota.record("o", "b", T0);
    expect(quota.retryAfterSeconds("o", T0)).toBeNull();
    quota.record("o", "c", T0);
    expect(quota.retryAfterSeconds("o", T0)).not.toBeNull();
    expect(quota.retryAfterSeconds("o", T0 + 10 * 60_000)).toBeNull();
  });

  it("keeps no address: the state is keyed by a per-process HMAC and a restart forgets it", () => {
    const quota = new PublicAuditV2OriginQuota();
    quota.record("198.51.100.7", "a", T0);
    expect(JSON.stringify([...(quota as unknown as { queued: Map<string, unknown> }).queued.keys()])).not.toContain("198.51.100.7");
    expect(new PublicAuditV2OriginQuota().retryAfterSeconds("198.51.100.7", T0)).toBeNull();
  });
});
