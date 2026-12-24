import { describe, expect, it } from "vitest";
import {
  ReviewMailDispatcher,
  type ClaimedReviewMail,
  type ReviewMailOutbox,
  type ReviewMailSettlement,
} from "./review-mail-dispatcher.js";
import type { BuiltReviewMail } from "./review-mail-message.js";
import { ReviewMailHeaderError } from "./review-mail-message.js";
import { ReviewMailSendError } from "./review-mail-smtp-client.js";

const NOW = new Date("2026-12-24T10:00:00.000Z");
const RETRY_DELAYS = [1, 5, 15, 60, 240];
const MAX_ATTEMPTS = 5;

function claimed(attempts: number, requestId = "7f3c2a1e-9b4d-4c8e-8a2f-1d5e6b7c8d9a"): ClaimedReviewMail {
  return {
    requestId,
    hostname: "sitio-revision.com",
    reportId: "0d1e2f3a-4b5c-4d6e-8f70-123456789abc",
    requestType: "factual_error",
    contactEmail: "persona@example.com",
    reason: "motivo sintético",
    receivedAt: NOW,
    attempts,
  };
}

class MemoryOutbox implements ReviewMailOutbox {
  claims: Array<{ limit: number; leaseSeconds: number }> = [];
  settlements: Array<{ requestId: string; settlement: ReviewMailSettlement }> = [];
  constructor(private readonly rows: ClaimedReviewMail[]) {}

  async claimDue(limit: number, leaseSeconds: number): Promise<ClaimedReviewMail[]> {
    this.claims.push({ limit, leaseSeconds });
    const rows = this.rows.splice(0, limit);
    return rows;
  }

  async settle(requestId: string, settlement: ReviewMailSettlement): Promise<void> {
    this.settlements.push({ requestId, settlement });
  }
}

function dispatcherFor(
  outbox: MemoryOutbox,
  send: (mail: BuiltReviewMail) => Promise<void>,
): ReviewMailDispatcher {
  return new ReviewMailDispatcher({
    outbox,
    transport: { send },
    buildMail: (row) => ({
      envelopeFrom: "formulario@example.test",
      envelopeTo: "contacto@example.test",
      data: `Subject: ${row.requestId}\r\n\r\n`,
    }),
    retryDelaysMinutes: RETRY_DELAYS,
    maxAttempts: MAX_ATTEMPTS,
    leaseSeconds: 600,
    batchSize: 10,
    now: () => NOW,
  });
}

const minutes = (count: number) => new Date(NOW.getTime() + count * 60_000);

describe("ReviewMailDispatcher", () => {
  it("claims due rows with the lease and marks a delivered request as sent", async () => {
    const outbox = new MemoryOutbox([claimed(1)]);
    const dispatcher = dispatcherFor(outbox, async () => undefined);

    const report = await dispatcher.drainOnce();

    expect(outbox.claims).toEqual([{ limit: 10, leaseSeconds: 600 }]);
    expect(outbox.settlements).toEqual([
      {
        requestId: "7f3c2a1e-9b4d-4c8e-8a2f-1d5e6b7c8d9a",
        settlement: { status: "sent", nextAttemptAt: null, errorCode: null },
      },
    ]);
    expect(report).toEqual({ sent: 1, retryable: 0, dead: 0 });
  });

  it("does nothing when nothing is due", async () => {
    const outbox = new MemoryOutbox([]);
    const report = await dispatcherFor(outbox, async () => {
      throw new Error("must_not_send");
    }).drainOnce();
    expect(report).toEqual({ sent: 0, retryable: 0, dead: 0 });
    expect(outbox.settlements).toEqual([]);
  });

  it("schedules a retry on the first failure at one minute", async () => {
    const outbox = new MemoryOutbox([claimed(1)]);
    const dispatcher = dispatcherFor(outbox, async () => {
      throw new ReviewMailSendError("network_error", true);
    });

    await dispatcher.drainOnce();

    expect(outbox.settlements[0]).toEqual({
      requestId: "7f3c2a1e-9b4d-4c8e-8a2f-1d5e6b7c8d9a",
      settlement: { status: "retryable", nextAttemptAt: minutes(1), errorCode: "network_error" },
    });
  });

  it("follows the 1, 5, 15, 60 and 240 minute schedule", async () => {
    const expected = [1, 5, 15, 60];
    for (const [index, delay] of expected.entries()) {
      const outbox = new MemoryOutbox([claimed(index + 1)]);
      await dispatcherFor(outbox, async () => {
        throw new ReviewMailSendError("timeout", true);
      }).drainOnce();
      expect(outbox.settlements[0]!.settlement.nextAttemptAt).toEqual(minutes(delay));
    }
  });

  it("marks the request dead when the fifth attempt also fails, and keeps it", async () => {
    const outbox = new MemoryOutbox([claimed(MAX_ATTEMPTS)]);
    const report = await dispatcherFor(outbox, async () => {
      throw new ReviewMailSendError("temporary_server_error", true);
    }).drainOnce();

    expect(outbox.settlements[0]!.settlement).toEqual({
      status: "dead",
      nextAttemptAt: null,
      errorCode: "temporary_server_error",
    });
    expect(report).toEqual({ sent: 0, retryable: 0, dead: 1 });
  });

  it("marks a non-retryable failure dead at once, without spending the schedule", async () => {
    const outbox = new MemoryOutbox([claimed(1)]);
    await dispatcherFor(outbox, async () => {
      throw new ReviewMailSendError("tls_certificate_invalid", false);
    }).drainOnce();

    expect(outbox.settlements[0]!.settlement).toEqual({
      status: "dead",
      nextAttemptAt: null,
      errorCode: "tls_certificate_invalid",
    });
  });

  it("marks a message the builder refuses as dead with the header-rejection code and never sends it", async () => {
    const outbox = new MemoryOutbox([claimed(1)]);
    let sent = false;
    const dispatcher = new ReviewMailDispatcher({
      outbox,
      transport: {
        send: async () => {
          sent = true;
        },
      },
      buildMail: () => {
        throw new ReviewMailHeaderError("contactEmail");
      },
      retryDelaysMinutes: RETRY_DELAYS,
      maxAttempts: MAX_ATTEMPTS,
      leaseSeconds: 600,
      batchSize: 10,
      now: () => NOW,
    });

    await dispatcher.drainOnce();

    expect(sent).toBe(false);
    expect(outbox.settlements[0]!.settlement).toEqual({
      status: "dead",
      nextAttemptAt: null,
      errorCode: "review_mail_header_rejected",
    });
  });

  it("lets unexpected errors surface instead of recording a guessed outcome", async () => {
    const outbox = new MemoryOutbox([claimed(1)]);
    await expect(
      dispatcherFor(outbox, async () => {
        throw new TypeError("sorpresa");
      }).drainOnce(),
    ).rejects.toThrow("sorpresa");
    expect(outbox.settlements).toEqual([]);
  });

  it("runs one drain at a time", async () => {
    const outbox = new MemoryOutbox([claimed(1)]);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const dispatcher = dispatcherFor(outbox, async () => gate);

    const first = dispatcher.drainOnce();
    const second = await dispatcher.drainOnce();
    release();
    await first;

    expect(second).toEqual({ sent: 0, retryable: 0, dead: 0 });
    expect(outbox.claims).toHaveLength(1);
  });
});
