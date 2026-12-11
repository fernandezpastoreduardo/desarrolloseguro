import { describe, expect, it, vi } from "vitest";
import { createPublicAuditCaptureBudgetLedgerV2, PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2 } from "./public-audit-capture-budget-ledger-v2.js";
import {
  createPublicAuditCaptureBudgetArbiterV2,
  PUBLIC_AUDIT_CAPTURE_BUDGET_ARBITER_MAX_RESERVATIONS_V2,
  type PublicAuditBudgetReserveV2,
} from "./public-audit-capture-budget-arbiter-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
};

describe("public audit capture budget arbiter v2", () => {
  it("grants once and charges sender and receiver bytes before retained callback", async () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
    const retained = vi.fn(() => expect(ledger.snapshot().consumedBytes).toBe(6));
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger, createId: ids(), retainChunk: retained, abort: vi.fn(),
    });
    const request = reserve({ byteLength: 3 });
    const grant = await arbiter.reserve(request);

    expect(grant).toMatchObject({ decision: "granted", reservationId: request.reservationId, byteLength: 3 });
    const ack = await arbiter.acceptChunk(chunkHeader(grant, 1), Buffer.from("abc"));

    expect(ack).toMatchObject({ status: "accepted", chunkSequence: 1, grantId: grant.grantId });
    expect(retained).toHaveBeenCalledOnce();
    expect(ledger.snapshot().consumedBytes).toBe(6);
    expect(arbiter.snapshot()).toMatchObject({ acceptedChunks: 1, outstandingGrant: false, aborted: false });
  });

  it("returns the same pending grant after an identical reservation retry without double charging", async () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger, createId: ids(), retainChunk: vi.fn(), abort: vi.fn(),
    });
    const request = reserve({ byteLength: 4 });

    const first = await arbiter.reserve(request);
    const retry = await arbiter.reserve(request);

    expect(retry).toEqual(first);
    expect(ledger.snapshot().consumedBytes).toBe(4);
  });

  it("rejects conflicting reservation reuse, a second in-flight grant, and grants reused after consumption", async () => {
    const abort = vi.fn();
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity,
      ledger: createPublicAuditCaptureBudgetLedgerV2(identity.analysisId),
      createId: ids(), retainChunk: vi.fn(), abort,
    });
    const firstRequest = reserve({ byteLength: 3 });
    const firstGrant = await arbiter.reserve(firstRequest);

    await expect(arbiter.reserve(reserve({ reservationId: "123e4567-e89b-42d3-a456-426614174051", byteLength: 1 })))
      .rejects.toThrow("public_audit_capture_budget_protocol_failed");
    expect(abort).toHaveBeenCalledWith("capture_protocol_failed");

    const second = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger: createPublicAuditCaptureBudgetLedgerV2(identity.analysisId),
      createId: ids(70), retainChunk: vi.fn(), abort: vi.fn(),
    });
    const grant = await second.reserve(firstRequest);
    await second.acceptChunk(chunkHeader(grant, 1), Buffer.from("abc"));
    await expect(second.reserve(firstRequest)).rejects.toThrow("public_audit_capture_budget_protocol_failed");
    expect(firstGrant.grantId).toBeDefined();
  });

  it("rejects cross-run identity and invalid attribution before granting credit", async () => {
    const abort = vi.fn();
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger: createPublicAuditCaptureBudgetLedgerV2(identity.analysisId),
      createId: ids(), retainChunk: vi.fn(), abort,
    });
    const crossed = { ...reserve({ byteLength: 3 }), runId: "123e4567-e89b-42d3-a456-426614174099" };
    const invalidPhase = reserve({ scope: { kind: "checkpoint", branch: "reject", phase: "accepted", checkpoint: "initial" } });

    await expect(arbiter.reserve(crossed)).rejects.toThrow("public_audit_capture_budget_protocol_failed");
    const otherArbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger: createPublicAuditCaptureBudgetLedgerV2(identity.analysisId),
      createId: ids(80), retainChunk: vi.fn(), abort: vi.fn(),
    });
    await expect(otherArbiter.reserve(invalidPhase)).rejects.toThrow("public_audit_capture_budget_protocol_failed");
    expect(abort).toHaveBeenCalledWith("capture_protocol_failed");
  });

  it("rejects wrong grant, sequence, and payload length without retaining a chunk", async () => {
    const retained = vi.fn();
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger: createPublicAuditCaptureBudgetLedgerV2(identity.analysisId),
      createId: ids(), retainChunk: retained, abort: vi.fn(),
    });
    const grant = await arbiter.reserve(reserve({ byteLength: 3 }));

    await expect(arbiter.acceptChunk(chunkHeader(grant, 2), Buffer.from("abc")))
      .rejects.toThrow("public_audit_capture_budget_protocol_failed");
    expect(retained).not.toHaveBeenCalled();

    const valid = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger: createPublicAuditCaptureBudgetLedgerV2(identity.analysisId),
      createId: ids(90), retainChunk: retained, abort: vi.fn(),
    });
    const validGrant = await valid.reserve(reserve({ byteLength: 3 }));
    await expect(valid.acceptChunk(chunkHeader(validGrant, 1), Buffer.from("ab")))
      .rejects.toThrow("public_audit_capture_budget_protocol_failed");
    expect(retained).not.toHaveBeenCalled();
  });

  it("replays the exact last chunk ack idempotently and rejects a conflicting replay", async () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
    const retained = vi.fn();
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger, createId: ids(), retainChunk: retained, abort: vi.fn(),
    });
    const grant = await arbiter.reserve(reserve({ byteLength: 3 }));
    const header = chunkHeader(grant, 1);
    const payload = Buffer.from("abc");
    const ack = await arbiter.acceptChunk(header, payload);

    await expect(arbiter.acceptChunk(header, Buffer.from("abc"))).resolves.toEqual(ack);
    expect(retained).toHaveBeenCalledOnce();
    expect(ledger.snapshot().consumedBytes).toBe(6);
    await expect(arbiter.acceptChunk(header, Buffer.from("xyz")))
      .rejects.toThrow("public_audit_capture_budget_protocol_failed");
  });

  it("supports the documented maximum grant count without failing valid evidence cardinality early", async () => {
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity,
      ledger: createPublicAuditCaptureBudgetLedgerV2(identity.analysisId),
      createId: ids(10_000), retainChunk: vi.fn(), abort: vi.fn(),
    });

    for (let index = 0; index < PUBLIC_AUDIT_CAPTURE_BUDGET_ARBITER_MAX_RESERVATIONS_V2; index += 1) {
      const reservationId = uuid(index + 1);
      const grant = await arbiter.reserve(reserve({
        reservationId, byteLength: 1,
      }));
      expect(grant.chunkSequence).toBe(index + 1);
      await arbiter.acceptChunk(chunkHeader(grant, grant.chunkSequence), Buffer.from([index % 256]));
    }

    expect(arbiter.snapshot()).toMatchObject({
      acceptedChunks: PUBLIC_AUDIT_CAPTURE_BUDGET_ARBITER_MAX_RESERVATIONS_V2,
      aborted: false,
      outstandingGrant: false,
    });
    await expect(arbiter.reserve(reserve({
      reservationId: uuid(PUBLIC_AUDIT_CAPTURE_BUDGET_ARBITER_MAX_RESERVATIONS_V2 + 1),
      byteLength: 1,
    }))).rejects.toThrow("public_audit_capture_budget_protocol_failed");
  });

  it("returns detached frozen grants and does not retain mutable request/header references", async () => {
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger: createPublicAuditCaptureBudgetLedgerV2(identity.analysisId),
      createId: ids(), retainChunk: vi.fn(), abort: vi.fn(),
    });
    const request = reserve({ scope: { kind: "analysis_bundle" } });
    const grant = await arbiter.reserve(request);
    const snapshot = { ...grant };
    request.byteLength = 100;
    expect(() => { (grant as { byteLength: number | null }).byteLength = 200; }).toThrow();

    const retry = await arbiter.reserve(reserve({ scope: { kind: "analysis_bundle" } }));
    expect(retry).toEqual(snapshot);
    expect(Object.isFrozen(retry)).toBe(true);
  });

  it("denies over-budget reservations, charges nothing rejected, and aborts with the typed cause", async () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
    ledger.reserve(PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2 - 2);
    const abort = vi.fn();
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger, createId: ids(), retainChunk: vi.fn(), abort,
    });

    const rejected = await arbiter.reserve(reserve({ byteLength: 3 }));

    expect(rejected).toMatchObject({ decision: "rejected", causeCode: "capture_budget_exceeded", byteLength: null });
    expect(ledger.snapshot().consumedBytes).toBe(PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2 - 2);
    expect(abort).toHaveBeenCalledWith("capture_budget_exceeded");
    expect(arbiter.snapshot().aborted).toBe(true);
  });

  it("does not retain bytes when receiver-side reservation exceeds the remaining global quota", async () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
    ledger.reserve(PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2 - 5);
    const retained = vi.fn();
    const abort = vi.fn();
    const arbiter = createPublicAuditCaptureBudgetArbiterV2({
      ...identity, ledger, createId: ids(), retainChunk: retained, abort,
    });
    const grant = await arbiter.reserve(reserve({ byteLength: 3 }));
    const ack = await arbiter.acceptChunk(chunkHeader(grant, 1), Buffer.from("abc"));

    expect(ack).toMatchObject({ status: "rejected", causeCode: "capture_budget_exceeded" });
    expect(retained).not.toHaveBeenCalled();
    expect(abort).toHaveBeenCalledWith("capture_budget_exceeded");
  });
});

function reserve(overrides: Partial<PublicAuditBudgetReserveV2> = {}): PublicAuditBudgetReserveV2 {
  return {
    protocolVersion: 2,
    kind: "budget_reserve",
    ...identity,
    reservationId: "123e4567-e89b-42d3-a456-426614174050",
    purpose: "sanitized_bundle",
    scope: { kind: "analysis_bundle" },
    byteLength: 3,
    ...overrides,
  };
}

function chunkHeader(grant: Awaited<ReturnType<ReturnType<typeof createPublicAuditCaptureBudgetArbiterV2>["reserve"]>>, chunkSequence: number) {
  return {
    protocolVersion: 2 as const,
    kind: "budgeted_chunk" as const,
    ...identity,
    grantId: grant.grantId!,
    reservationId: grant.reservationId,
    chunkSequence,
    byteLength: grant.byteLength!,
  };
}

function ids(start = 60): () => string {
  let next = start;
  return () => uuid(100_000 + next++);
}

function uuid(value: number): string {
  return `123e4567-e89b-42d3-a456-${value.toString(16).padStart(12, "0")}`;
}
