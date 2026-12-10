export const PUBLIC_AUDIT_CAPTURE_BRIDGE_FRAME_HEADER_BYTES_V1 = 4;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_CONTROL_FRAME_MAX_BYTES_V1 = 64 * 1024;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1 = 512 * 1024;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 = 16 * 1024 * 1024;

const CONTROL_FRAME_TYPE = 0x01;
const PNG_FRAME_TYPE = 0x02;
const MAX_FRAME_BODY_BYTES = PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1 + 1;

export type PublicAuditCaptureBridgeFrameTypeV1 = "control" | "png";

export type PublicAuditCaptureBridgeFrameV1 = {
  type: PublicAuditCaptureBridgeFrameTypeV1;
  payload: Buffer;
};

export type PublicAuditCaptureBridgeByteReservationV1 = {
  limitBytes: number;
  settle(actualBytes: number): void;
};

/** Tracks charged and reserved bytes across all capture sessions for one analysis. */
export class PublicAuditCaptureBridgeByteBudgetV1 {
  private totalBytes = 0;
  private reservedBytes = 0;

  get bytesUsed(): number {
    return this.totalBytes;
  }

  get remainingBytes(): number {
    return PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - this.totalBytes - this.reservedBytes;
  }

  charge(bytes: number): void {
    if (!Number.isSafeInteger(bytes) || bytes < 0) {
      throw new Error("public_audit_capture_bridge_frame_invalid");
    }
    if (bytes > this.remainingBytes) {
      throw new Error("public_audit_capture_bridge_budget_exceeded");
    }
    this.totalBytes += bytes;
  }

  reserve(bytes: number): PublicAuditCaptureBridgeByteReservationV1 {
    if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > this.remainingBytes) {
      throw new Error("public_audit_capture_bridge_budget_exceeded");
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

/** Incrementally decodes bounded frames; a framing error permanently closes this decoder. */
export function createPublicAuditCaptureBridgeFrameDecoderV1(
  budget: PublicAuditCaptureBridgeByteBudgetV1,
): {
  feed(chunk: Uint8Array): PublicAuditCaptureBridgeFrameV1[];
  finish(): void;
} {
  let pending = Buffer.alloc(0);
  let expectedBodyBytes: number | null = null;
  let frameType: PublicAuditCaptureBridgeFrameTypeV1 | null = null;
  let failed = false;
  let finished = false;

  const fail = (code: "public_audit_capture_bridge_frame_invalid" | "public_audit_capture_bridge_budget_exceeded"): never => {
    failed = true;
    throw new Error(code);
  };

  return {
    feed(chunk) {
      if (failed || finished || !(chunk instanceof Uint8Array)) {
        return fail("public_audit_capture_bridge_frame_invalid");
      }
      try {
        budget.charge(chunk.byteLength);
      } catch (error) {
        return fail(error instanceof Error && error.message === "public_audit_capture_bridge_budget_exceeded"
          ? "public_audit_capture_bridge_budget_exceeded"
          : "public_audit_capture_bridge_frame_invalid");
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
        const payload = Buffer.from(pending.subarray(0, payloadLength));
        frames.push({ type: frameType, payload });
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

function maximumPayloadSize(type: PublicAuditCaptureBridgeFrameTypeV1): number {
  if (type === "control") return PUBLIC_AUDIT_CAPTURE_BRIDGE_CONTROL_FRAME_MAX_BYTES_V1;
  if (type === "png") return PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1;
  throw new Error("public_audit_capture_bridge_frame_invalid");
}
