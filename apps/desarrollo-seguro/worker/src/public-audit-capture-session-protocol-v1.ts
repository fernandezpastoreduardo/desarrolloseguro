import { normalizeHostname } from "@desarrolloseguro/core";
import {
  parsePublicAuditCaptureRequestV1,
  type PublicAuditCaptureRequestV1,
} from "./public-audit-capture-executor-v1.js";
import {
  parsePublicAuditConsentUiSessionWireV1,
  type PublicAuditConsentUiSessionWireV1,
} from "./public-audit-consent-ui-wire-v1.js";
import type { PublicAuditNetworkTimelineSnapshotV1 } from "./public-audit-network-timeline-v1.js";

export const PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 = 1 as const;
export const PUBLIC_AUDIT_CAPTURE_SESSION_MAX_COMMAND_TURN_V1 = 16;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const REJECTION_CONTROL_ROLES = new Set(["button", "link"]);
const ACCEPTANCE_CONTROL_ROLES = new Set(["button", "link"]);

export type PublicAuditCaptureSessionSnapshotIdentityV1 = {
  requestId: string;
  turnId: number;
  snapshotId: string;
  phase: "before_consent" | "accepted" | "after_withdrawal";
};

export type PublicAuditCaptureSessionRejectionSelectionV1 = {
  intent: "reject_all" | "reject_optional";
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

export type PublicAuditCaptureSessionRejectCommandV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1;
  kind: "reject";
  requestId: string;
  turnId: number;
  snapshotId: string;
  phase: "before_consent";
  selection: PublicAuditCaptureSessionRejectionSelectionV1;
};

export type PublicAuditCaptureSessionAcceptanceSelectionV1 = {
  intent: "accept_all";
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

export type PublicAuditCaptureSessionAcceptCommandV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1;
  kind: "accept";
  requestId: string;
  turnId: number;
  snapshotId: string;
  phase: "before_consent";
  selection: PublicAuditCaptureSessionAcceptanceSelectionV1;
};

export type PublicAuditCaptureSessionReloadAfterAcceptCommandV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1;
  kind: "reload_after_accept";
  requestId: string;
  turnId: 2;
  snapshotId: string;
  phase: "accepted";
};

export type PublicAuditCaptureSessionWithdrawalSelectionV1 = {
  intent: "withdraw" | "reject_all";
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

export type PublicAuditCaptureSessionWithdrawCommandV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1;
  kind: "withdraw";
  requestId: string;
  turnId: 3;
  snapshotId: string;
  phase: "accepted";
  selection: PublicAuditCaptureSessionWithdrawalSelectionV1;
};

export type PublicAuditCaptureSessionReloadAfterWithdrawalCommandV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1;
  kind: "reload_after_withdrawal";
  requestId: string;
  turnId: 4;
  snapshotId: string;
  phase: "after_withdrawal";
};

export type PublicAuditCaptureSessionSnapshotV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1;
  kind: "snapshot";
  requestId: string;
  turnId: 1 | 2 | 3 | 4 | 5;
  snapshotId: string;
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal" | "after_withdrawal_reload";
  navigation: {
    status: "complete" | "incomplete" | "failed";
    causeCode: string | null;
    hostname: string;
    finalHostname: string;
    redirectChain: Array<{ fromHostname: string; toHostname: string; statusCode: number }>;
    timeline: PublicAuditNetworkTimelineSnapshotV1;
  };
  consentUi: PublicAuditConsentUiSessionWireV1;
};

export type PublicAuditCaptureSessionResultV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1;
  kind: "result";
  requestId: string;
  turnId: 2;
  status: "applied" | "not_applied" | "uncertain";
  phase: "before_consent" | "rejected" | "accepted";
  causeCode: string | null;
  snapshot: PublicAuditCaptureSessionSnapshotV1 | null;
};

export type PublicAuditCaptureSessionWithdrawalResultV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1;
  kind: "result";
  requestId: string;
  turnId: 3;
  status: "applied" | "not_applied" | "uncertain";
  phase: "after_withdrawal";
  causeCode: string | null;
  snapshot: PublicAuditCaptureSessionSnapshotV1 | null;
};

const NAVIGATION_CAUSES = new Set([
  "capture_timeout", "capture_navigation_failed", "capture_protocol_failed",
  "capture_cleanup_failed", "capture_observation_incomplete", "capture_tls_failed",
  "capture_proxy_tunnel_failed", "capture_dns_failed", "capture_network_failed",
]);
const TIMELINE_CAUSES = new Set([
  "request_budget_exceeded", "cookie_name_budget_exceeded", "network_metadata_unavailable",
]);
const RESOURCE_TYPES = new Set([
  "document", "stylesheet", "image", "media", "font", "script", "texttrack",
  "xhr", "fetch", "eventsource", "websocket", "manifest", "other",
]);
const COOKIE_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/u;

export function parsePublicAuditCaptureSessionStartV1(input: unknown): PublicAuditCaptureRequestV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["protocolVersion", "kind", "request"]) ||
        input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 || input.kind !== "start") invalid();
    return parsePublicAuditCaptureRequestV1(input.request);
  } catch {
    return invalid();
  }
}

export function parsePublicAuditCaptureSessionSnapshotV1(
  input: unknown,
  expectedInput: unknown,
): PublicAuditCaptureSessionSnapshotV1 {
  try {
    const expected = parsePublicAuditCaptureSessionSnapshotExpectationV1(expectedInput);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "requestId", "turnId", "snapshotId", "phase", "navigation", "consentUi",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 || input.kind !== "snapshot" ||
        input.requestId !== expected.requestId || !UUID.test(String(input.snapshotId)) ||
        input.phase !== "before_consent" && input.phase !== "rejected" && input.phase !== "accepted" &&
        input.phase !== "after_withdrawal" && input.phase !== "after_withdrawal_reload" ||
        input.phase === "before_consent" && input.turnId !== 1 ||
        input.phase === "rejected" && input.turnId !== 2 ||
        input.phase === "accepted" && input.turnId !== 2 && input.turnId !== 3 ||
        input.phase === "after_withdrawal" && input.turnId !== 4 ||
        input.phase === "after_withdrawal_reload" && input.turnId !== 5) invalid("public_audit_capture_session_event_invalid");
    const consentUi = parsePublicAuditConsentUiSessionWireV1(input.consentUi);
    if (consentUi.phase !== input.phase) invalid("public_audit_capture_session_event_invalid");
    const navigation = parseNavigation(input.navigation, expected.hostname);
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
      kind: "snapshot",
      requestId: expected.requestId,
      turnId: input.turnId as 1 | 2 | 3 | 4 | 5,
      snapshotId: input.snapshotId as string,
      phase: input.phase,
      navigation,
      consentUi,
    };
  } catch {
    return invalid("public_audit_capture_session_event_invalid");
  }
}

function parsePublicAuditCaptureSessionSnapshotExpectationV1(
  input: unknown,
): { requestId: string; hostname: string } {
  if (!isRecord(input) || typeof input.requestId !== "string" || !UUID.test(input.requestId) ||
      typeof input.hostname !== "string" || !isNormalizedHostname(input.hostname)) {
    invalid("public_audit_capture_session_event_invalid");
  }
  return { requestId: input.requestId, hostname: input.hostname };
}

/** Parses the bounded result of one withdrawal click and its immediate after-action capture. */
export function parsePublicAuditCaptureSessionWithdrawalResultV1(
  input: unknown,
  expectedInput: unknown,
): PublicAuditCaptureSessionWithdrawalResultV1 {
  try {
    const expected = parsePublicAuditCaptureRequestV1(expectedInput);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "requestId", "turnId", "status", "phase", "causeCode", "snapshot",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 || input.kind !== "result" ||
        input.requestId !== expected.requestId || input.turnId !== 3 || input.phase !== "after_withdrawal") {
      invalid("public_audit_capture_session_event_invalid");
    }
    if (input.status === "applied") {
      if (input.causeCode !== null || input.snapshot === null) invalid("public_audit_capture_session_event_invalid");
      const snapshot = parsePublicAuditCaptureSessionSnapshotV1(input.snapshot, expected);
      if (snapshot.phase !== "after_withdrawal" || snapshot.turnId !== 4) {
        invalid("public_audit_capture_session_event_invalid");
      }
      return {
        protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
        kind: "result",
        requestId: expected.requestId,
        turnId: 3,
        status: "applied",
        phase: "after_withdrawal",
        causeCode: null,
        snapshot,
      };
    }
    if (input.status !== "not_applied" && input.status !== "uncertain" || input.snapshot !== null ||
        typeof input.causeCode !== "string") invalid("public_audit_capture_session_event_invalid");
    const withdrawalCauses = new Set([
      "consent_action_cancelled", "consent_action_input_invalid", "consent_capture_unavailable",
      "consent_control_stale", "consent_control_not_actionable", "consent_action_outcome_uncertain",
    ]);
    const causes = input.status === "uncertain"
      ? new Set(["consent_action_outcome_uncertain", ...NAVIGATION_CAUSES, ...TIMELINE_CAUSES, "capture_budget_exceeded"])
      : withdrawalCauses;
    if (!causes.has(input.causeCode)) invalid("public_audit_capture_session_event_invalid");
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
      kind: "result",
      requestId: expected.requestId,
      turnId: 3,
      status: input.status,
      phase: "after_withdrawal",
      causeCode: input.causeCode,
      snapshot: null,
    };
  } catch {
    return invalid("public_audit_capture_session_event_invalid");
  }
}

export function parsePublicAuditCaptureSessionResultV1(
  input: unknown,
  expectedInput: unknown,
): PublicAuditCaptureSessionResultV1 {
  try {
    const expected = parsePublicAuditCaptureRequestV1(expectedInput);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "requestId", "turnId", "status", "phase", "causeCode", "snapshot",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 || input.kind !== "result" ||
        input.requestId !== expected.requestId || input.turnId !== 2) invalid("public_audit_capture_session_event_invalid");
    if (input.status === "applied") {
      if (input.phase !== "rejected" && input.phase !== "accepted" || input.causeCode !== null || input.snapshot === null) {
        invalid("public_audit_capture_session_event_invalid");
      }
      const snapshot = parsePublicAuditCaptureSessionSnapshotV1(input.snapshot, expected);
      if (snapshot.phase !== input.phase || snapshot.turnId !== 2) invalid("public_audit_capture_session_event_invalid");
      return {
        protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
        kind: "result",
        requestId: expected.requestId,
        turnId: 2,
        status: "applied",
        phase: input.phase,
        causeCode: null,
        snapshot,
      };
    }
    if (input.phase !== "before_consent" || input.snapshot !== null || typeof input.causeCode !== "string") {
      invalid("public_audit_capture_session_event_invalid");
    }
    if (input.status !== "not_applied" && input.status !== "uncertain") invalid("public_audit_capture_session_event_invalid");
    const status = input.status;
    const causes = status === "not_applied"
      ? new Set(["consent_action_cancelled", "consent_action_input_invalid", "consent_capture_unavailable",
        "consent_control_stale", "consent_control_not_actionable"])
      : new Set(["consent_action_outcome_uncertain"]);
    if (!causes?.has(input.causeCode)) invalid("public_audit_capture_session_event_invalid");
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
      kind: "result",
      requestId: expected.requestId,
      turnId: 2,
      status,
      phase: "before_consent",
      causeCode: input.causeCode,
      snapshot: null,
    };
  } catch {
    return invalid("public_audit_capture_session_event_invalid");
  }
}

export function parsePublicAuditCaptureSessionRejectV1(
  input: unknown,
  current: PublicAuditCaptureSessionSnapshotIdentityV1,
): PublicAuditCaptureSessionRejectCommandV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "requestId", "turnId", "snapshotId", "phase", "selection",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 || input.kind !== "reject" ||
        input.requestId !== current.requestId || input.turnId !== current.turnId ||
        input.snapshotId !== current.snapshotId || input.phase !== "before_consent" ||
        current.phase !== "before_consent" || !UUID.test(current.requestId) || !UUID.test(current.snapshotId) ||
        !validTurn(current.turnId)) invalid();
    const selection = parseSelection(input.selection);
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
      kind: "reject",
      requestId: current.requestId,
      turnId: current.turnId,
      snapshotId: current.snapshotId,
      phase: "before_consent",
      selection,
    };
  } catch {
    return invalid();
  }
}

export function parsePublicAuditCaptureSessionAcceptV1(
  input: unknown,
  current: PublicAuditCaptureSessionSnapshotIdentityV1,
): PublicAuditCaptureSessionAcceptCommandV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "requestId", "turnId", "snapshotId", "phase", "selection",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 || input.kind !== "accept" ||
        input.requestId !== current.requestId || input.turnId !== current.turnId ||
        input.snapshotId !== current.snapshotId || input.phase !== "before_consent" ||
        current.phase !== "before_consent" || !UUID.test(current.requestId) || !UUID.test(current.snapshotId) ||
        !validTurn(current.turnId)) invalid();
    const selection = parseAcceptanceSelection(input.selection);
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
      kind: "accept",
      requestId: current.requestId,
      turnId: current.turnId,
      snapshotId: current.snapshotId,
      phase: "before_consent",
      selection,
    };
  } catch {
    return invalid();
  }
}

export function parsePublicAuditCaptureSessionReloadAfterAcceptV1(
  input: unknown,
  current: PublicAuditCaptureSessionSnapshotIdentityV1,
): PublicAuditCaptureSessionReloadAfterAcceptCommandV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "requestId", "turnId", "snapshotId", "phase",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 ||
        input.kind !== "reload_after_accept" || input.requestId !== current.requestId || input.turnId !== current.turnId ||
        input.snapshotId !== current.snapshotId || input.phase !== "accepted" || current.phase !== "accepted" ||
        current.turnId !== 2 || !UUID.test(current.requestId) || !UUID.test(current.snapshotId)) invalid();
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
      kind: "reload_after_accept",
      requestId: current.requestId,
      turnId: 2,
      snapshotId: current.snapshotId,
      phase: "accepted",
    };
  } catch {
    return invalid();
  }
}

/** Binds one explicit withdrawal click to the exact accepted post-reload snapshot. */
export function parsePublicAuditCaptureSessionWithdrawV1(
  input: unknown,
  current: PublicAuditCaptureSessionSnapshotIdentityV1,
): PublicAuditCaptureSessionWithdrawCommandV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "requestId", "turnId", "snapshotId", "phase", "selection",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 || input.kind !== "withdraw" ||
        input.requestId !== current.requestId || input.turnId !== 3 || current.turnId !== 3 ||
        input.snapshotId !== current.snapshotId || input.phase !== "accepted" || current.phase !== "accepted" ||
        !UUID.test(current.requestId) || !UUID.test(current.snapshotId)) invalid();
    const selection = parseWithdrawalSelection(input.selection);
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
      kind: "withdraw",
      requestId: current.requestId,
      turnId: 3,
      snapshotId: current.snapshotId,
      phase: "accepted",
      selection,
    };
  } catch {
    return invalid();
  }
}

/** Binds the single post-withdrawal reload to the captured after-withdrawal state. */
export function parsePublicAuditCaptureSessionReloadAfterWithdrawalV1(
  input: unknown,
  current: PublicAuditCaptureSessionSnapshotIdentityV1,
): PublicAuditCaptureSessionReloadAfterWithdrawalCommandV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "requestId", "turnId", "snapshotId", "phase",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 ||
        input.kind !== "reload_after_withdrawal" || input.requestId !== current.requestId || input.turnId !== 4 ||
        current.turnId !== 4 || input.snapshotId !== current.snapshotId || input.phase !== "after_withdrawal" ||
        current.phase !== "after_withdrawal" || !UUID.test(current.requestId) || !UUID.test(current.snapshotId)) invalid();
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
      kind: "reload_after_withdrawal",
      requestId: current.requestId,
      turnId: 4,
      snapshotId: current.snapshotId,
      phase: "after_withdrawal",
    };
  } catch {
    return invalid();
  }
}

export function parsePublicAuditCaptureSessionCloseV1(
  input: unknown,
  expected: { requestId: string; turnId: number },
): { protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1; kind: "close"; requestId: string; turnId: number } {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["protocolVersion", "kind", "requestId", "turnId"]) ||
        input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1 || input.kind !== "close" ||
        input.requestId !== expected.requestId || input.turnId !== expected.turnId || !UUID.test(expected.requestId) ||
        !validTurn(expected.turnId)) invalid();
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_SESSION_PROTOCOL_VERSION_V1,
      kind: "close",
      requestId: expected.requestId,
      turnId: expected.turnId,
    };
  } catch {
    return invalid();
  }
}

function parseSelection(input: unknown): PublicAuditCaptureSessionRejectionSelectionV1 {
  if (!isRecord(input) || !hasExactKeys(input, ["intent", "role", "label", "nodeIndex"]) ||
      input.intent !== "reject_all" && input.intent !== "reject_optional" ||
      typeof input.role !== "string" || !REJECTION_CONTROL_ROLES.has(input.role) ||
      typeof input.label !== "string" || input.label.trim().length === 0 || Buffer.byteLength(input.label, "utf8") > 128 ||
      typeof input.nodeIndex !== "number" || !Number.isSafeInteger(input.nodeIndex) || input.nodeIndex < 0 || input.nodeIndex >= 256) {
    invalid();
  }
  return {
    intent: input.intent,
    role: input.role as PublicAuditCaptureSessionRejectionSelectionV1["role"],
    label: input.label,
    nodeIndex: input.nodeIndex,
  };
}

function parseAcceptanceSelection(input: unknown): PublicAuditCaptureSessionAcceptanceSelectionV1 {
  if (!isRecord(input) || !hasExactKeys(input, ["intent", "role", "label", "nodeIndex"]) ||
      input.intent !== "accept_all" || typeof input.role !== "string" || !ACCEPTANCE_CONTROL_ROLES.has(input.role) ||
      typeof input.label !== "string" || input.label.trim().length === 0 || Buffer.byteLength(input.label, "utf8") > 128 ||
      typeof input.nodeIndex !== "number" || !Number.isSafeInteger(input.nodeIndex) || input.nodeIndex < 0 || input.nodeIndex >= 256) {
    invalid();
  }
  return {
    intent: "accept_all",
    role: input.role as PublicAuditCaptureSessionAcceptanceSelectionV1["role"],
    label: input.label,
    nodeIndex: input.nodeIndex,
  };
}

function parseWithdrawalSelection(input: unknown): PublicAuditCaptureSessionWithdrawalSelectionV1 {
  if (!isRecord(input) || !hasExactKeys(input, ["intent", "role", "label", "nodeIndex"]) ||
      input.intent !== "withdraw" && input.intent !== "reject_all" ||
      typeof input.role !== "string" || !ACCEPTANCE_CONTROL_ROLES.has(input.role) ||
      typeof input.label !== "string" || input.label.trim().length === 0 || Buffer.byteLength(input.label, "utf8") > 128 ||
      typeof input.nodeIndex !== "number" || !Number.isSafeInteger(input.nodeIndex) || input.nodeIndex < 0 || input.nodeIndex >= 256) {
    invalid();
  }
  return {
    intent: input.intent,
    role: input.role as PublicAuditCaptureSessionWithdrawalSelectionV1["role"],
    label: input.label,
    nodeIndex: input.nodeIndex,
  };
}

function validTurn(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1 && value <= PUBLIC_AUDIT_CAPTURE_SESSION_MAX_COMMAND_TURN_V1;
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseNavigation(input: unknown, expectedHostname: string): PublicAuditCaptureSessionSnapshotV1["navigation"] {
  if (!isRecord(input) || !hasExactKeys(input, [
    "status", "causeCode", "hostname", "finalHostname", "redirectChain", "timeline",
  ]) || !isOneOf(["complete", "incomplete", "failed"], input.status) ||
      input.causeCode !== null && (typeof input.causeCode !== "string" || !NAVIGATION_CAUSES.has(input.causeCode)) ||
      input.hostname !== expectedHostname || typeof input.finalHostname !== "string" ||
      !isNormalizedHostname(input.finalHostname) || !Array.isArray(input.redirectChain) || input.redirectChain.length > 20) {
    invalid("public_audit_capture_session_event_invalid");
  }
  const redirectChain = input.redirectChain.map((item) => {
    if (!isRecord(item) || !hasExactKeys(item, ["fromHostname", "toHostname", "statusCode"]) ||
        typeof item.fromHostname !== "string" || typeof item.toHostname !== "string" ||
        !isNormalizedHostname(item.fromHostname) || !isNormalizedHostname(item.toHostname) ||
        typeof item.statusCode !== "number" || !Number.isInteger(item.statusCode) ||
        item.statusCode < 300 || item.statusCode > 399) invalid("public_audit_capture_session_event_invalid");
    return { fromHostname: item.fromHostname, toHostname: item.toHostname, statusCode: item.statusCode };
  });
  if (redirectChain.length === 0 && input.finalHostname !== expectedHostname ||
      redirectChain.length > 0 && (redirectChain[0]?.fromHostname !== expectedHostname ||
        redirectChain.at(-1)?.toHostname !== input.finalHostname ||
        redirectChain.some((redirect, index) => index > 0 && redirectChain[index - 1]?.toHostname !== redirect.fromHostname))) {
    invalid("public_audit_capture_session_event_invalid");
  }
  const timeline = parseTimeline(input.timeline);
  const causeCode = input.causeCode as string | null;
  if (input.status === "complete" && (causeCode !== null || !timeline.complete) ||
      input.status !== "complete" && causeCode === null) invalid("public_audit_capture_session_event_invalid");
  return {
    status: input.status,
    causeCode,
    hostname: expectedHostname,
    finalHostname: input.finalHostname,
    redirectChain,
    timeline,
  };
}

function parseTimeline(input: unknown): PublicAuditNetworkTimelineSnapshotV1 {
  if (!isRecord(input) || !hasExactKeys(input, ["events", "complete", "causeCode"]) ||
      typeof input.complete !== "boolean" || input.causeCode !== null &&
        (typeof input.causeCode !== "string" || !TIMELINE_CAUSES.has(input.causeCode)) ||
      !Array.isArray(input.events) || input.events.length > 400 || input.complete !== (input.causeCode === null)) {
    invalid("public_audit_capture_session_event_invalid");
  }
  const events = input.events.map((event) => parseTimelineEvent(event));
  return { events, complete: input.complete, causeCode: input.causeCode as PublicAuditNetworkTimelineSnapshotV1["causeCode"] };
}

function parseTimelineEvent(input: unknown): PublicAuditNetworkTimelineSnapshotV1["events"][number] {
  const legacyKeys = [
    "phaseAtStart", "responsePhase", "responseAtMs", "phaseAtCompletion", "startedAtMs", "completedAtMs",
    "hostname", "method", "resourceType", "requestContentType", "requestDeclaredContentLength", "responseStatus",
    "responseContentType", "responseContentLength", "redirectedFromHostname", "redirectToHostname", "redirectFollowed",
    "blockedByAudit", "failed", "requestCookieNames", "responseCookieNames",
  ];
  const captureKeys = [...legacyKeys, "scheme", "redirectToScheme", "securityHeaders"];
  const hasLegacyShape = isRecord(input) && hasExactKeys(input, legacyKeys);
  const hasCaptureShape = isRecord(input) && hasExactKeys(input, captureKeys);
  if (!isRecord(input) || !hasLegacyShape && !hasCaptureShape || !isPhase(input.phaseAtStart) ||
      input.responsePhase !== null && !isPhase(input.responsePhase) ||
      input.phaseAtCompletion !== null && !isPhase(input.phaseAtCompletion) ||
      !isNonnegativeNumber(input.startedAtMs) || !isNullableNonnegativeNumber(input.responseAtMs) ||
      !isNullableNonnegativeNumber(input.completedAtMs) ||
      input.responseAtMs !== null && input.responseAtMs < input.startedAtMs ||
      input.completedAtMs !== null && input.completedAtMs < input.startedAtMs ||
      typeof input.hostname !== "string" || !isNormalizedHostname(input.hostname) ||
      typeof input.method !== "string" || !/^[A-Z]{3,10}$/u.test(input.method) ||
      typeof input.resourceType !== "string" || !RESOURCE_TYPES.has(input.resourceType) ||
      !isNullableShortText(input.requestContentType, 128) || !isNullableSafeLength(input.requestDeclaredContentLength) ||
      !isNullableHttpStatus(input.responseStatus) || !isNullableShortText(input.responseContentType, 128) ||
      !isNullableSafeLength(input.responseContentLength) ||
      !isNullableHostname(input.redirectedFromHostname) || !isNullableHostname(input.redirectToHostname) ||
      input.scheme !== undefined && input.scheme !== "http" && input.scheme !== "https" ||
      input.redirectToScheme !== undefined && input.redirectToScheme !== null && input.redirectToScheme !== "http" && input.redirectToScheme !== "https" ||
      input.securityHeaders !== undefined && input.securityHeaders !== null &&
        (!isRecord(input.securityHeaders) || !hasExactKeys(input.securityHeaders, ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"]) ||
          Object.values(input.securityHeaders).some((value) => typeof value !== "boolean")) ||
      typeof input.redirectFollowed !== "boolean" || typeof input.blockedByAudit !== "boolean" ||
      typeof input.failed !== "boolean" || !isCookieNames(input.requestCookieNames) || !isCookieNames(input.responseCookieNames)) {
    invalid("public_audit_capture_session_event_invalid");
  }
  return {
    phaseAtStart: input.phaseAtStart,
    responsePhase: input.responsePhase,
    responseAtMs: input.responseAtMs,
    phaseAtCompletion: input.phaseAtCompletion,
    startedAtMs: input.startedAtMs,
    completedAtMs: input.completedAtMs,
    hostname: input.hostname,
    method: input.method,
    resourceType: input.resourceType,
    ...(input.scheme !== undefined ? { scheme: input.scheme as "http" | "https" } : {}),
    requestContentType: input.requestContentType,
    requestDeclaredContentLength: input.requestDeclaredContentLength,
    responseStatus: input.responseStatus,
    responseContentType: input.responseContentType,
    responseContentLength: input.responseContentLength,
    redirectedFromHostname: input.redirectedFromHostname,
    redirectToHostname: input.redirectToHostname,
    ...(input.redirectToScheme !== undefined ? { redirectToScheme: input.redirectToScheme as "http" | "https" | null } : {}),
    ...(input.securityHeaders !== undefined ? {
      securityHeaders: input.securityHeaders as PublicAuditNetworkTimelineSnapshotV1["events"][number]["securityHeaders"],
    } : {}),
    redirectFollowed: input.redirectFollowed,
    blockedByAudit: input.blockedByAudit,
    failed: input.failed,
    requestCookieNames: input.requestCookieNames as string[],
    responseCookieNames: input.responseCookieNames as string[],
  };
}

function isPhase(value: unknown): value is PublicAuditNetworkTimelineSnapshotV1["events"][number]["phaseAtStart"] {
  return value === "before_consent" || value === "rejected" || value === "accepted" || value === "withdrawn";
}

function isNormalizedHostname(value: string): boolean {
  try { return normalizeHostname(value) === value; } catch { return false; }
}

function isNullableHostname(value: unknown): value is string | null {
  return value === null || typeof value === "string" && isNormalizedHostname(value);
}

function isNonnegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isNullableNonnegativeNumber(value: unknown): value is number | null {
  return value === null || isNonnegativeNumber(value);
}

function isNullableSafeLength(value: unknown): value is number | null {
  return value === null || typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isNullableHttpStatus(value: unknown): value is number | null {
  return value === null || typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599;
}

function isNullableShortText(value: unknown, maximum: number): value is string | null {
  return value === null || typeof value === "string" && value.length <= maximum && !containsControlCharacters(value);
}

function containsControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

function isCookieNames(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 3 && value.every((name) => typeof name === "string" && COOKIE_NAME.test(name));
}

function invalid(code = "public_audit_capture_session_command_invalid"): never {
  throw new Error(code);
}
