import { describe, expect, it, vi } from "vitest";
import { assertPublicAuditV2StartupAllowed, createPublicAuditV2QueueConsumer } from "./public-audit-v2-queue-consumer.js";

const pool = { query: vi.fn(), connect: vi.fn() };

describe("createPublicAuditV2QueueConsumer", () => {
  it("is absent when the flag is off, even with a processor", () => {
    const createProcessor = vi.fn();
    expect(createPublicAuditV2QueueConsumer({}, { pool, createProcessor })).toBeNull();
    expect(createProcessor).not.toHaveBeenCalled();
  });

  it("rejects an invalid flag", () => {
    expect(() => createPublicAuditV2QueueConsumer({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "1" }, { pool }))
      .toThrow("public_audit_v2_worker_flag_invalid");
  });

  it("aborts when enabled without a real processor", () => {
    expect(() => createPublicAuditV2QueueConsumer({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" }, { pool }))
      .toThrow("public_audit_v2_processor_unavailable");
  });

  it("runs loop and recovery together until aborted", async () => {
    const query = vi.fn(async (sql: string) => ({
      rows: sql.includes("ds_recover_expired") ? [{ ds_recover_expired_public_audits: 0 }] : [{ ds_claim_next_public_audit: null }],
    }));
    const consumer = createPublicAuditV2QueueConsumer({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" }, {
      pool: { query } as never,
      createProcessor: () => ({ execute: vi.fn() }),
      loopOptions: { idleDelayMs: 5 },
      recovery: { intervalMs: 5 },
    });
    const controller = new AbortController();
    const running = consumer!.run(controller.signal);
    await vi.waitFor(() => {
      expect(query.mock.calls.some(([sql]) => String(sql).includes("ds_recover_expired"))).toBe(true);
      expect(query.mock.calls.some(([sql]) => String(sql).includes("ds_claim_next"))).toBe(true);
    });
    controller.abort();
    await running;
  });
});

describe("assertPublicAuditV2StartupAllowed", () => {
  it("allows startup with the flag off or with a processor", () => {
    expect(() => assertPublicAuditV2StartupAllowed({})).not.toThrow();
    expect(() => assertPublicAuditV2StartupAllowed({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" }, () => ({ execute: vi.fn() }))).not.toThrow();
  });

  it("aborts when enabled without a processor", () => {
    expect(() => assertPublicAuditV2StartupAllowed({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" }))
      .toThrow("public_audit_v2_processor_unavailable");
  });
});
