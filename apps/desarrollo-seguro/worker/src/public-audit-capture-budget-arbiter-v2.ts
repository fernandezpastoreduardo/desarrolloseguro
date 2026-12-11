import { createHash } from "node:crypto";
import {
  PublicAuditCaptureBudgetExceededV2,
  type PublicAuditCaptureBudgetLedgerV2,
} from "./public-audit-capture-budget-ledger-v2.js";

export const PUBLIC_AUDIT_CAPTURE_BUDGET_CHUNK_BYTES_V2 = 512 * 1024;
const MAX_CHUNK_BYTES = PUBLIC_AUDIT_CAPTURE_BUDGET_CHUNK_BYTES_V2;
export const PUBLIC_AUDIT_CAPTURE_BUDGET_ARBITER_MAX_RESERVATIONS_V2 = 8_192;
const MAX_RESERVATIONS = PUBLIC_AUDIT_CAPTURE_BUDGET_ARBITER_MAX_RESERVATIONS_V2;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export type PublicAuditBudgetIdentityV2 = {
  analysisId: string;
  runId: string;
  requestId: string;
};

export type PublicAuditBudgetScopeV2 =
  | {
    kind: "checkpoint";
    branch: "reject" | "accept_withdraw";
    phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
    checkpoint: "initial" | "after_action" | "after_reload";
  }
  | { kind: "analysis_bundle" };

export type PublicAuditBudgetReserveV2 = PublicAuditBudgetIdentityV2 & {
  protocolVersion: 2;
  kind: "budget_reserve";
  reservationId: string;
  purpose: "captured_evidence" | "sanitized_bundle" | "retry_copy";
  scope: PublicAuditBudgetScopeV2;
  byteLength: number;
};

export type PublicAuditBudgetGrantV2 = PublicAuditBudgetIdentityV2 & {
  protocolVersion: 2;
  kind: "budget_grant";
  reservationId: string;
  chunkSequence: number;
  grantId: string | null;
  decision: "granted" | "rejected";
  byteLength: number | null;
  causeCode: "capture_budget_exceeded" | null;
};

export type PublicAuditBudgetedChunkHeaderV2 = PublicAuditBudgetIdentityV2 & {
  protocolVersion: 2;
  kind: "budgeted_chunk";
  grantId: string;
  reservationId: string;
  chunkSequence: number;
  byteLength: number;
};

export type PublicAuditBudgetChunkAckV2 = PublicAuditBudgetIdentityV2 & {
  protocolVersion: 2;
  kind: "budget_chunk_ack";
  grantId: string;
  reservationId: string;
  chunkSequence: number;
  status: "accepted" | "rejected";
  causeCode: "capture_budget_exceeded" | "capture_protocol_failed" | null;
};

export type PublicAuditCaptureBudgetArbiterSnapshotV2 = {
  acceptedChunks: number;
  outstandingGrant: boolean;
  aborted: boolean;
};

export type PublicAuditCaptureBudgetArbiterV2 = {
  reserve(input: unknown): Promise<PublicAuditBudgetGrantV2>;
  acceptChunk(headerInput: unknown, payload: Uint8Array): Promise<PublicAuditBudgetChunkAckV2>;
  snapshot(): PublicAuditCaptureBudgetArbiterSnapshotV2;
};

export type PublicAuditCaptureBudgetArbiterDependenciesV2 = PublicAuditBudgetIdentityV2 & {
  ledger: PublicAuditCaptureBudgetLedgerV2;
  createId(): string;
  retainChunk(input: { header: PublicAuditBudgetedChunkHeaderV2; payload: Uint8Array }): Promise<void> | void;
  abort(causeCode: "capture_budget_exceeded" | "capture_protocol_failed"): Promise<void> | void;
};

type ReservationState = {
  request: PublicAuditBudgetReserveV2;
  grant: PublicAuditBudgetGrantV2;
  state: "pending" | "consumed" | "rejected";
};

/** Coordinator-side authority for a single analysis-scoped capture budget. */
export function createPublicAuditCaptureBudgetArbiterV2(
  dependencies: PublicAuditCaptureBudgetArbiterDependenciesV2,
): PublicAuditCaptureBudgetArbiterV2 {
  validateDependencies(dependencies);
  const reservations = new Map<string, ReservationState>();
  const grantIds = new Set<string>();
  let outstanding: ReservationState | undefined;
  let acceptedChunks = 0;
  let expectedSequence = 1;
  let aborted = false;
  let abortPromise: Promise<void> | undefined;
  let reservationCount = 0;
  let lastAccepted: { header: PublicAuditBudgetedChunkHeaderV2; payloadDigest: string; ack: PublicAuditBudgetChunkAckV2 } | undefined;

  return {
    async reserve(input) {
      assertOpen();
      let request: PublicAuditBudgetReserveV2;
      try { request = parseReserve(input, dependencies); } catch { return protocolFailure(); }
      const existing = reservations.get(request.reservationId);
      if (existing) {
        if (!sameRequest(existing.request, request) || existing.state !== "pending" || existing !== outstanding) {
          return protocolFailure();
        }
        return existing.grant;
      }
      if (outstanding || reservationCount >= MAX_RESERVATIONS) {
        return protocolFailure();
      }
      if (grantIds.has(request.reservationId)) return protocolFailure();
      const grantId = dependencies.createId();
      if (!isUuid(grantId) || grantId === request.reservationId || grantId === request.analysisId ||
          grantId === request.runId || grantId === request.requestId || reservations.has(grantId) || grantIds.has(grantId)) {
        return protocolFailure();
      }
      grantIds.add(grantId);
      reservationCount += 1;
      let grant: PublicAuditBudgetGrantV2;
      try {
        dependencies.ledger.reserve(request.byteLength);
        grant = Object.freeze({
          protocolVersion: 2,
          kind: "budget_grant",
          analysisId: request.analysisId,
          runId: request.runId,
          requestId: request.requestId,
          reservationId: request.reservationId,
          chunkSequence: expectedSequence,
          grantId,
          decision: "granted",
          byteLength: request.byteLength,
          causeCode: null,
        });
      } catch (error) {
        if (!(error instanceof PublicAuditCaptureBudgetExceededV2)) return protocolFailure();
        grant = Object.freeze({
          protocolVersion: 2,
          kind: "budget_grant",
          analysisId: request.analysisId,
          runId: request.runId,
          requestId: request.requestId,
          reservationId: request.reservationId,
          chunkSequence: expectedSequence,
          grantId: null,
          decision: "rejected",
          byteLength: null,
          causeCode: "capture_budget_exceeded",
        });
        const rejected: ReservationState = { request, grant, state: "rejected" };
        reservations.set(request.reservationId, rejected);
        aborted = true;
        await abortOnce("capture_budget_exceeded");
        return grant;
      }

      const state: ReservationState = { request, grant, state: "pending" };
      reservations.set(request.reservationId, state);
      outstanding = state;
      return grant;
    },

    async acceptChunk(headerInput, payload) {
      assertOpen();
      if (!(payload instanceof Uint8Array) || payload.byteLength < 1 || payload.byteLength > MAX_CHUNK_BYTES) {
        return protocolFailure();
      }
      let header: PublicAuditBudgetedChunkHeaderV2;
      try { header = parseChunkHeader(headerInput, dependencies); } catch { return protocolFailure(); }
      if (payload.byteLength !== header.byteLength) return protocolFailure();
      if (lastAccepted && sameHeader(lastAccepted.header, header)) {
        const digest = createHash("sha256").update(payload).digest("hex");
        if (payload.byteLength === header.byteLength && digest === lastAccepted.payloadDigest) return lastAccepted.ack;
        return protocolFailure();
      }
      const state = outstanding;
      if (!state || state.state !== "pending" ||
          header.grantId !== state.grant.grantId || header.reservationId !== state.request.reservationId ||
          header.chunkSequence !== state.grant.chunkSequence || header.byteLength !== state.request.byteLength ||
          payload.byteLength !== state.request.byteLength) return protocolFailure();

      state.state = "consumed";
      try {
        dependencies.ledger.reserve(payload.byteLength);
        const ownedPayload = Buffer.from(payload);
        const digest = createHash("sha256").update(ownedPayload).digest("hex");
        await dependencies.retainChunk({ header, payload: ownedPayload });
        const accepted = ack(header, "accepted", null);
        lastAccepted = { header, payloadDigest: digest, ack: accepted };
      } catch (error) {
        if (error instanceof PublicAuditCaptureBudgetExceededV2) {
          aborted = true;
          outstanding = undefined;
          await abortOnce("capture_budget_exceeded");
          return ack(header, "rejected", "capture_budget_exceeded");
        }
        return protocolFailure();
      }
      acceptedChunks += 1;
      expectedSequence += 1;
      outstanding = undefined;
      return lastAccepted!.ack;
    },

    snapshot() {
      return { acceptedChunks, outstandingGrant: outstanding !== undefined, aborted };
    },
  };

  function assertOpen(): void {
    if (aborted) throw new Error("public_audit_capture_budget_arbiter_closed");
  }

  async function protocolFailure(): Promise<never> {
    aborted = true;
    outstanding = undefined;
    await abortOnce("capture_protocol_failed");
    throw new Error("public_audit_capture_budget_protocol_failed");
  }

  async function abortOnce(causeCode: "capture_budget_exceeded" | "capture_protocol_failed"): Promise<void> {
    abortPromise ??= Promise.resolve(dependencies.abort(causeCode));
    await abortPromise;
  }
}

function parseReserve(input: unknown, identity: PublicAuditBudgetIdentityV2): PublicAuditBudgetReserveV2 {
  if (!isRecord(input) || !exactKeys(input, [
    "protocolVersion", "kind", "analysisId", "runId", "requestId", "reservationId",
    "purpose", "scope", "byteLength",
  ]) || input.protocolVersion !== 2 || input.kind !== "budget_reserve" ||
      input.analysisId !== identity.analysisId || input.runId !== identity.runId || input.requestId !== identity.requestId ||
      !isUuid(input.reservationId) ||
      !isOneOf(["captured_evidence", "sanitized_bundle", "retry_copy"], input.purpose) ||
      !isSafePositiveInteger(input.byteLength) || input.byteLength > MAX_CHUNK_BYTES || !isValidScope(input.scope) ||
      input.scope.kind === "analysis_bundle" && input.purpose === "captured_evidence") invalid();
  return Object.freeze({
    protocolVersion: 2,
    kind: "budget_reserve",
    analysisId: identity.analysisId,
    runId: identity.runId,
    requestId: identity.requestId,
    reservationId: input.reservationId,
    purpose: input.purpose,
    scope: parseScope(input.scope),
    byteLength: input.byteLength,
  });
}

function parseChunkHeader(input: unknown, identity: PublicAuditBudgetIdentityV2): PublicAuditBudgetedChunkHeaderV2 {
  if (!isRecord(input) || !exactKeys(input, [
    "protocolVersion", "kind", "analysisId", "runId", "requestId", "grantId", "reservationId",
    "chunkSequence", "byteLength",
  ]) || input.protocolVersion !== 2 || input.kind !== "budgeted_chunk" ||
      input.analysisId !== identity.analysisId || input.runId !== identity.runId || input.requestId !== identity.requestId ||
      !isUuid(input.grantId) || !isUuid(input.reservationId) || !isSafePositiveInteger(input.chunkSequence) ||
      !isSafePositiveInteger(input.byteLength) || input.byteLength > MAX_CHUNK_BYTES) protocolInvalid();
  return Object.freeze({
    protocolVersion: 2,
    kind: "budgeted_chunk",
    analysisId: identity.analysisId,
    runId: identity.runId,
    requestId: identity.requestId,
    grantId: input.grantId,
    reservationId: input.reservationId,
    chunkSequence: input.chunkSequence,
    byteLength: input.byteLength,
  });
}

function parseScope(input: unknown): PublicAuditBudgetScopeV2 {
  if (!isValidScope(input) || input.kind === "analysis_bundle") return Object.freeze({ kind: "analysis_bundle" });
  return Object.freeze({
    kind: "checkpoint",
    branch: input.branch,
    phase: input.phase,
    checkpoint: input.checkpoint,
  });
}

function isValidScope(input: unknown): input is PublicAuditBudgetScopeV2 {
  if (!isRecord(input)) return false;
  if (input.kind === "analysis_bundle") return exactKeys(input, ["kind"]);
  if (input.kind !== "checkpoint" || !exactKeys(input, ["kind", "branch", "phase", "checkpoint"])) return false;
  if (input.branch === "reject") {
    return input.phase === "before_consent" && input.checkpoint === "initial" ||
      input.phase === "rejected" && input.checkpoint === "after_action";
  }
  return input.branch === "accept_withdraw" && (
    input.phase === "before_consent" && input.checkpoint === "initial" ||
    input.phase === "accepted" && (input.checkpoint === "after_action" || input.checkpoint === "after_reload") ||
    input.phase === "after_withdrawal" && (input.checkpoint === "after_action" || input.checkpoint === "after_reload")
  );
}

function sameRequest(left: PublicAuditBudgetReserveV2, right: PublicAuditBudgetReserveV2): boolean {
  return left.analysisId === right.analysisId && left.runId === right.runId && left.requestId === right.requestId &&
    left.reservationId === right.reservationId &&
    left.purpose === right.purpose && left.byteLength === right.byteLength && sameScope(left.scope, right.scope);
}

function sameHeader(left: PublicAuditBudgetedChunkHeaderV2, right: PublicAuditBudgetedChunkHeaderV2): boolean {
  return left.analysisId === right.analysisId && left.runId === right.runId && left.requestId === right.requestId &&
    left.grantId === right.grantId && left.reservationId === right.reservationId &&
    left.chunkSequence === right.chunkSequence && left.byteLength === right.byteLength;
}

function sameScope(left: PublicAuditBudgetScopeV2, right: PublicAuditBudgetScopeV2): boolean {
  if (left.kind !== right.kind) return false;
  if (left.kind === "analysis_bundle" || right.kind === "analysis_bundle") return true;
  return left.branch === right.branch && left.phase === right.phase && left.checkpoint === right.checkpoint;
}

function ack(
  header: PublicAuditBudgetedChunkHeaderV2,
  status: PublicAuditBudgetChunkAckV2["status"],
  causeCode: PublicAuditBudgetChunkAckV2["causeCode"],
): PublicAuditBudgetChunkAckV2 {
  return Object.freeze({
    protocolVersion: 2,
    kind: "budget_chunk_ack",
    analysisId: header.analysisId,
    runId: header.runId,
    requestId: header.requestId,
    grantId: header.grantId,
    reservationId: header.reservationId,
    chunkSequence: header.chunkSequence,
    status,
    causeCode,
  });
}

function validateDependencies(input: PublicAuditCaptureBudgetArbiterDependenciesV2): void {
  if (!input || !isUuid(input.analysisId) || !isUuid(input.runId) || !isUuid(input.requestId) ||
      new Set([input.analysisId, input.runId, input.requestId]).size !== 3 ||
      input.ledger.snapshot().analysisId !== input.analysisId || typeof input.createId !== "function" ||
      typeof input.retainChunk !== "function" || typeof input.abort !== "function") {
    throw new Error("public_audit_capture_budget_arbiter_configuration_invalid");
  }
}

function protocolInvalid(): never {
  throw new Error("public_audit_capture_budget_protocol_failed");
}

function invalid(): never {
  return protocolInvalid();
}

function exactKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(input);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(input, key));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function isUuid(input: unknown): input is string {
  return typeof input === "string" && UUID.test(input);
}

function isSafePositiveInteger(input: unknown): input is number {
  return Number.isSafeInteger(input) && (input as number) > 0;
}

function isOneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input);
}
