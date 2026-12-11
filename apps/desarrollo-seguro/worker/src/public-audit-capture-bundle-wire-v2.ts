import {
  requireValidatedPublicAuditCaptureBundleV2,
  type PublicAuditCaptureBundleV2,
} from "./public-audit-capture-bundle-v2.js";
import {
  PUBLIC_AUDIT_CAPTURE_BUDGET_CHUNK_BYTES_V2,
  type PublicAuditBudgetChunkAckV2,
  type PublicAuditBudgetGrantV2,
  type PublicAuditBudgetIdentityV2,
  type PublicAuditBudgetReserveV2,
  type PublicAuditBudgetedChunkHeaderV2,
} from "./public-audit-capture-budget-arbiter-v2.js";

const SAFE_ASCII = /^[-A-Za-z0-9._:]*$/u;
const MAX_DEPTH = 16;
const MAX_ARRAY_LENGTH = 400;
const MAX_OBJECT_KEYS = 32;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

type JsonToken = string | number;

export type PublicAuditCaptureBundleWireV2Dependencies = PublicAuditBudgetIdentityV2 & {
  createReservationId(): string;
  reserve(input: PublicAuditBudgetReserveV2): Promise<PublicAuditBudgetGrantV2>;
  allocate(byteLength: number): Uint8Array;
  send(header: PublicAuditBudgetedChunkHeaderV2, payload: Uint8Array): Promise<PublicAuditBudgetChunkAckV2>;
};

export type PublicAuditCaptureBundleWireV2Result = {
  byteLength: number;
  chunkCount: number;
};

/** Measures canonical JSON UTF-8 bytes without creating an output string or buffer. */
export function measurePublicAuditCaptureBundleJsonBytesV2(input: unknown): number {
  const bundle = requireValidatedPublicAuditCaptureBundleV2(input);
  return measureJsonValue(bundle, 0, new WeakSet());
}

/** Streams canonical schema JSON in credited chunks; no full payload string or concatenation is created. */
export async function serializePublicAuditCaptureBundleV2(
  input: unknown,
  dependencies: PublicAuditCaptureBundleWireV2Dependencies,
): Promise<PublicAuditCaptureBundleWireV2Result> {
  validateDependencies(dependencies);
  const bundle: PublicAuditCaptureBundleV2 = requireValidatedPublicAuditCaptureBundleV2(input);
  const byteLength = measureJsonValue(bundle, 0, new WeakSet());
  const tokens = encodeJsonTokens(bundle);
  const usedReservationIds = new Set<string>();
  let token = nextToken(tokens);
  let tokenOffset = 0;
  let sourceOffset = 0;
  let chunkCount = 0;

  while (sourceOffset < byteLength) {
    const chunkLength = Math.min(PUBLIC_AUDIT_CAPTURE_BUDGET_CHUNK_BYTES_V2, byteLength - sourceOffset);
    chunkCount += 1;
    const reservationId = dependencies.createReservationId();
    if (!isUuid(reservationId) || usedReservationIds.has(reservationId) ||
        [dependencies.analysisId, dependencies.runId, dependencies.requestId].includes(reservationId)) invalid();
    usedReservationIds.add(reservationId);
    const request: PublicAuditBudgetReserveV2 = Object.freeze({
      protocolVersion: 2,
      kind: "budget_reserve",
      analysisId: dependencies.analysisId,
      runId: dependencies.runId,
      requestId: dependencies.requestId,
      reservationId,
      purpose: "sanitized_bundle",
      scope: Object.freeze({ kind: "analysis_bundle" }),
      byteLength: chunkLength,
    });
    const grant = await dependencies.reserve(request);
    validateGrant(grant, request);

    let payload: Uint8Array | undefined;
    try { payload = dependencies.allocate(chunkLength); } catch { invalid(); }
    if (!(payload instanceof Uint8Array) || payload.byteLength !== chunkLength) invalid();
    let targetOffset = 0;
    while (targetOffset < chunkLength) {
      if (token === undefined) invalid();
      const written = writeToken(token, tokenOffset, payload, targetOffset);
      if (written < 1) invalid();
      targetOffset += written;
      tokenOffset += written;
      sourceOffset += written;
      if (tokenComplete(token, tokenOffset)) {
        token = nextToken(tokens);
        tokenOffset = 0;
      }
    }

    const header: PublicAuditBudgetedChunkHeaderV2 = Object.freeze({
      protocolVersion: 2,
      kind: "budgeted_chunk",
      analysisId: dependencies.analysisId,
      runId: dependencies.runId,
      requestId: dependencies.requestId,
      grantId: grant.grantId!,
      reservationId,
      chunkSequence: grant.chunkSequence,
      byteLength: chunkLength,
    });
    const ack = await dependencies.send(header, payload);
    validateAck(ack, header);
    payload = undefined;
  }

  if (token !== undefined || nextToken(tokens) !== undefined || sourceOffset !== byteLength) invalid();
  return { byteLength, chunkCount };
}

function measureJsonValue(value: unknown, depth: number, ancestors: WeakSet<object>): number {
  if (depth > MAX_DEPTH) invalid();
  if (value === null) return 4;
  if (value === true) return 4;
  if (value === false) return 5;
  if (typeof value === "string") {
    if (value.length === 0 || !SAFE_ASCII.test(value)) invalid();
    return value.length + 2;
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) invalid();
    return integerDigits(value);
  }
  if (typeof value !== "object") invalid();
  if (ancestors.has(value)) invalid();
  if (Array.isArray(value)) {
    if (Object.getPrototypeOf(value) !== Array.prototype || value.length > MAX_ARRAY_LENGTH) invalid();
    ancestors.add(value);
    let size = 2;
    for (let index = 0; index < value.length; index += 1) {
      if (!Object.hasOwn(value, index)) invalid();
      if (index > 0) size += 1;
      size += measureJsonValue(value[index], depth + 1, ancestors);
    }
    ancestors.delete(value);
    return size;
  }
  if (!isRecord(value) || Object.getPrototypeOf(value) !== Object.prototype) invalid();
  ancestors.add(value);
  let size = 2;
  let keyCount = 0;
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue;
    if (++keyCount > MAX_OBJECT_KEYS || key.length === 0 || !SAFE_ASCII.test(key)) invalid();
    if (keyCount > 1) size += 1;
    size += key.length + 3 + measureJsonValue(value[key], depth + 1, ancestors);
  }
  ancestors.delete(value);
  return size;
}

function* encodeJsonTokens(value: unknown): Generator<JsonToken> {
  if (value === null) { yield "null"; return; }
  if (value === true) { yield "true"; return; }
  if (value === false) { yield "false"; return; }
  if (typeof value === "string") {
    yield "\"";
    yield value;
    yield "\"";
    return;
  }
  if (typeof value === "number") { yield value; return; }
  if (Array.isArray(value)) {
    yield "[";
    for (let index = 0; index < value.length; index += 1) {
      if (index > 0) yield ",";
      yield* encodeJsonTokens(value[index]);
    }
    yield "]";
    return;
  }
  if (!isRecord(value)) invalid();
  yield "{";
  let first = true;
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue;
    if (!first) yield ",";
    first = false;
    yield "\"";
    yield key;
    yield "\":";
    yield* encodeJsonTokens(value[key]);
  }
  yield "}";
}

function writeToken(token: JsonToken, tokenOffset: number, target: Uint8Array, targetOffset: number): number {
  const available = target.byteLength - targetOffset;
  const tokenLength = typeof token === "string" ? token.length : integerDigits(token);
  const count = Math.min(available, tokenLength - tokenOffset);
  for (let index = 0; index < count; index += 1) {
    const sourceIndex = tokenOffset + index;
    target[targetOffset + index] = typeof token === "string"
      ? token.charCodeAt(sourceIndex)
      : integerDigit(token, tokenLength, sourceIndex);
  }
  return count;
}

function tokenComplete(token: JsonToken, tokenOffset: number): boolean {
  return tokenOffset === (typeof token === "string" ? token.length : integerDigits(token));
}

function integerDigits(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) invalid();
  let digits = 1;
  while (value >= 10) {
    value = Math.floor(value / 10);
    digits += 1;
  }
  return digits;
}

function integerDigit(value: number, digits: number, index: number): number {
  const divisor = 10 ** (digits - index - 1);
  return 48 + Math.floor(value / divisor) % 10;
}

function nextToken(tokens: Generator<JsonToken>): JsonToken | undefined {
  const next = tokens.next();
  return next.done ? undefined : next.value;
}

function validateGrant(grant: PublicAuditBudgetGrantV2, request: PublicAuditBudgetReserveV2): void {
  if (!isRecord(grant) || !exactKeys(grant, [
    "protocolVersion", "kind", "analysisId", "runId", "requestId", "reservationId", "chunkSequence",
    "grantId", "decision", "byteLength", "causeCode",
  ]) || grant.protocolVersion !== 2 || grant.kind !== "budget_grant" ||
      grant.analysisId !== request.analysisId || grant.runId !== request.runId || grant.requestId !== request.requestId ||
      grant.reservationId !== request.reservationId || !Number.isSafeInteger(grant.chunkSequence) ||
      grant.chunkSequence < 1) invalid();
  if (grant.decision === "rejected" && grant.causeCode === "capture_budget_exceeded" &&
      grant.grantId === null && grant.byteLength === null) {
    throw new Error("capture_budget_exceeded");
  }
  if (grant.decision !== "granted" || grant.causeCode !== null || !isUuid(grant.grantId) ||
      grant.byteLength !== request.byteLength) invalid();
}

function validateAck(ack: PublicAuditBudgetChunkAckV2, header: PublicAuditBudgetedChunkHeaderV2): void {
  if (!isRecord(ack) || !exactKeys(ack, [
    "protocolVersion", "kind", "analysisId", "runId", "requestId", "grantId", "reservationId",
    "chunkSequence", "status", "causeCode",
  ]) || ack.protocolVersion !== 2 || ack.kind !== "budget_chunk_ack" ||
      ack.analysisId !== header.analysisId || ack.runId !== header.runId || ack.requestId !== header.requestId ||
      ack.grantId !== header.grantId || ack.reservationId !== header.reservationId ||
      ack.chunkSequence !== header.chunkSequence) invalid();
  if (ack.status === "rejected" && ack.causeCode === "capture_budget_exceeded") {
    throw new Error("capture_budget_exceeded");
  }
  if (ack.status !== "accepted" || ack.causeCode !== null) invalid();
}

function validateDependencies(input: PublicAuditCaptureBundleWireV2Dependencies): void {
  if (!input || !isUuid(input.analysisId) || !isUuid(input.runId) || !isUuid(input.requestId) ||
      new Set([input.analysisId, input.runId, input.requestId]).size !== 3 ||
      typeof input.createReservationId !== "function" || typeof input.reserve !== "function" ||
      typeof input.allocate !== "function" || typeof input.send !== "function") invalid();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(input: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(input);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(input, key));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function invalid(): never {
  throw new Error("public_audit_capture_bundle_wire_v2_invalid");
}
