import type {
  PublicAuditCaptureSessionRejectionSelectionV1,
  PublicAuditCaptureSessionSnapshotV1,
} from "./public-audit-capture-session-protocol-v1.js";
import { parsePublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import {
  authorizePublicAuditConsentRejectionV1,
  type PublicAuditConsentRejectionCauseV1,
} from "./public-audit-consent-rejection-policy-v1.js";
import {
  authorizePublicAuditConsentAcceptanceV1,
  type PublicAuditConsentAcceptanceCauseV1,
  type PublicAuditConsentAcceptanceSelectionV1,
} from "./public-audit-consent-acceptance-policy-v1.js";
import {
  createPublicAuditLunaConsentUiInspectionV1,
  type PublicAuditLunaConsentUiInspectionResultV1,
  type PublicAuditLunaConsentUiInspectionDependenciesV1,
} from "./public-audit-luna-consent-ui-inspection-v1.js";
import type { PublicAuditSourceRegistryV1 } from "@desarrolloseguro/core";

export type PublicAuditLiveSessionConsentDecisionResultV1 =
  | {
    status: "authorized";
    action:
      | { kind: "reject"; selection: PublicAuditCaptureSessionRejectionSelectionV1 }
      | { kind: "accept"; selection: PublicAuditConsentAcceptanceSelectionV1 };
  }
  | { status: "not_authorized"; causeCode: PublicAuditConsentRejectionCauseV1 | PublicAuditConsentAcceptanceCauseV1 | "session_snapshot_mismatch" }
  | { status: "no_request" | "unsupported_request" | "cancelled" | "capture_unavailable" }
  | { status: "capture_incomplete"; causeCode: string }
  | { status: "interpretation_unavailable"; causeCode: string };

/** Inspects the already captured live session snapshot and authorizes at most one exact rejection control. */
export function createPublicAuditLiveSessionConsentDecisionV1(
  dependencies: Pick<PublicAuditLunaConsentUiInspectionDependenciesV1, "interpret">,
): {
  execute(options: {
    responseInput: unknown;
    runInput: unknown;
    registry: PublicAuditSourceRegistryV1;
    snapshot: PublicAuditCaptureSessionSnapshotV1;
    actionKind?: "reject" | "accept";
    signal: AbortSignal;
  }): Promise<PublicAuditLiveSessionConsentDecisionResultV1>;
} {
  return {
    async execute(options) {
      if (options.signal.aborted) return { status: "cancelled" };
      const request = readCaptureRequest(options.runInput);
      if (!request) return { status: "not_authorized", causeCode: "session_snapshot_mismatch" };
      let snapshot: PublicAuditCaptureSessionSnapshotV1;
      try {
        snapshot = parsePublicAuditCaptureSessionSnapshotV1(options.snapshot, request);
      } catch {
        return { status: "not_authorized", causeCode: "session_snapshot_mismatch" };
      }
      if (snapshot.phase !== "before_consent" || snapshot.consentUi.phase !== "before_consent") {
        return { status: "not_authorized", causeCode: "session_snapshot_mismatch" };
      }
      if (snapshot.navigation.status !== "complete") {
        return { status: "capture_incomplete", causeCode: snapshot.navigation.causeCode ?? "capture_observation_incomplete" };
      }

      const capture = toEphemeralCapture(snapshot.consentUi);
      const inspection = createPublicAuditLunaConsentUiInspectionV1({
        captureConsentUi: async (request) => {
          if (request.runId !== snapshot.requestId || request.phase !== "before_consent" || request.signal.aborted) {
            return failedCapture();
          }
          return capture;
        },
        interpret: dependencies.interpret,
      });

      let result: PublicAuditLunaConsentUiInspectionResultV1;
      try {
        result = await inspection.execute(
          options.responseInput,
          options.runInput,
          options.registry,
          options.signal,
        );
      } catch {
        return options.signal.aborted
          ? { status: "cancelled" }
          : { status: "interpretation_unavailable", causeCode: "response_invalid" };
      }

      if (result.status !== "interpreted") return mapInspectionResult(result);
      if (options.actionKind === "accept") {
        const authorization = authorizePublicAuditConsentAcceptanceV1(result.interpretation, capture);
        return authorization.status === "authorized"
          ? { status: "authorized", action: { kind: "accept", selection: authorization.selection } }
          : authorization;
      }
      const authorization = authorizePublicAuditConsentRejectionV1(result.interpretation, capture);
      return authorization.status === "authorized"
        ? { status: "authorized", action: { kind: "reject", selection: authorization.selection } }
        : authorization;
    },
  };
}

function toEphemeralCapture(snapshot: PublicAuditCaptureSessionSnapshotV1["consentUi"]): PublicAuditConsentUiCaptureV1 {
  return {
    status: snapshot.status,
    causeCode: snapshot.causeCode,
    phase: "before_consent",
    viewport: snapshot.viewport,
    screenshot: snapshot.screenshotBase64 === null ? null : Buffer.from(snapshot.screenshotBase64, "base64"),
    nodes: snapshot.nodes,
  };
}

function mapInspectionResult(
  result: Exclude<PublicAuditLunaConsentUiInspectionResultV1, { status: "interpreted" }>,
): PublicAuditLiveSessionConsentDecisionResultV1 {
  switch (result.status) {
    case "no_request":
    case "unsupported_request":
    case "cancelled":
    case "capture_unavailable":
      return result;
    case "capture_incomplete":
    case "interpretation_unavailable":
      return result;
  }
}

function failedCapture(): PublicAuditConsentUiCaptureV1 {
  return {
    status: "failed",
    causeCode: "capture_protocol_failed",
    phase: "before_consent",
    viewport: null,
    screenshot: null,
    nodes: [],
  };
}

function readCaptureRequest(value: unknown): { protocolVersion: 1; requestId: string; hostname: string } | null {
  if (!isRecord(value) || typeof value.runId !== "string" || typeof value.hostname !== "string") return null;
  return { protocolVersion: 1, requestId: value.runId, hostname: value.hostname };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
