import { createHash } from "node:crypto";
import type { PublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";
import {
  parsePublicAuditCaptureBridgeCloseV1,
  parsePublicAuditCaptureBridgeDecisionV1,
  parsePublicAuditCaptureBridgeSnapshotV1,
  type PublicAuditCaptureBridgeScenarioV1,
  type PublicAuditCaptureBridgeSnapshotV1,
} from "./public-audit-capture-bridge-protocol-v1.js";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { authorizePublicAuditConsentAcceptanceV1 } from "./public-audit-consent-acceptance-policy-v1.js";
import { authorizePublicAuditConsentRejectionV1 } from "./public-audit-consent-rejection-policy-v1.js";
import { authorizePublicAuditConsentWithdrawalV1 } from "./public-audit-consent-withdrawal-policy-v1.js";

const MAX_SCREENSHOT_BYTES = 512 * 1_024;

export type PublicAuditCaptureBridgeLunaConsentDecisionDependenciesV1 = {
  interpret: (
    capture: PublicAuditConsentUiCaptureV1,
    options: { signal: AbortSignal },
  ) => Promise<PublicAuditConsentUiInterpretationV1>;
};

/** Makes one bounded Luna interpretation and returns only a protocol-validated command or close. */
export function createPublicAuditCaptureBridgeLunaConsentDecisionV1(
  dependencies: PublicAuditCaptureBridgeLunaConsentDecisionDependenciesV1,
): {
  decide(
    scenario: PublicAuditCaptureBridgeScenarioV1,
    snapshotInput: PublicAuditCaptureBridgeSnapshotV1,
    screenshot: Uint8Array,
    signal: AbortSignal,
  ): Promise<unknown>;
} {
  return {
    async decide(scenario, snapshotInput, screenshot, signal) {
      const snapshot = validateSnapshotAndPng(snapshotInput, screenshot);
      if (!snapshot) return safeClose(snapshotInput);
      if (signal.aborted) return safeClose(snapshot);

      const capture = toConsentCapture(snapshot, screenshot);
      if (!isAllowedInterpretationPoint(scenario, snapshot)) return safeClose(snapshot);

      let interpretation: PublicAuditConsentUiInterpretationV1;
      try {
        interpretation = await dependencies.interpret(capture, { signal });
      } catch {
        return safeClose(snapshot);
      }
      if (signal.aborted) return safeClose(snapshot);

      const command = authorizeCommand(scenario, snapshot, interpretation, capture);
      return command ? safeDecision(snapshot, command) : safeClose(snapshot);
    },
  };
}

function authorizeCommand(
  scenario: PublicAuditCaptureBridgeScenarioV1,
  snapshot: PublicAuditCaptureBridgeSnapshotV1,
  interpretation: PublicAuditConsentUiInterpretationV1,
  capture: PublicAuditConsentUiCaptureV1,
): Record<string, unknown> | null {
  if (scenario === "reject" && snapshot.turnId === 1 && snapshot.phase === "before_consent") {
    const result = authorizePublicAuditConsentRejectionV1(interpretation, capture);
    return result.status === "authorized"
      ? { kind: "reject", selection: result.selection }
      : null;
  }
  if (scenario === "accept_withdraw" && snapshot.turnId === 1 && snapshot.phase === "before_consent") {
    const result = authorizePublicAuditConsentAcceptanceV1(interpretation, capture);
    return result.status === "authorized"
      ? { kind: "accept", selection: result.selection }
      : null;
  }
  if (scenario === "accept_withdraw" && snapshot.turnId === 3 && snapshot.phase === "accepted") {
    const result = authorizePublicAuditConsentWithdrawalV1(interpretation, capture);
    return result.status === "authorized"
      ? { kind: "withdraw", selection: result.selection }
      : null;
  }
  return null;
}

function isAllowedInterpretationPoint(
  scenario: PublicAuditCaptureBridgeScenarioV1,
  snapshot: PublicAuditCaptureBridgeSnapshotV1,
): boolean {
  return snapshot.phase === "before_consent" && snapshot.turnId === 1 ||
    scenario === "accept_withdraw" && snapshot.phase === "accepted" && snapshot.turnId === 3;
}

function toConsentCapture(
  snapshot: PublicAuditCaptureBridgeSnapshotV1,
  screenshot: Uint8Array,
): PublicAuditConsentUiCaptureV1 {
  return {
    status: "complete",
    causeCode: null,
    phase: snapshot.phase === "accepted" ? "accepted" : "before_consent",
    viewport: snapshot.viewport,
    screenshot: Buffer.from(screenshot),
    nodes: snapshot.nodes.map((node) => ({
      role: node.role,
      text: node.text,
      states: { ...node.states },
    })),
  };
}

function validateSnapshotAndPng(
  input: PublicAuditCaptureBridgeSnapshotV1,
  screenshot: Uint8Array,
): PublicAuditCaptureBridgeSnapshotV1 | null {
  try {
    const snapshot = parsePublicAuditCaptureBridgeSnapshotV1(input, {
      analysisId: input.analysisId,
      runId: input.runId,
      requestId: input.requestId,
    });
    if (!(screenshot instanceof Uint8Array) || screenshot.byteLength !== snapshot.screenshotBytes ||
        screenshot.byteLength > MAX_SCREENSHOT_BYTES || screenshot.byteLength < 8 ||
        !hasPngSignature(screenshot) || createHash("sha256").update(screenshot).digest("hex") !== snapshot.screenshotSha256) {
      return null;
    }
    return snapshot;
  } catch {
    return null;
  }
}

function safeDecision(
  snapshot: PublicAuditCaptureBridgeSnapshotV1,
  command: Record<string, unknown>,
): unknown {
  try {
    return parsePublicAuditCaptureBridgeDecisionV1({
      ...envelope(snapshot),
      kind: "decision",
      command: {
        protocolVersion: snapshot.protocolVersion,
        requestId: snapshot.requestId,
        turnId: snapshot.turnId,
        snapshotId: snapshot.snapshotId,
        phase: snapshot.phase,
        ...command,
      },
    }, snapshot);
  } catch {
    return safeClose(snapshot);
  }
}

function safeClose(snapshot: PublicAuditCaptureBridgeSnapshotV1): unknown {
  try {
    return parsePublicAuditCaptureBridgeCloseV1({ ...envelope(snapshot), kind: "close" }, snapshot);
  } catch {
    return null;
  }
}

function envelope(snapshot: PublicAuditCaptureBridgeSnapshotV1): Record<string, unknown> {
  return {
    protocolVersion: snapshot.protocolVersion,
    analysisId: snapshot.analysisId,
    runId: snapshot.runId,
    requestId: snapshot.requestId,
    turnId: snapshot.turnId,
    snapshotId: snapshot.snapshotId,
    phase: snapshot.phase,
  };
}

function hasPngSignature(value: Uint8Array): boolean {
  return value[0] === 137 && value[1] === 80 && value[2] === 78 && value[3] === 71 &&
    value[4] === 13 && value[5] === 10 && value[6] === 26 && value[7] === 10;
}
