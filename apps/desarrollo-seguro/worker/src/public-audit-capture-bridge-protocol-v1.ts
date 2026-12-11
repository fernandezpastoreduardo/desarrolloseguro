import { normalizeHostname } from "@desarrolloseguro/core";
import { PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_FRAME_WIRE_BYTES_V1 } from "./public-audit-capture-bridge-frame-v1.js";
import {
  parsePublicAuditCaptureSessionAcceptV1,
  parsePublicAuditCaptureSessionRejectV1,
  parsePublicAuditCaptureSessionReloadAfterAcceptV1,
  parsePublicAuditCaptureSessionReloadAfterWithdrawalV1,
  parsePublicAuditCaptureSessionWithdrawV1,
  type PublicAuditCaptureSessionAcceptCommandV1,
  type PublicAuditCaptureSessionRejectCommandV1,
  type PublicAuditCaptureSessionReloadAfterAcceptCommandV1,
  type PublicAuditCaptureSessionReloadAfterWithdrawalCommandV1,
  type PublicAuditCaptureSessionSnapshotIdentityV1,
  type PublicAuditCaptureSessionWithdrawCommandV1,
} from "./public-audit-capture-session-protocol-v1.js";

export const PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1 = 1 as const;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_CONTROL_BYTES_V1 = 64 * 1024;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_SCREENSHOT_BYTES_V1 = 512 * 1024;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_NODE_COUNT_V1 = 256;
export const PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_TREE_TEXT_BYTES_V1 = 16 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const SHA256 = /^[a-f0-9]{64}$/u;
const PHASES = new Set([
  "before_consent", "rejected", "accepted", "after_withdrawal", "after_withdrawal_reload",
]);
const ROLES = new Set([
  "dialog", "alertdialog", "heading", "text", "paragraph", "button", "link", "checkbox",
  "switch", "radio", "generic", "list", "listitem", "menu", "menuitem", "tab", "tablist",
  "status", "alert", "img", "navigation", "main", "region",
]);
const STATES = new Set(["checked", "disabled", "expanded", "focused", "selected", "visible"]);
const NOT_APPLIED_CAUSES = new Set([
  "consent_action_cancelled", "consent_action_input_invalid", "consent_capture_unavailable",
  "consent_control_stale", "consent_control_not_actionable",
]);
const UNCERTAIN_CAUSES = new Set([
  "consent_action_outcome_uncertain", "capture_timeout", "capture_navigation_failed", "capture_protocol_failed",
  "capture_cleanup_failed", "capture_observation_incomplete", "capture_tls_failed", "capture_proxy_tunnel_failed",
  "capture_dns_failed", "capture_network_failed", "request_budget_exceeded", "cookie_name_budget_exceeded",
  "network_metadata_unavailable", "capture_budget_exceeded",
]);

export type PublicAuditCaptureBridgePhaseV1 =
  | "before_consent"
  | "rejected"
  | "accepted"
  | "after_withdrawal"
  | "after_withdrawal_reload";

export type PublicAuditCaptureBridgeSnapshotV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1;
  kind: "snapshot";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: 1 | 2 | 3 | 4 | 5;
  snapshotId: string;
  phase: PublicAuditCaptureBridgePhaseV1;
  viewport: { width: number; height: number };
  nodes: Array<{ role: string; text: string; states: Record<string, boolean> }>;
  screenshotBytes: number;
  screenshotSha256: string;
};

export type PublicAuditCaptureBridgeExpectedIdsV1 = {
  analysisId: string;
  runId: string;
  requestId: string;
};

export type PublicAuditCaptureBridgeStartV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1;
  kind: "start";
  scenario: PublicAuditCaptureBridgeScenarioV1;
  analysisId: string;
  runId: string;
  requestId: string;
  hostname: string;
  targetUrl: string;
};

export type PublicAuditCaptureBridgeIncompleteV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1;
  kind: "capture_incomplete";
  analysisId: string;
  runId: string;
  requestId: string;
  scenario: PublicAuditCaptureBridgeScenarioV1;
  causeCode: "capture_budget_exceeded";
  blockedFrameBytes?: number;
};

export type PublicAuditCaptureBridgeTerminalParseContextV1 =
  | { source: "worker"; coordinatorRemainingBytes: number }
  | { source: "coordinator"; expectedBlockedFrameBytes?: number };

export type PublicAuditCaptureBridgeScenarioV1 = "reject" | "accept_withdraw";

/** Parses the only allowed terminal frame for a recognized capture budget exhaustion. */
export function parsePublicAuditCaptureBridgeIncompleteV1(
  input: unknown,
  expected: PublicAuditCaptureBridgeExpectedIdsV1,
  scenario: PublicAuditCaptureBridgeScenarioV1,
  context: PublicAuditCaptureBridgeTerminalParseContextV1,
): PublicAuditCaptureBridgeIncompleteV1 {
  try {
    assertExpectedIds(expected);
    const baseKeys = ["protocolVersion", "kind", "analysisId", "runId", "requestId", "scenario", "causeCode"];
    const blockedKeys = [...baseKeys, "blockedFrameBytes"];
    const requiresBlockedSize = context.source === "worker" || context.expectedBlockedFrameBytes !== undefined;
    if (!isRecord(input) || !hasExactKeys(input, requiresBlockedSize ? blockedKeys : baseKeys) ||
        input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1 ||
        input.kind !== "capture_incomplete" || input.analysisId !== expected.analysisId ||
        input.runId !== expected.runId || input.requestId !== expected.requestId ||
        input.scenario !== scenario || input.causeCode !== "capture_budget_exceeded") invalid();
    if (requiresBlockedSize) {
      const blockedFrameBytes = input.blockedFrameBytes;
      if (typeof blockedFrameBytes !== "number" || !Number.isSafeInteger(blockedFrameBytes) || blockedFrameBytes < 1 ||
          blockedFrameBytes > PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_FRAME_WIRE_BYTES_V1) invalid();
      if (context.source === "worker") {
        if (blockedFrameBytes <= context.coordinatorRemainingBytes) invalid();
      } else if (blockedFrameBytes !== context.expectedBlockedFrameBytes) invalid();
    }
    assertControlBudget(input);
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
      kind: "capture_incomplete",
      analysisId: expected.analysisId,
      runId: expected.runId,
      requestId: expected.requestId,
      scenario,
      causeCode: "capture_budget_exceeded",
      ...(requiresBlockedSize ? { blockedFrameBytes: input.blockedFrameBytes as number } : {}),
    };
  } catch {
    return invalid();
  }
}

export type PublicAuditCaptureBridgeSessionCommandV1 =
  | PublicAuditCaptureSessionAcceptCommandV1
  | PublicAuditCaptureSessionRejectCommandV1
  | PublicAuditCaptureSessionReloadAfterAcceptCommandV1
  | PublicAuditCaptureSessionWithdrawCommandV1
  | PublicAuditCaptureSessionReloadAfterWithdrawalCommandV1;

export type PublicAuditCaptureBridgeDecisionV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1;
  kind: "decision";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: PublicAuditCaptureBridgeSnapshotV1["turnId"];
  snapshotId: string;
  phase: PublicAuditCaptureBridgePhaseV1;
  command: PublicAuditCaptureBridgeSessionCommandV1;
};

export type PublicAuditCaptureBridgeCloseV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1;
  kind: "close";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: PublicAuditCaptureBridgeSnapshotV1["turnId"];
  snapshotId: string;
  phase: PublicAuditCaptureBridgePhaseV1;
};

export type PublicAuditCaptureBridgeActionResultV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1;
  kind: "action_result";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: PublicAuditCaptureBridgeSnapshotV1["turnId"];
  snapshotId: string;
  phase: PublicAuditCaptureBridgePhaseV1;
  commandKind: PublicAuditCaptureBridgeSessionCommandV1["kind"];
  status: "applied" | "not_applied" | "uncertain";
  causeCode: string | null;
};

/** Parses a worker start, bound to its claimed scan job and a canonical domain only. */
export function parsePublicAuditCaptureBridgeStartV1(
  input: unknown,
  expectedAnalysisId: string,
): PublicAuditCaptureBridgeStartV1 {
  try {
    if (!UUID.test(expectedAnalysisId) || !isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "scenario", "analysisId", "runId", "requestId", "hostname", "targetUrl",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1 || input.kind !== "start" ||
        input.scenario !== "reject" && input.scenario !== "accept_withdraw" ||
        input.analysisId !== expectedAnalysisId || typeof input.runId !== "string" || !UUID.test(input.runId) ||
        typeof input.requestId !== "string" || !UUID.test(input.requestId) ||
        input.runId === expectedAnalysisId || input.requestId === expectedAnalysisId || input.runId === input.requestId ||
        typeof input.hostname !== "string" || normalizeHostname(input.hostname) !== input.hostname ||
        !isCanonicalTargetUrl(input.targetUrl, input.hostname)) invalid();
    assertControlBudget(input);
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
      kind: "start",
      scenario: input.scenario,
      analysisId: expectedAnalysisId,
      runId: input.runId,
      requestId: input.requestId,
      hostname: input.hostname,
      targetUrl: input.targetUrl,
    };
  } catch {
    return invalid();
  }
}

function isCanonicalTargetUrl(value: unknown, hostname: string): value is string {
  if (typeof value !== "string" || Buffer.byteLength(value, "utf8") < 1 ||
      Buffer.byteLength(value, "utf8") > 2_048) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      url.username === "" && url.password === "" && url.search === "" && url.hash === "" &&
      url.hostname === hostname && url.href === value;
  } catch {
    return false;
  }
}

/** Parses the screenshot-free control envelope. The PNG is carried in a separate binary frame. */
export function parsePublicAuditCaptureBridgeSnapshotV1(
  input: unknown,
  expected: PublicAuditCaptureBridgeExpectedIdsV1,
): PublicAuditCaptureBridgeSnapshotV1 {
  try {
    assertExpectedIds(expected);
    assertControlBudget(input);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "analysisId", "runId", "requestId", "turnId", "snapshotId", "phase",
      "viewport", "nodes", "screenshotBytes", "screenshotSha256",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1 || input.kind !== "snapshot" ||
        input.analysisId !== expected.analysisId || input.runId !== expected.runId || input.requestId !== expected.requestId ||
        !UUID.test(String(input.snapshotId)) || !isPhase(input.phase) || !isTurn(input.turnId) ||
        !phaseMatchesTurn(input.phase, input.turnId) || !isViewport(input.viewport) ||
        !Number.isSafeInteger(input.screenshotBytes) || typeof input.screenshotBytes !== "number" ||
        input.screenshotBytes < 8 || input.screenshotBytes > PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_SCREENSHOT_BYTES_V1 ||
        typeof input.screenshotSha256 !== "string" || !SHA256.test(input.screenshotSha256) ||
        !Array.isArray(input.nodes) || input.nodes.length > PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_NODE_COUNT_V1) invalid();
    const nodes = parseNodes(input.nodes);
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
      kind: "snapshot",
      analysisId: expected.analysisId,
      runId: expected.runId,
      requestId: expected.requestId,
      turnId: input.turnId,
      snapshotId: input.snapshotId as string,
      phase: input.phase,
      viewport: { width: input.viewport.width, height: input.viewport.height },
      nodes,
      screenshotBytes: input.screenshotBytes,
      screenshotSha256: input.screenshotSha256,
    };
  } catch {
    return invalid();
  }
}

/** Parses an allowlisted existing session command and correlates it to the last snapshot. */
export function parsePublicAuditCaptureBridgeDecisionV1(
  input: unknown,
  current: PublicAuditCaptureBridgeSnapshotV1,
): PublicAuditCaptureBridgeDecisionV1 {
  try {
    assertValidCurrentSnapshot(current);
    assertControlBudget(input);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "analysisId", "runId", "requestId", "turnId", "snapshotId", "phase", "command",
    ]) || !hasMatchingEnvelope(input, current) || input.kind !== "decision" || !isRecord(input.command)) invalid();
    const identity = toSessionIdentity(current);
    const command = parseSessionCommand(input.command, identity);
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
      kind: "decision",
      analysisId: current.analysisId,
      runId: current.runId,
      requestId: current.requestId,
      turnId: current.turnId,
      snapshotId: current.snapshotId,
      phase: current.phase,
      command,
    };
  } catch {
    return invalid();
  }
}

/** Parses a terminal close correlated to the snapshot for which no further action is required. */
export function parsePublicAuditCaptureBridgeCloseV1(
  input: unknown,
  current: PublicAuditCaptureBridgeSnapshotV1,
): PublicAuditCaptureBridgeCloseV1 {
  try {
    assertValidCurrentSnapshot(current);
    assertControlBudget(input);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "analysisId", "runId", "requestId", "turnId", "snapshotId", "phase",
    ]) || !hasMatchingEnvelope(input, current) || input.kind !== "close") invalid();
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
      kind: "close",
      analysisId: current.analysisId,
      runId: current.runId,
      requestId: current.requestId,
      turnId: current.turnId,
      snapshotId: current.snapshotId,
      phase: current.phase,
    };
  } catch {
    return invalid();
  }
}

/** Validates the coordinator's result against the one command pending for this snapshot. */
export function parsePublicAuditCaptureBridgeActionResultV1(
  input: unknown,
  current: PublicAuditCaptureBridgeSnapshotV1,
  pendingCommand: PublicAuditCaptureBridgeSessionCommandV1,
): PublicAuditCaptureBridgeActionResultV1 {
  try {
    assertValidCurrentSnapshot(current);
    const validatedPendingCommand = parseSessionCommand(pendingCommand as unknown as Record<string, unknown>, toSessionIdentity(current));
    assertControlBudget(input);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "analysisId", "runId", "requestId", "turnId", "snapshotId", "phase",
      "commandKind", "status", "causeCode",
    ]) || !hasMatchingEnvelope(input, current) || input.kind !== "action_result" ||
        input.commandKind !== validatedPendingCommand.kind ||
        input.status !== "applied" && input.status !== "not_applied" && input.status !== "uncertain") invalid();
    if (input.status === "applied") {
      if (input.causeCode !== null) invalid();
    } else if (typeof input.causeCode !== "string" ||
        input.status === "not_applied" && !NOT_APPLIED_CAUSES.has(input.causeCode) ||
        input.status === "uncertain" && !UNCERTAIN_CAUSES.has(input.causeCode)) invalid();
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
      kind: "action_result",
      analysisId: current.analysisId,
      runId: current.runId,
      requestId: current.requestId,
      turnId: current.turnId,
      snapshotId: current.snapshotId,
      phase: current.phase,
      commandKind: validatedPendingCommand.kind,
      status: input.status,
      causeCode: input.causeCode as string | null,
    };
  } catch {
    return invalid();
  }
}

function parseSessionCommand(
  value: Record<string, unknown>,
  current: PublicAuditCaptureSessionSnapshotIdentityV1,
): PublicAuditCaptureBridgeSessionCommandV1 {
  switch (value.kind) {
    case "reject": return parsePublicAuditCaptureSessionRejectV1(value, current);
    case "accept": return parsePublicAuditCaptureSessionAcceptV1(value, current);
    case "reload_after_accept": return parsePublicAuditCaptureSessionReloadAfterAcceptV1(value, current);
    case "withdraw": return parsePublicAuditCaptureSessionWithdrawV1(value, current);
    case "reload_after_withdrawal": return parsePublicAuditCaptureSessionReloadAfterWithdrawalV1(value, current);
    default: return invalid();
  }
}

function toSessionIdentity(snapshot: PublicAuditCaptureBridgeSnapshotV1): PublicAuditCaptureSessionSnapshotIdentityV1 {
  if (snapshot.phase !== "before_consent" && snapshot.phase !== "accepted" && snapshot.phase !== "after_withdrawal") {
    return invalid();
  }
  return {
    requestId: snapshot.requestId,
    turnId: snapshot.turnId,
    snapshotId: snapshot.snapshotId,
    phase: snapshot.phase,
  };
}

function assertValidCurrentSnapshot(snapshot: PublicAuditCaptureBridgeSnapshotV1): void {
  parsePublicAuditCaptureBridgeSnapshotV1(snapshot, {
    analysisId: snapshot.analysisId,
    runId: snapshot.runId,
    requestId: snapshot.requestId,
  });
}

function assertExpectedIds(value: PublicAuditCaptureBridgeExpectedIdsV1): void {
  if (!isRecord(value) || !hasExactKeys(value, ["analysisId", "runId", "requestId"]) ||
      !UUID.test(String(value.analysisId)) || !UUID.test(String(value.runId)) || !UUID.test(String(value.requestId))) invalid();
}

function assertControlBudget(value: unknown): void {
  let serialized: string | undefined;
  try { serialized = JSON.stringify(value); } catch { invalid(); }
  if (serialized === undefined || Buffer.byteLength(serialized, "utf8") > PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_CONTROL_BYTES_V1) invalid();
}

function parseNodes(value: unknown[]): PublicAuditCaptureBridgeSnapshotV1["nodes"] {
  let totalTextBytes = 0;
  return value.map((node) => {
    if (!isRecord(node) || !hasExactKeys(node, ["role", "text", "states"]) ||
        typeof node.role !== "string" || !ROLES.has(node.role) || typeof node.text !== "string" ||
        !isRecord(node.states)) invalid();
    totalTextBytes += Buffer.byteLength(node.text, "utf8");
    if (totalTextBytes > PUBLIC_AUDIT_CAPTURE_BRIDGE_MAX_TREE_TEXT_BYTES_V1 ||
        Object.keys(node.states).some((key) => !STATES.has(key)) ||
        Object.values(node.states).some((state) => typeof state !== "boolean")) invalid();
    const hasVisibility = Object.hasOwn(node.states, "visible");
    if ((node.role === "checkbox" || node.role === "switch") !== hasVisibility) invalid();
    return { role: node.role, text: node.text, states: { ...node.states } as Record<string, boolean> };
  });
}

function hasMatchingEnvelope(value: Record<string, unknown>, current: PublicAuditCaptureBridgeSnapshotV1): boolean {
  return value.protocolVersion === PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1 &&
    value.analysisId === current.analysisId && value.runId === current.runId && value.requestId === current.requestId &&
    value.turnId === current.turnId && value.snapshotId === current.snapshotId && value.phase === current.phase;
}

function phaseMatchesTurn(phase: PublicAuditCaptureBridgePhaseV1, turnId: number): boolean {
  return phase === "before_consent" && turnId === 1 || phase === "rejected" && turnId === 2 ||
    phase === "accepted" && (turnId === 2 || turnId === 3) || phase === "after_withdrawal" && turnId === 4 ||
    phase === "after_withdrawal_reload" && turnId === 5;
}

function isViewport(value: unknown): value is { width: number; height: number } {
  return isRecord(value) && hasExactKeys(value, ["width", "height"]) &&
    typeof value.width === "number" && Number.isSafeInteger(value.width) && value.width >= 1 && value.width <= 8_192 &&
    typeof value.height === "number" && Number.isSafeInteger(value.height) && value.height >= 1 && value.height <= 8_192;
}

function isPhase(value: unknown): value is PublicAuditCaptureBridgePhaseV1 {
  return typeof value === "string" && PHASES.has(value);
}

function isTurn(value: unknown): value is PublicAuditCaptureBridgeSnapshotV1["turnId"] {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 5;
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function invalid(): never {
  throw new Error("public_audit_capture_bridge_protocol_invalid");
}
