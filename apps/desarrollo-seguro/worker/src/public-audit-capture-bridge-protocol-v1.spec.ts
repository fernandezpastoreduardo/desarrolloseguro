import { describe, expect, it } from "vitest";
import {
  parsePublicAuditCaptureBridgeCloseV1,
  parsePublicAuditCaptureBridgeDecisionV1,
  parsePublicAuditCaptureBridgeSnapshotV1,
} from "./public-audit-capture-bridge-protocol-v1.js";

const analysisId = "123e4567-e89b-42d3-a456-426614174000";
const runId = "123e4567-e89b-42d3-a456-426614174001";
const requestId = "123e4567-e89b-42d3-a456-426614174002";
const snapshotId = "123e4567-e89b-42d3-a456-426614174003";
const selection = { intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 0 };

function rawSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    protocolVersion: 1,
    kind: "snapshot",
    analysisId,
    runId,
    requestId,
    turnId: 1,
    snapshotId,
    phase: "before_consent",
    viewport: { width: 1280, height: 800 },
    nodes: [{ role: "button", text: "Reject optional cookies", states: { disabled: false } }],
    screenshotBytes: 16,
    screenshotSha256: "a".repeat(64),
    ...overrides,
  };
}

const expected = { analysisId, runId, requestId };

describe("public audit capture bridge control protocol v1", () => {
  it("parses a bounded screenshot-free snapshot envelope", () => {
    expect(parsePublicAuditCaptureBridgeSnapshotV1(rawSnapshot(), expected)).toEqual(rawSnapshot());
  });

  it.each([
    ["rejected", 2],
    ["accepted", 2],
    ["accepted", 3],
    ["after_withdrawal", 4],
    ["after_withdrawal_reload", 5],
  ])("accepts only the existing %s turn %i phase", (phase, turnId) => {
    expect(parsePublicAuditCaptureBridgeSnapshotV1(rawSnapshot({ phase, turnId }), expected))
      .toMatchObject({ phase, turnId });
  });

  it("requires visible state on toggle nodes and preserves only sanitized UI fields", () => {
    const snapshot = parsePublicAuditCaptureBridgeSnapshotV1(rawSnapshot({
      nodes: [{ role: "switch", text: "Analytics", states: { checked: false, visible: true } }],
    }), expected);
    expect(snapshot.nodes).toEqual([{ role: "switch", text: "Analytics", states: { checked: false, visible: true } }]);
    expect(JSON.stringify(snapshot)).not.toContain("screenshotBase64");
    expect(JSON.stringify(snapshot)).not.toContain("<script");
  });

  it.each([
    ["unexpected snapshot key", rawSnapshot({ rawTraffic: "secret" })],
    ["image bytes embedded in JSON", rawSnapshot({ screenshotBase64: "secret" })],
    ["wrong analysis", rawSnapshot({ analysisId: "123e4567-e89b-42d3-a456-426614174099" })],
    ["wrong run", rawSnapshot({ runId: "123e4567-e89b-42d3-a456-426614174099" })],
    ["wrong request", rawSnapshot({ requestId: "123e4567-e89b-42d3-a456-426614174099" })],
    ["invalid snapshot ID", rawSnapshot({ snapshotId: "not-a-uuid" })],
    ["phase and turn mismatch", rawSnapshot({ phase: "accepted", turnId: 1 })],
    ["turn zero", rawSnapshot({ turnId: 0 })],
    ["oversized image metadata", rawSnapshot({ screenshotBytes: 512 * 1024 + 1 })],
    ["invalid image digest", rawSnapshot({ screenshotSha256: "f" })],
    ["invalid viewport", rawSnapshot({ viewport: { width: 0, height: 800 } })],
    ["unknown node role", rawSnapshot({ nodes: [{ role: "textbox", text: "field", states: {} }] })],
    ["unknown node state", rawSnapshot({ nodes: [{ role: "button", text: "OK", states: { secret: true } }] })],
    ["toggle without visibility", rawSnapshot({ nodes: [{ role: "checkbox", text: "Analytics", states: { checked: false } }] })],
    ["non-toggle with visibility", rawSnapshot({ nodes: [{ role: "button", text: "OK", states: { visible: true } }] })],
    ["oversized accessible tree", rawSnapshot({ nodes: [{ role: "text", text: "x".repeat(16 * 1024 + 1), states: {} }] })],
  ])("rejects %s", (_label, input) => {
    expect(() => parsePublicAuditCaptureBridgeSnapshotV1(input, expected)).toThrow("public_audit_capture_bridge_protocol_invalid");
  });

  it("validates and correlates an existing reject command to the exact snapshot", () => {
    const snapshot = parsePublicAuditCaptureBridgeSnapshotV1(rawSnapshot(), expected);
    const decision = parsePublicAuditCaptureBridgeDecisionV1({
      protocolVersion: 1, kind: "decision", analysisId, runId, requestId,
      turnId: 1, snapshotId, phase: "before_consent",
      command: { protocolVersion: 1, kind: "reject", requestId, turnId: 1, snapshotId, phase: "before_consent", selection },
    }, snapshot);
    expect(decision.command).toMatchObject({ kind: "reject", selection });
  });

  it.each([
    ["accept", "before_consent", 1, { intent: "accept_all", role: "button", label: "Accept all", nodeIndex: 0 }],
    ["reload_after_accept", "accepted", 2, undefined],
    ["withdraw", "accepted", 3, { intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 1 }],
    ["reload_after_withdrawal", "after_withdrawal", 4, undefined],
  ])("parses existing %s command", (kind, phase, turnId, selected) => {
    const snapshotPhase = phase === "before_consent" ? "before_consent" : phase;
    const currentTurn = turnId;
    const snapshot = parsePublicAuditCaptureBridgeSnapshotV1(rawSnapshot({ phase: snapshotPhase, turnId: currentTurn }), expected);
    const command: Record<string, unknown> = {
      protocolVersion: 1, kind, requestId, turnId, snapshotId, phase,
      ...(selected ? { selection: selected } : {}),
    };
    expect(parsePublicAuditCaptureBridgeDecisionV1({
      protocolVersion: 1, kind: "decision", analysisId, runId, requestId,
      turnId, snapshotId, phase, command,
    }, snapshot).command).toMatchObject({ kind });
  });

  it("rejects stale, mismatched, extra-key, and invalid consent decisions", () => {
    const snapshot = parsePublicAuditCaptureBridgeSnapshotV1(rawSnapshot(), expected);
    const valid = {
      protocolVersion: 1, kind: "decision", analysisId, runId, requestId,
      turnId: 1, snapshotId, phase: "before_consent",
      command: { protocolVersion: 1, kind: "reject", requestId, turnId: 1, snapshotId, phase: "before_consent", selection },
    };
    for (const invalid of [
      { ...valid, extra: true },
      { ...valid, runId: "123e4567-e89b-42d3-a456-426614174099" },
      { ...valid, turnId: 2 },
      { ...valid, snapshotId: "123e4567-e89b-42d3-a456-426614174099" },
      { ...valid, command: { ...valid.command, selection: { ...selection, selector: "#danger" } } },
      { ...valid, command: { ...valid.command, kind: "click" } },
      { ...valid, command: { ...valid.command, requestId: "123e4567-e89b-42d3-a456-426614174099" } },
      { ...valid, command: { ...valid.command, phase: "accepted" } },
    ]) {
      expect(() => parsePublicAuditCaptureBridgeDecisionV1(invalid, snapshot))
        .toThrow("public_audit_capture_bridge_protocol_invalid");
    }
  });

  it("correlates close to the current snapshot and rejects a selection", () => {
    const snapshot = parsePublicAuditCaptureBridgeSnapshotV1(rawSnapshot(), expected);
    expect(parsePublicAuditCaptureBridgeCloseV1({
      protocolVersion: 1, kind: "close", analysisId, runId, requestId, turnId: 1, snapshotId, phase: "before_consent",
    }, snapshot)).toMatchObject({ kind: "close", requestId, turnId: 1 });
    expect(() => parsePublicAuditCaptureBridgeCloseV1({
      protocolVersion: 1, kind: "close", analysisId, runId, requestId, turnId: 1, snapshotId, phase: "before_consent", selection,
    }, snapshot)).toThrow("public_audit_capture_bridge_protocol_invalid");
  });
});
