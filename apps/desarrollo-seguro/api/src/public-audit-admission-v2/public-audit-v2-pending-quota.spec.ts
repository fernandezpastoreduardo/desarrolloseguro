import { describe, expect, it } from "vitest";
import { PublicAuditV2PendingQuota } from "./public-audit-v2-pending-quota.js";

const states = new Map<string, string | null>();
const reader = { readJob: async (_h: string, jobId: string) => (states.get(jobId) === null ? null : { state: states.get(jobId) ?? "queued" }) };
const make = () => new PublicAuditV2PendingQuota(reader as never);

describe("PublicAuditV2PendingQuota", () => {
  it("counts only jobs still queued or running, and frees the slot when one finishes", async () => {
    states.clear();
    const quota = make();
    for (const id of ["a", "b", "c", "d"]) quota.record("203.0.113.1", `${id}.example.org`, id);
    expect(await quota.countPending("203.0.113.1")).toBe(4);
    states.set("b", "complete");
    states.set("c", "failed");
    states.set("d", "running");
    expect(await quota.countPending("203.0.113.1")).toBe(2);
    expect(await quota.countPending("203.0.113.2")).toBe(0);
  });

  it("forgets jobs that no longer exist and does not free a slot when the read fails", async () => {
    states.clear();
    const quota = make();
    quota.record("o", "a.example.org", "a"); quota.record("o", "b.example.org", "b");
    states.set("a", null);
    expect(await quota.countPending("o")).toBe(1);
    const failing = new PublicAuditV2PendingQuota({ readJob: async () => { throw new Error("db"); } } as never);
    failing.record("o", "a.example.org", "a");
    expect(await failing.countPending("o")).toBe(1);
  });

  it("counts a job once and keeps no address: the key is a per-process HMAC", async () => {
    states.clear();
    const quota = make();
    quota.record("198.51.100.7", "a.example.org", "a"); quota.record("198.51.100.7", "a.example.org", "a");
    expect(await quota.countPending("198.51.100.7")).toBe(1);
    expect(JSON.stringify([...(quota as unknown as { pending: Map<string, unknown> }).pending.keys()])).not.toContain("198.51.100.7");
    expect(await make().countPending("198.51.100.7")).toBe(0);
  });
});
