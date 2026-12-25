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

describe("createPublicAuditV2QueueConsumer con DS_PUBLIC_AUDIT_V2_CONCURRENCY", () => {
  async function processorsInFlight(concurrency: Record<string, string>): Promise<number> {
    let claims = 0;
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("ds_recover_expired")) return { rows: [{ ds_recover_expired_public_audits: 0 }] };
      if (sql.includes("ds_claim_next")) {
        claims += 1;
        return { rows: claims > 3 ? [] : [{
          job_id: `123e4567-e89b-42d3-a456-42661417400${claims}`, lease_token: "123e4567-e89b-42d3-a456-426614174099",
          profile_version: "public-audit-v1", hostname: "example.org", target_url: "https://example.org/",
        }] };
      }
      return { rows: [{}] };
    });
    const execute = vi.fn((_claim: unknown, signal: AbortSignal) => new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve(null), { once: true });
    }));
    const consumer = createPublicAuditV2QueueConsumer({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", ...concurrency }, {
      pool: { query } as never,
      createProcessor: () => ({ execute }),
      loopOptions: { idleDelayMs: 5 },
    });
    const controller = new AbortController();
    const running = consumer!.run(controller.signal);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const inFlight = execute.mock.calls.length;
    controller.abort();
    await running;
    return inFlight;
  }

  it("processes one job at a time by default and two with the variable set to 2", async () => {
    expect(await processorsInFlight({})).toBe(1);
    expect(await processorsInFlight({ DS_PUBLIC_AUDIT_V2_CONCURRENCY: "2" })).toBe(2);
  });

  it("stops the sibling job and fails as a whole when a processor does not confirm its stop", async () => {
    let claims = 0;
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("ds_recover_expired")) return { rows: [{ ds_recover_expired_public_audits: 0 }] };
      if (sql.includes("ds_claim_next")) {
        claims += 1;
        return { rows: claims > 2 ? [] : [{
          job_id: `123e4567-e89b-42d3-a456-42661417400${claims}`, lease_token: "123e4567-e89b-42d3-a456-426614174099",
          profile_version: "public-audit-v1", hostname: "example.org", target_url: "https://example.org/",
        }] };
      }
      return { rows: [{ ds_finish_public_audit: true }] };
    });
    const signals: AbortSignal[] = [];
    const consumer = createPublicAuditV2QueueConsumer(
      { DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true", DS_PUBLIC_AUDIT_V2_CONCURRENCY: "2" },
      {
        pool: { query } as never,
        // El primero nunca para; el segundo solo termina cuando lo abortan.
        createProcessor: () => ({ execute: vi.fn((_claim: unknown, signal: AbortSignal) => {
          const first = signals.push(signal) === 1;
          return new Promise((resolve) => {
            if (!first) signal.addEventListener("abort", () => resolve(null), { once: true });
          });
        }) }),
        loopOptions: { idleDelayMs: 5, stallTimeoutMs: 40, cleanupGraceMs: 10 },
      },
    );

    await expect(consumer!.run(new AbortController().signal)).rejects.toThrow("public_audit_processor_cleanup_unconfirmed");
    expect(signals).toHaveLength(2);
    expect(signals[1].aborted).toBe(true);
  });
});
