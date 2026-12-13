import { readSync as nodeReadSync, writeSync as nodeWriteSync } from "node:fs";
import {
  createPublicAuditCaptureFrameDecoderV2,
  encodePublicAuditCaptureFrameV2,
  PUBLIC_AUDIT_CAPTURE_FRAME_HEADER_MAX_BYTES_V2,
  type PublicAuditCaptureFrameAttributionV2,
  type PublicAuditCaptureFrameHeaderV2,
  type PublicAuditCaptureFrameIdentityV2,
  type PublicAuditCaptureFrameKindV2,
  type PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";

export type PublicAuditCaptureExecutorSyncWriterKindV2 =
  | "ready" | "consent_prompt" | "consent_image" | "consent_action_result" | "checkpoint_fact" | "checkpoint_complete" | "closed" | "error";

export type PublicAuditCaptureExecutorSyncStdioV2 = {
  /** Reads one complete host frame, returning null only for EOF at a frame boundary. */
  readFrame(): PublicAuditCaptureFrameV2 | null;
  /** Writes one executor frame, reserving payload bytes before encoding/copying. */
  writeFrame(
    kind: PublicAuditCaptureExecutorSyncWriterKindV2,
    attribution: PublicAuditCaptureFrameAttributionV2 | null,
    metadata: Record<string, unknown>,
    payload?: Uint8Array,
  ): PublicAuditCaptureFrameV2;
  /** Blocks until the Worker grants this evidence reservation. */
  reserve(
    byteLength: number,
    attribution: PublicAuditCaptureFrameAttributionV2,
    purpose?: "captured_evidence" | "sanitized_bundle" | "retry_copy",
  ): void;
  readonly identity: PublicAuditCaptureFrameIdentityV2 | null;
};

export type PublicAuditCaptureExecutorSyncStdioOptionsV2 = {
  inputFd?: number;
  outputFd?: number;
  readSync?: (fd: number, buffer: Buffer, offset: number, length: number, position: number | null) => number;
  writeSync?: (fd: number, buffer: Buffer, offset: number, length: number) => number;
};

const INBOUND_KINDS = new Set<PublicAuditCaptureFrameKindV2>([
  "start", "capture_checkpoint", "budget_grant", "consent_decision", "close", "abort",
]);
const MAX_RESERVATION_BYTES = 512 * 1024;
const PIPE_IO_WAIT = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
const PIPE_IO_RETRY_DELAY_MS = 2;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

/** Reads/writes one V2 frame at a time using blocking fd I/O; it never consumes `process.stdin`. */
export function createPublicAuditCaptureExecutorSyncStdioV2(
  options: PublicAuditCaptureExecutorSyncStdioOptionsV2 = {},
): PublicAuditCaptureExecutorSyncStdioV2 {
  if (!isRecord(options) || !isNonNegativeSafeInteger(options.inputFd ?? 0) ||
      !isNonNegativeSafeInteger(options.outputFd ?? 1) ||
      (options.readSync !== undefined && typeof options.readSync !== "function") ||
      (options.writeSync !== undefined && typeof options.writeSync !== "function")) fail("capture_protocol_failed");

  const inputFd = options.inputFd ?? 0;
  const outputFd = options.outputFd ?? 1;
  const readSync = options.readSync ?? nodeReadSync;
  const writeSync = options.writeSync ?? nodeWriteSync;
  let activeIdentity: PublicAuditCaptureFrameIdentityV2 | null = null;
  let incomingSequence = 0;
  let outgoingSequence = 0;
  let pendingReservationSequence: number | null = null;
  let inputEof = false;
  let failed = false;

  const identity = (): PublicAuditCaptureFrameIdentityV2 | null => activeIdentity;

  const readFrame = (): PublicAuditCaptureFrameV2 | null => {
    if (failed) fail("capture_protocol_failed");
    if (inputEof) return null;
    const prefix = readExact(4, true);
    if (prefix === null) {
      inputEof = true;
      return null;
    }
    let headerBytes: Buffer | null = null;
    try {
      const headerLength = prefix.readUInt32BE(0);
      if (headerLength < 1 || headerLength > PUBLIC_AUDIT_CAPTURE_FRAME_HEADER_MAX_BYTES_V2) {
        fail("capture_protocol_failed");
      }
      headerBytes = readExact(headerLength, false);
      if (!headerBytes) fail("capture_protocol_failed");
      let acceptedHeader: PublicAuditCaptureFrameHeaderV2 | null = null;
      const decoder = createPublicAuditCaptureFrameDecoderV2({
        authorize(header, encodedHeaderBytes) {
          if (encodedHeaderBytes !== headerLength || header.payloadBytes !== 0 || !INBOUND_KINDS.has(header.kind) ||
              header.sequence !== incomingSequence + 1 || !isExpectedIdentity(header.identity, activeIdentity) ||
              (activeIdentity !== null && header.kind === "start") ||
              (header.kind === "budget_grant" && pendingReservationSequence === null) ||
              (pendingReservationSequence !== null && header.kind !== "budget_grant" && header.kind !== "abort") ||
              (!activeIdentity && (header.kind !== "start" || header.sequence !== 1 || header.attribution !== null ||
                header.metadata.branch !== "reject")) ||
              (header.attribution !== null && header.attribution.branch !== "reject")) {
            return false;
          }
          acceptedHeader = header;
          return true;
        },
      });
      const prefixRead = decoder.push(prefix);
      if (prefixRead.frame || prefixRead.remainder.byteLength !== 0 || prefixRead.consumedBytes !== prefix.byteLength) {
        fail("capture_protocol_failed");
      }
      const headerRead = decoder.push(headerBytes);
      if (!headerRead.frame || headerRead.remainder.byteLength !== 0 ||
          headerRead.consumedBytes !== headerBytes.byteLength || !acceptedHeader ||
          headerRead.frame.payloadBytes !== 0) {
        fail("capture_protocol_failed");
      }
      const frame = headerRead.frame;
      if (activeIdentity === null) activeIdentity = freezeIdentity(frame.identity);
      incomingSequence = frame.sequence;
      return frame;
    } catch (error) {
      failed = true;
      throw safeError(error, "capture_protocol_failed");
    } finally {
      prefix.fill(0);
      headerBytes?.fill(0);
    }
  };

  const writeFrame = (
    kind: PublicAuditCaptureExecutorSyncWriterKindV2,
    attribution: PublicAuditCaptureFrameAttributionV2 | null,
    metadata: Record<string, unknown>,
    payload: Uint8Array = Buffer.alloc(0),
  ): PublicAuditCaptureFrameV2 => {
    if (failed || activeIdentity === null || !isExecutorWriterKind(kind) || !(payload instanceof Uint8Array)) {
      fail("capture_protocol_failed");
    }
    if (payload.byteLength > 0) {
      if (!attribution) fail("capture_protocol_failed");
      reserve(payload.byteLength, attribution);
    }
    return emit(kind, attribution, metadata, payload);
  };

  const reserve = (
    byteLength: number,
    attribution: PublicAuditCaptureFrameAttributionV2,
    purpose: "captured_evidence" | "sanitized_bundle" | "retry_copy" = "captured_evidence",
  ): void => {
    if (failed || activeIdentity === null || !isSafePositiveInteger(byteLength) || byteLength > MAX_RESERVATION_BYTES ||
        !isRejectAttribution(attribution) || !isPurpose(purpose) || pendingReservationSequence !== null) {
      fail("capture_protocol_failed");
    }
    const request = emit("budget_reserve", attribution, { byteLength, purpose }, Buffer.alloc(0));
    pendingReservationSequence = request.sequence;
    let response: PublicAuditCaptureFrameV2 | null;
    try { response = readFrame(); }
    catch (error) {
      pendingReservationSequence = null;
      failed = true;
      throw safeError(error, "capture_protocol_failed");
    }
    pendingReservationSequence = null;
    if (!response) fail("capture_protocol_failed");
    if (response.kind === "abort") {
      const causeCode = response.metadata.causeCode;
      failed = true;
      fail(abortFailure(causeCode));
    }
    if (response.kind !== "budget_grant" || !sameAttribution(response.attribution, attribution) ||
        response.metadata.requestSequence !== request.sequence) {
      failed = true;
      fail("capture_protocol_failed");
    }
    if (response.metadata.decision !== "granted") {
      failed = true;
      fail("capture_budget_exceeded");
    }
  };

  const emit = (
    kind: PublicAuditCaptureFrameKindV2,
    attribution: PublicAuditCaptureFrameAttributionV2 | null,
    metadata: Record<string, unknown>,
    payload: Uint8Array,
  ): PublicAuditCaptureFrameV2 => {
    if (failed || activeIdentity === null || outgoingSequence >= Number.MAX_SAFE_INTEGER) {
      fail("capture_protocol_failed");
    }
    const frame: PublicAuditCaptureFrameV2 = {
      protocolVersion: 2,
      kind,
      sequence: outgoingSequence + 1,
      payloadBytes: payload.byteLength,
      identity: activeIdentity,
      attribution,
      metadata,
      payload,
    };
    let encoded: Buffer;
    try { encoded = encodePublicAuditCaptureFrameV2(frame); }
    catch { failed = true; fail("capture_protocol_failed"); }
    try {
      writeAll(encoded!);
      outgoingSequence = frame.sequence;
      return frame;
    } catch (error) {
      failed = true;
      throw safeError(error, "capture_protocol_failed");
    } finally {
      encoded!.fill(0);
    }
  };

  return {
    readFrame,
    writeFrame,
    reserve,
    get identity() { return identity(); },
  };

  function readExact(byteLength: number, eofAtStartAllowed: boolean): Buffer | null {
    let buffer: Buffer;
    try { buffer = Buffer.alloc(byteLength); }
    catch { fail("capture_protocol_failed"); }
    let offset = 0;
    while (offset < byteLength) {
      let count: number;
      try { count = readSync(inputFd, buffer!, offset, byteLength - offset, null); }
      catch (error) {
        if (isRetryablePipeError(error)) {
          Atomics.wait(PIPE_IO_WAIT, 0, 0, PIPE_IO_RETRY_DELAY_MS);
          continue;
        }
        buffer!.fill(0);
        fail("capture_protocol_failed");
      }
      if (!Number.isSafeInteger(count) || count < 0 || count > byteLength - offset) {
        buffer!.fill(0);
        fail("capture_protocol_failed");
      }
      if (count === 0) {
        buffer!.fill(0);
        if (offset === 0 && eofAtStartAllowed) return null;
        fail("capture_protocol_failed");
      }
      offset += count;
    }
    return buffer!;
  }

  function writeAll(buffer: Buffer): void {
    let offset = 0;
    while (offset < buffer.byteLength) {
      let count: number;
      try { count = writeSync(outputFd, buffer, offset, buffer.byteLength - offset); }
      catch (error) {
        if (isRetryablePipeError(error)) {
          Atomics.wait(PIPE_IO_WAIT, 0, 0, PIPE_IO_RETRY_DELAY_MS);
          continue;
        }
        fail("capture_protocol_failed");
      }
      if (!Number.isSafeInteger(count) || count < 1 || count > buffer.byteLength - offset) {
        fail("capture_protocol_failed");
      }
      offset += count;
    }
  }
}

function safeError(error: unknown, fallback: string): Error {
  return error instanceof Error && isStableFailure(error.message) ? error : new Error(fallback);
}

function isRetryablePipeError(error: unknown): boolean {
  return isRecord(error) && (error.code === "EAGAIN" || error.code === "EWOULDBLOCK");
}

function isStableFailure(value: string): boolean {
  return ["capture_protocol_failed", "capture_budget_exceeded", "capture_timeout", "capture_cancelled",
    "capture_cleanup_failed", "capture_observation_incomplete"].includes(value);
}

function abortFailure(causeCode: unknown): string {
  if (causeCode === "capture_timeout" || causeCode === "capture_budget_exceeded" ||
      causeCode === "capture_protocol_failed" || causeCode === "capture_cleanup_failed" ||
      causeCode === "capture_observation_incomplete") return causeCode;
  return "capture_cancelled";
}

function isExecutorWriterKind(kind: PublicAuditCaptureFrameKindV2): kind is PublicAuditCaptureExecutorSyncWriterKindV2 {
  return ["ready", "consent_prompt", "consent_image", "consent_action_result", "checkpoint_fact", "checkpoint_complete", "closed", "error"].includes(kind);
}

function isExpectedIdentity(
  candidate: PublicAuditCaptureFrameIdentityV2,
  expected: PublicAuditCaptureFrameIdentityV2 | null,
): boolean {
  return expected === null || candidate.analysisId === expected.analysisId &&
    candidate.runId === expected.runId && candidate.requestId === expected.requestId;
}

function freezeIdentity(value: PublicAuditCaptureFrameIdentityV2): PublicAuditCaptureFrameIdentityV2 {
  if (![value.analysisId, value.runId, value.requestId].every((id) => UUID.test(id)) ||
      new Set([value.analysisId, value.runId, value.requestId]).size !== 3) fail("capture_protocol_failed");
  return Object.freeze({ analysisId: value.analysisId, runId: value.runId, requestId: value.requestId });
}

function isAttribution(value: unknown): value is PublicAuditCaptureFrameAttributionV2 {
  return isRecord(value) && ["reject", "accept_withdraw"].includes(String(value.branch)) &&
    ["before_consent", "rejected", "accepted", "after_withdrawal"].includes(String(value.phase)) &&
    ["initial", "after_action", "after_reload"].includes(String(value.checkpoint));
}

function isRejectAttribution(value: unknown): value is PublicAuditCaptureFrameAttributionV2 {
  return isAttribution(value) && value.branch === "reject" &&
    (value.phase === "before_consent" && value.checkpoint === "initial" ||
      value.phase === "rejected" && value.checkpoint === "after_action");
}

function sameAttribution(
  actual: PublicAuditCaptureFrameAttributionV2 | null,
  expected: PublicAuditCaptureFrameAttributionV2,
): boolean {
  return actual !== null && actual.branch === expected.branch && actual.phase === expected.phase &&
    actual.checkpoint === expected.checkpoint;
}

function isPurpose(value: unknown): value is "captured_evidence" | "sanitized_bundle" | "retry_copy" {
  return value === "captured_evidence" || value === "sanitized_bundle" || value === "retry_copy";
}

function isSafePositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail(code: string): never { throw new Error(code); }
