export const PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1 = 4;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_CONTROL_FRAME_MAX_BYTES_V1 = 64 * 1024;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1 = 512 * 1024;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 = 16 * 1024 * 1024;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_FRAME_WIRE_BYTES_V1 =
  PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1 + 1 + PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_TERMINAL_RESERVE_BYTES_V1 = 1024;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_TERMINAL_FRAME_MAX_BYTES_V1 = 512;
const MAX_BUFFERED_FRAME_STREAM_BYTES_V1 = 2 * PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_FRAME_WIRE_BYTES_V1 +
  PUBLIC_AUDIT_CAPTURE_BRIDGE_TERMINAL_FRAME_MAX_BYTES_V1;

const CONTROL_FRAME_TYPE = 0x01;
const PNG_FRAME_TYPE = 0x02;
const MAX_FRAME_BODY_BYTES = PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1 + 1;

export type PublicAuditCaptureBridgeFrameTypeV1 = "control" | "png";

export type PublicAuditCaptureBridgeFrameV1 = {
  type: PublicAuditCaptureBridgeFrameTypeV1;
  payload: Buffer;
  reserved?: boolean;
};

export type PublicAuditCaptureBridgeTerminalDirectionV1 = "worker" | "coordinator";

export type PublicAuditCaptureBridgeByteReservationV1 = {
  limitBytes: number;
  settle(actualBytes: number): void;
};

export class PublicAuditCaptureBridgeBudgetExceededErrorV1 extends Error {
  constructor(readonly blockedFrameBytes: number) {
    super("public_audit_capture_bridge_budget_exceeded");
  }
}

/** Tracks charged and reserved bytes across all capture sessions for one analysis. */
export class PublicAuditCaptureBridgeByteBudgetV1 {
  private totalBytes = 0;
  private reservedBytes = 0;
  private terminalReserveEnabled = false;
  private readonly terminalBytes = { worker: 0, coordinator: 0 };
  private readonly terminalUsed = { worker: false, coordinator: false };
  private rejectedChargeBytes: number | null = null;

  get bytesUsed(): number {
    return this.totalBytes;
  }

  get remainingBytes(): number {
    return PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - this.totalBytes - this.reservedBytes;
  }

  get hasRejectedCharge(): boolean {
    return this.rejectedChargeBytes !== null;
  }

  get lastRejectedChargeBytes(): number | null {
    return this.rejectedChargeBytes;
  }

  charge(bytes: number): void {
    if (!Number.isSafeInteger(bytes) || bytes < 0) {
      throw new Error("public_audit_capture_bridge_frame_invalid");
    }
    if (bytes > this.remainingBytes) {
      this.rejectedChargeBytes = bytes;
      throw new PublicAuditCaptureBridgeBudgetExceededErrorV1(bytes);
    }
    this.totalBytes += bytes;
  }

  reserve(bytes: number): PublicAuditCaptureBridgeByteReservationV1 {
    if (!Number.isSafeInteger(bytes) || bytes < 1) {
      throw new Error("public_audit_capture_bridge_reservation_invalid");
    }
    if (bytes > this.remainingBytes) {
      this.rejectedChargeBytes = bytes;
      throw new PublicAuditCaptureBridgeBudgetExceededErrorV1(bytes);
    }
    this.reservedBytes += bytes;
    let settled = false;
    return {
      limitBytes: bytes,
      settle: (actualBytes) => {
        if (settled || !Number.isSafeInteger(actualBytes) || actualBytes < 0 || actualBytes > bytes) {
          throw new Error("public_audit_capture_bridge_reservation_invalid");
        }
        settled = true;
        this.reservedBytes -= bytes;
        this.totalBytes += actualBytes;
      },
    };
  }

  enableTerminalReserve(): void {
    if (this.terminalReserveEnabled) return;
    if (this.totalBytes !== 0 || this.reservedBytes !== 0) {
      throw new Error("public_audit_capture_bridge_reservation_invalid");
    }
    this.terminalReserveEnabled = true;
    this.reservedBytes = PUBLIC_AUDIT_CAPTURE_BRIDGE_TERMINAL_RESERVE_BYTES_V1;
  }

  chargeTerminal(direction: PublicAuditCaptureBridgeTerminalDirectionV1, bytes: number): void {
    if (direction !== "worker" && direction !== "coordinator" || !this.terminalReserveEnabled ||
        this.terminalUsed[direction] || !Number.isSafeInteger(bytes) || bytes < 1 ||
        bytes > PUBLIC_AUDIT_CAPTURE_BRIDGE_TERMINAL_FRAME_MAX_BYTES_V1 ||
        this.terminalBytes[direction] + bytes > PUBLIC_AUDIT_CAPTURE_BRIDGE_TERMINAL_FRAME_MAX_BYTES_V1 ||
        bytes > this.reservedBytes) throw new Error("public_audit_capture_bridge_budget_exceeded");
    this.terminalBytes[direction] += bytes;
    this.terminalUsed[direction] = true;
    this.reservedBytes -= bytes;
    this.totalBytes += bytes;
  }
}

export function createPublicAuditCaptureBridgeByteBudgetV1(): PublicAuditCaptureBridgeByteBudgetV1 {
  return new PublicAuditCaptureBridgeByteBudgetV1();
}

/** Encodes one bounded control or PNG frame and charges its full wire size. */
export function encodePublicAuditCaptureBridgeFrameV1(
  type: PublicAuditCaptureBridgeFrameTypeV1,
  payload: Uint8Array,
  budget: PublicAuditCaptureBridgeByteBudgetV1,
): Buffer {
  const maximumPayloadBytes = maximumPayloadSize(type);
  if (!(payload instanceof Uint8Array) || payload.byteLength < 1 || payload.byteLength > maximumPayloadBytes) {
    throw new Error("public_audit_capture_bridge_frame_invalid");
  }

  const bodyLength = payload.byteLength + 1;
  const frameLength = PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1 + bodyLength;
  budget.charge(frameLength);

  const frame = Buffer.allocUnsafe(frameLength);
  frame.writeUInt32BE(bodyLength, 0);
  frame[PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1] = type === "control" ? CONTROL_FRAME_TYPE : PNG_FRAME_TYPE;
  Buffer.from(payload).copy(frame, PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1 + 1);
  return frame;
}

export function encodePublicAuditCaptureBridgeTerminalFrameV1(
  payload: Uint8Array,
  direction: PublicAuditCaptureBridgeTerminalDirectionV1,
  budget: PublicAuditCaptureBridgeByteBudgetV1,
): Buffer {
  if (!(payload instanceof Uint8Array)) {
    throw new Error("public_audit_capture_bridge_frame_invalid");
  }
  const terminal = parseCaptureIncompleteTerminalPayload(payload);
  if (!terminal || direction === "worker" &&
      (terminal.blockedFrameBytes === undefined || terminal.blockedFrameBytes <= budget.remainingBytes)) {
    throw new Error("public_audit_capture_bridge_frame_invalid");
  }
  const frameLength = PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1 + 1 + payload.byteLength;
  if (frameLength > PUBLIC_AUDIT_CAPTURE_BRIDGE_TERMINAL_FRAME_MAX_BYTES_V1) {
    throw new Error("public_audit_capture_bridge_frame_invalid");
  }
  budget.chargeTerminal(direction, frameLength);
  const frame = Buffer.allocUnsafe(frameLength);
  frame.writeUInt32BE(payload.byteLength + 1, 0);
  frame[PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1] = CONTROL_FRAME_TYPE;
  Buffer.from(payload).copy(frame, PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1 + 1);
  return frame;
}

/** Incrementally decodes bounded frames; a framing error permanently closes this decoder. */
export function createPublicAuditCaptureBridgeFrameDecoderV1(
  budget: PublicAuditCaptureBridgeByteBudgetV1,
  terminalDirection: PublicAuditCaptureBridgeTerminalDirectionV1 = "coordinator",
): {
  feed(chunk: Uint8Array): PublicAuditCaptureBridgeFrameV1[];
  finish(): void;
} {
  let pending = Buffer.alloc(0);
  let expectedBodyBytes: number | null = null;
  let frameType: PublicAuditCaptureBridgeFrameTypeV1 | null = null;
  let failed = false;
  let finished = false;

  const fail = (
    code: "public_audit_capture_bridge_frame_invalid" | "public_audit_capture_bridge_budget_exceeded",
    blockedFrameBytes?: number,
  ): never => {
    failed = true;
    if (code === "public_audit_capture_bridge_budget_exceeded" && blockedFrameBytes !== undefined) {
      throw new PublicAuditCaptureBridgeBudgetExceededErrorV1(blockedFrameBytes);
    }
    throw new Error(code);
  };

  return {
    feed(chunk) {
      if (failed || finished || !(chunk instanceof Uint8Array)) {
        return fail("public_audit_capture_bridge_frame_invalid");
      }
      if (chunk.byteLength > MAX_BUFFERED_FRAME_STREAM_BYTES_V1 ||
          pending.byteLength > MAX_BUFFERED_FRAME_STREAM_BYTES_V1 - chunk.byteLength) {
        return fail("public_audit_capture_bridge_frame_invalid");
      }
      if (chunk.byteLength > 0) pending = Buffer.concat([pending, Buffer.from(chunk)]);
      const frames: PublicAuditCaptureBridgeFrameV1[] = [];

      while (true) {
        if (expectedBodyBytes === null) {
          if (pending.byteLength < PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1) break;
          const bodyLength = pending.readUInt32BE(0);
          if (bodyLength < 2 || bodyLength > MAX_FRAME_BODY_BYTES) {
            return fail("public_audit_capture_bridge_frame_invalid");
          }
          expectedBodyBytes = bodyLength;
          pending = pending.subarray(PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1);
        }

        if (frameType === null) {
          if (pending.byteLength < 1) break;
          const encodedType = pending[0];
          frameType = encodedType === CONTROL_FRAME_TYPE ? "control"
            : encodedType === PNG_FRAME_TYPE ? "png" : null;
          if (frameType === null || expectedBodyBytes === null ||
              expectedBodyBytes - 1 > maximumPayloadSize(frameType)) {
            return fail("public_audit_capture_bridge_frame_invalid");
          }
          pending = pending.subarray(1);
        }

        const payloadLength = expectedBodyBytes - 1;
        if (pending.byteLength < payloadLength) break;
        const frameBytes = PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1 + expectedBodyBytes;
        const terminalPayload = pending.subarray(0, payloadLength);
        const terminal = frameType === "control" ? parseCaptureIncompleteTerminalPayload(terminalPayload) : undefined;
        if (terminal && frameBytes > PUBLIC_AUDIT_CAPTURE_BRIDGE_TERMINAL_FRAME_MAX_BYTES_V1) {
          return fail("public_audit_capture_bridge_frame_invalid");
        }
        let reserved = false;
        if (terminal) {
          if (terminalDirection === "worker" &&
              (terminal.blockedFrameBytes === undefined || terminal.blockedFrameBytes <= budget.remainingBytes)) {
            return fail("public_audit_capture_bridge_frame_invalid");
          }
          try {
            budget.chargeTerminal(terminalDirection, frameBytes);
            reserved = true;
          } catch {
            return fail("public_audit_capture_bridge_budget_exceeded");
          }
        } else {
          try {
            budget.charge(frameBytes);
          } catch (error) {
            return fail(error instanceof Error && error.message === "public_audit_capture_bridge_budget_exceeded"
              ? "public_audit_capture_bridge_budget_exceeded" : "public_audit_capture_bridge_frame_invalid",
            error instanceof PublicAuditCaptureBridgeBudgetExceededErrorV1 ? error.blockedFrameBytes : frameBytes);
          }
        }
        const payload = Buffer.from(pending.subarray(0, payloadLength));
        frames.push({ type: frameType, payload, ...(reserved ? { reserved: true } : {}) });
        pending = pending.subarray(payloadLength);
        expectedBodyBytes = null;
        frameType = null;
      }

      return frames;
    },
    finish() {
      if (failed || finished) throw new Error("public_audit_capture_bridge_frame_invalid");
      finished = true;
      if (expectedBodyBytes !== null || frameType !== null || pending.byteLength > 0) {
        failed = true;
        throw new Error("public_audit_capture_bridge_frame_truncated");
      }
    },
  };
}

function parseCaptureIncompleteTerminalPayload(payload: Uint8Array): { blockedFrameBytes?: number } | undefined {
  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(payload);
    const value: unknown = JSON.parse(decoded);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    const terminal = value as Record<string, unknown>;
    const baseKeys = ["analysisId", "causeCode", "kind", "protocolVersion", "requestId", "runId", "scenario"];
    const hasBlockedFrameBytes = Object.hasOwn(terminal, "blockedFrameBytes");
    const expectedKeys = hasBlockedFrameBytes ? [...baseKeys, "blockedFrameBytes"] : baseKeys;
    expectedKeys.sort(compareCodePoints);
    if (Object.keys(terminal).sort(compareCodePoints).join("\u0000") !== expectedKeys.join("\u0000") ||
        terminal.protocolVersion !== 1 || terminal.kind !== "capture_incomplete" ||
        typeof terminal.analysisId !== "string" || typeof terminal.runId !== "string" ||
        typeof terminal.requestId !== "string" ||
        (terminal.scenario !== "reject" && terminal.scenario !== "accept_withdraw") ||
        terminal.causeCode !== "capture_budget_exceeded") return undefined;
    if (!hasBlockedFrameBytes) return {};
    const blockedFrameBytes = terminal.blockedFrameBytes;
    if (typeof blockedFrameBytes !== "number" || !Number.isSafeInteger(blockedFrameBytes) || blockedFrameBytes < 1 ||
        blockedFrameBytes > PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_FRAME_WIRE_BYTES_V1) return undefined;
    return { blockedFrameBytes };
  } catch {
    return undefined;
  }
}

function compareCodePoints(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function maximumPayloadSize(type: PublicAuditCaptureBridgeFrameTypeV1): number {
  if (type === "control") return PUBLIC_AUDIT_CAPTURE_BRIDGE_CONTROL_FRAME_MAX_BYTES_V1;
  if (type === "png") return PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1;
  throw new Error("public_audit_capture_bridge_frame_invalid");
}
