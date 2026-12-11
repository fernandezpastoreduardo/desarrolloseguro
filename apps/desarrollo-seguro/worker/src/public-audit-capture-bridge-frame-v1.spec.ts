import { describe, expect, it } from "vitest";
import {
  createPublicAuditCaptureBridgeByteBudgetV1,
  createPublicAuditCaptureBridgeFrameDecoderV1,
  encodePublicAuditCaptureBridgeFrameV1,
  encodePublicAuditCaptureBridgeTerminalFrameV1,
  PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1,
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

  it("accounts for both directions through one per-analysis budget", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const coordinatorToWorker = encodePublicAuditCaptureBridgeFrameV1("png", pngSignature, budget);
    const workerToCoordinator = encodePublicAuditCaptureBridgeFrameV1("control", Buffer.from("{}"), budget);

    expect(budget.bytesUsed).toBe(coordinatorToWorker.byteLength + workerToCoordinator.byteLength);
  });

  it("keeps bounded terminal frames inside the existing analysis limit", () => {
    const sender = createPublicAuditCaptureBridgeByteBudgetV1();
    sender.enableTerminalReserve();
    sender.charge(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_024);
    const payload = Buffer.from(JSON.stringify({
      protocolVersion: 1,
      kind: "capture_incomplete",
      analysisId: "123e4567-e89b-42d3-a456-426614174000",
      runId: "123e4567-e89b-42d3-a456-426614174010",
      requestId: "123e4567-e89b-42d3-a456-426614174011",
      scenario: "reject",
      causeCode: "capture_budget_exceeded",
      blockedFrameBytes: 1,
    }));
    const terminal = encodePublicAuditCaptureBridgeTerminalFrameV1(payload, "worker", sender);
    expect(terminal.byteLength).toBeLessThanOrEqual(512);
    expect(sender.bytesUsed).toBeLessThanOrEqual(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1);
    expect(() => encodePublicAuditCaptureBridgeTerminalFrameV1(payload, "worker", sender))
      .toThrow("public_audit_capture_bridge_budget_exceeded");

    const receiver = createPublicAuditCaptureBridgeByteBudgetV1();
    receiver.enableTerminalReserve();
    receiver.charge(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_024);
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(receiver, "worker");
    expect(decoder.feed(terminal)).toEqual([{ type: "control", payload, reserved: true }]);
    decoder.finish();
    expect(receiver.bytesUsed).toBeLessThanOrEqual(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1);
    const duplicateDecoder = createPublicAuditCaptureBridgeFrameDecoderV1(receiver, "worker");
    expect(() => duplicateDecoder.feed(terminal)).toThrow("public_audit_capture_bridge_budget_exceeded");
  });

  it("rejects a premature terminal before charging or using its reserve", () => {
    const payload = Buffer.from(JSON.stringify({
      protocolVersion: 1,
      kind: "capture_incomplete",
      analysisId: "123e4567-e89b-42d3-a456-426614174000",
      runId: "123e4567-e89b-42d3-a456-426614174010",
      requestId: "123e4567-e89b-42d3-a456-426614174011",
      scenario: "reject",
      causeCode: "capture_budget_exceeded",
      blockedFrameBytes: 1,
    }));
    const terminal = encodePublicAuditCaptureBridgeFrameV1("control", payload,
      createPublicAuditCaptureBridgeByteBudgetV1());
    const receiver = createPublicAuditCaptureBridgeByteBudgetV1();
    receiver.enableTerminalReserve();
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(receiver, "worker");

    expect(() => decoder.feed(terminal)).toThrow("public_audit_capture_bridge_frame_invalid");
    expect(receiver.bytesUsed).toBe(0);
    expect(() => encodePublicAuditCaptureBridgeTerminalFrameV1(payload, "worker", receiver))
      .toThrow("public_audit_capture_bridge_frame_invalid");
  });

  it("accepts a worker terminal when its blocked frame exceeds positive remaining capacity", () => {
    const receiver = createPublicAuditCaptureBridgeByteBudgetV1();
    receiver.enableTerminalReserve();
    receiver.charge(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_024 - 20);
    const blockedFrameBytes = receiver.remainingBytes + 1;
    const payload = createTerminalPayload(blockedFrameBytes);
    const terminal = encodePublicAuditCaptureBridgeTerminalFrameV1(
      payload,
      "worker",
      createExhaustedTerminalBudget(),
    );
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(receiver, "worker");

    expect(decoder.feed(terminal)).toEqual([{ type: "control", payload, reserved: true }]);
    expect(receiver.remainingBytes).toBe(20);
  });

  it("accepts a coordinator-authoritative terminal with remaining worker bridge capacity", () => {
    const receiver = createPublicAuditCaptureBridgeByteBudgetV1();
    receiver.enableTerminalReserve();
    const payload = createCoordinatorTerminalPayload();
    const coordinatorBudget = createPublicAuditCaptureBridgeByteBudgetV1();
    coordinatorBudget.enableTerminalReserve();
    const terminal = encodePublicAuditCaptureBridgeTerminalFrameV1(payload, "coordinator", coordinatorBudget);
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(receiver, "coordinator");

    expect(decoder.feed(terminal)).toEqual([{ type: "control", payload, reserved: true }]);
    expect(receiver.remainingBytes).toBe(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_024);
  });

  it("does not spend terminal reserve on a non-terminal control frame", () => {
    const receiver = createPublicAuditCaptureBridgeByteBudgetV1();
    receiver.enableTerminalReserve();
    receiver.charge(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_024);
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(receiver, "coordinator");
    const snapshot = encodePublicAuditCaptureBridgeFrameV1(
      "control",
      Buffer.from('{"kind":"snapshot"}'),
      createPublicAuditCaptureBridgeByteBudgetV1(),
    );

    expect(() => decoder.feed(snapshot)).toThrow("public_audit_capture_bridge_budget_exceeded");
    expect(receiver.bytesUsed).toBe(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_024);
  });

  it("reports remaining bytes and permits an exact charge up to the analysis limit", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    expect(budget.remainingBytes).toBe(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1);

    budget.charge(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1);
    expect(budget.remainingBytes).toBe(1);
    budget.charge(1);

    expect(budget.bytesUsed).toBe(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1);
    expect(budget.remainingBytes).toBe(0);
    expect(() => budget.charge(1)).toThrow("public_audit_capture_bridge_budget_exceeded");
    expect(budget.bytesUsed).toBe(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1);
    expect(budget.remainingBytes).toBe(0);
  });

  it("reserves an exclusive allowance and releases only its unused remainder", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const reservation = budget.reserve(1_000);

    expect(reservation.limitBytes).toBe(1_000);
    expect(budget.remainingBytes).toBe(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_000);
    budget.charge(500);
    expect(() => budget.charge(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_000)).toThrow(
      "public_audit_capture_bridge_budget_exceeded",
    );

    reservation.settle(700);

    expect(budget.bytesUsed).toBe(1_200);
    expect(budget.remainingBytes).toBe(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_200);
  });

  it("rejects invalid, oversized, and repeated reservation settlement", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const reservation = budget.reserve(10);

    expect(() => reservation.settle(-1)).toThrow("public_audit_capture_bridge_reservation_invalid");
    expect(() => reservation.settle(11)).toThrow("public_audit_capture_bridge_reservation_invalid");
    expect(() => budget.reserve(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1)).toThrow(
      "public_audit_capture_bridge_budget_exceeded",
    );
    reservation.settle(10);
    expect(() => reservation.settle(0)).toThrow("public_audit_capture_bridge_reservation_invalid");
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

  it("enforces the 16 MiB analysis budget across encoded and received frames", () => {
    const budget = createPublicAuditCaptureBridgeByteBudgetV1();
    const pngFrame = Buffer.alloc(PUBLIC_AUDIT_CAPTURE_BRIDGE_PNG_FRAME_MAX_BYTES_V1);
    for (let count = 0; count < 31; count += 1) {
      encodePublicAuditCaptureBridgeFrameV1("png", pngFrame, budget);
    }
    const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(budget);
    const incoming = encodePublicAuditCaptureBridgeFrameV1("png", pngFrame,
      createPublicAuditCaptureBridgeByteBudgetV1());

    let quotaFailure: unknown;
    try { decoder.feed(incoming); } catch (error) { quotaFailure = error; }
    expect(quotaFailure).toMatchObject({
      message: "public_audit_capture_bridge_budget_exceeded",
      blockedFrameBytes: incoming.byteLength,
    });
    expect(budget.bytesUsed).toBeLessThanOrEqual(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1);
    expect(budget.bytesUsed + incoming.byteLength).toBeGreaterThan(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1);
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

function createTerminalPayload(blockedFrameBytes: number): Buffer {
  return Buffer.from(JSON.stringify({
    protocolVersion: 1,
    kind: "capture_incomplete",
    analysisId: "123e4567-e89b-42d3-a456-426614174000",
    runId: "123e4567-e89b-42d3-a456-426614174010",
    requestId: "123e4567-e89b-42d3-a456-426614174011",
    scenario: "reject",
    causeCode: "capture_budget_exceeded",
    blockedFrameBytes,
  }));
}

function createCoordinatorTerminalPayload(): Buffer {
  return Buffer.from(JSON.stringify({
    protocolVersion: 1,
    kind: "capture_incomplete",
    analysisId: "123e4567-e89b-42d3-a456-426614174000",
    runId: "123e4567-e89b-42d3-a456-426614174010",
    requestId: "123e4567-e89b-42d3-a456-426614174011",
    scenario: "reject",
    causeCode: "capture_budget_exceeded",
  }));
}

function createExhaustedTerminalBudget() {
  const budget = createPublicAuditCaptureBridgeByteBudgetV1();
  budget.enableTerminalReserve();
  budget.charge(PUBLIC_AUDIT_CAPTURE_BRIDGE_ANALYSIS_BYTE_LIMIT_V1 - 1_024);
  return budget;
}
