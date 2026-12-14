import { describe, expect, it } from "vitest";
import {
  createPublicAuditCaptureBridgeByteBudgetV1,
  createPublicAuditCaptureBridgeFrameDecoderV1,
  encodePublicAuditCaptureBridgeFrameV1,
  PUBLIC_AUDIT_CAPTURE_BRIDGE_CONTROL_FRAME_MAX_BYTES_V1,
  PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1,
  type PublicAuditCaptureBridgeFrameTypeV1,
} from "./public-audit-capture-bridge-frame-v1.js";

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

describe("public audit capture bridge frame v1", () => {
  it("encodes a type byte after the unsigned big-endian payload length", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const encoded = encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from("{}"), budget);

    expect(encoded.subarray(0, 4).readUInt32BE(0)).toBe(3);
    expect(encoded[4]).toBe(0x01);
    expect(encoded.subarray(5).toString("utf8")).toBe("{}");
    expect(budget.bytesUsed).toBe(7);
  });

  it("decodes fragmented input and multiple frames from one read", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(budget);
    const control = encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from("{\"a\":1}"),
      createPublicAuditCaptureBridgeByteBudgetV1());
    const png = encodePublicAuditCaptureBridgeFrameV1("png", pngSignature,
      createPublicAuditCaptureBridgeByteBudgetV1());
    const combined = Buffer.concat([control, png]);

    expect(decoder.feed(combined.subarray(0, 2))).toEqual([]);
    const frames = decoder.feed(combined.subarray(2));
    decoder.finish();

    expect(frames).toEqual([
      { type: "control", payload: Buffer.from('{"a":1}') },
      { type: "png", payload: pngSignature },
    ]);
    expect(budget.bytesUsed).toBe(combined.byteLength);
  });

  it("accounts for both directions through one per-session budget", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const coordinatorToWorker = encodePublicAuditCaptureBridgeFrameV1("png", pngSignature, budget);
    const workerToCoordinator = encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from("{}"), budget);

    expect(budget.bytesUsed).toBe(coordinatorToWorker.byteLength + workerToCoordinator.byteLength);
  });

  it.each([
    ["empty declared frame", Buffer.from([0, 0, 0, 0])],
    ["empty payload", Buffer.from([0, 0, 0, 1, 0x01])],
    ["unknown type", Buffer.from([0, 0, 0, 2, 0x7f, 0x00])],
  ])("rejects %s", (_label, bytes) => {
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(createPublicAuditCaptureBridgeByteBudgetV1());
    expect(() => decoder.feed(bytes)).toThrow("public_audit_capture_bridge_frame_invalid");
  });

  it.each([
    ["control", "control", PUBLIC_AUDIT_CAPTURE_BRIDGE_CONTROL_FRAME_MAX_BYTES_V1 + 1],
    ["PNG", "png", PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1 + 1],
  ] as const)("rejects an oversized %s frame before encoding", (_label, type, size) => {
    expect(() => encodePublicAuditCaptureBridgeFrameV1(
      type as PublicAuditCaptureBridgeFrameTypeV1,
      new Uint8Array(size),
      createPublicAuditCaptureBridgeByteBudgetV1(),
    )).toThrow("public_audit_capture_bridge_frame_invalid");
  });

  it("rejects oversized advertised lengths before buffering a payload", () => {
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(createPublicAuditCaptureBridgeByteBudgetV1());
    const header = Buffer.alloc(4);
    header.writeUInt32BE(PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1 + 2);

    expect(() => decoder.feed(header)).toThrow("public_audit_capture_bridge_frame_invalid");
  });

  it("rejects a control payload over its limit after reading the type byte", () => {
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(createPublicAuditCaptureBridgeByteBudgetV1());
    const advertised = Buffer.alloc(5);
    advertised.writeUInt32BE(PUBLIC_AUDIT_CAPTURE_BRIDGE_CONTROL_FRAME_MAX_BYTES_V1 + 2);
    advertised[4] = 0x01;

    expect(() => decoder.feed(advertised)).toThrow("public_audit_capture_bridge_frame_invalid");
  });

  it("fails closed on truncated frames at end of stream", () => {
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(createPublicAuditCaptureBridgeByteBudgetV1());
    const valid = encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from("{}"),
      createPublicAuditCaptureBridgeByteBudgetV1());
    decoder.feed(valid.subarray(0, valid.byteLength - 1));

    expect(() => decoder.finish()).toThrow("public_audit_capture_bridge_frame_truncated");
  });

  it("enforces the two MiB session budget across encoded and received frames", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const pngFrame = Buffer.alloc(PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1);
    for (let count = 0; count < 3; count += 1) {
      encodePublicAuditCaptureBridgeFrameV1("png", pngFrame, budget);
    }
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(budget);
    const incoming = encodePublicAuditCaptureBridgeFrameV1("png", pngFrame,
      createPublicAuditCaptureBridgeByteBudgetV1());

    expect(() => decoder.feed(incoming)).toThrow("public_audit_capture_bridge_budget_exceeded");
    expect(budget.bytesUsed).toBeLessThanOrEqual(2 * 1024 * 1024);
    expect(budget.bytesUsed + incoming.byteLength).toBeGreaterThan(2 * 1024 * 1024);
  });

  it("does not charge bytes twice when one frame is split across reads", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(budget);
    const encoded = encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from("{}"),
      createPublicAuditCaptureBridgeByteBudgetV1());
    decoder.feed(encoded.subarray(0, 3));
    decoder.feed(encoded.subarray(3));

    expect(budget.bytesUsed).toBe(encoded.byteLength);
  });
});
