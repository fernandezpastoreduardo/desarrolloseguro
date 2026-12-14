import { parsePublicAuditConsentUiInterpretationV1, type PublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";
import type { PublicAuditCaptureRequestV1 } from "./public-audit-capture-executor-v1.js";
import {
  parsePublicAuditCaptureSessionSnapshotV1,
  type PublicAuditCaptureSessionSnapshotV1,
} from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { PublicAuditLunaResponsesErrorV1 } from "./public-audit-luna-responses-error-v1.js";

export type PublicAuditLunaAcceptedConsentInspectionResultV1 =
  | { status: "inspected"; interpretation: PublicAuditConsentUiInterpretationV1 }
  | { status: "snapshot_invalid" }
  | { status: "cancelled" }
  | { status: "capture_incomplete"; causeCode: string }
  | { status: "capture_unavailable" }
  | { status: "interpretation_unavailable"; causeCode: string };

export function createPublicAuditLunaAcceptedConsentInspectionV1(dependencies: {
  interpret: (capture: PublicAuditConsentUiCaptureV1, options: { signal: AbortSignal }) => Promise<PublicAuditConsentUiInterpretationV1>;
}): {
  execute(options: {
    snapshotInput: unknown;
    requestInput: PublicAuditCaptureRequestV1;
    signal: AbortSignal;
  }): Promise<PublicAuditLunaAcceptedConsentInspectionResultV1>;
} {
  return {
    async execute(options) {
      if (options.signal.aborted) return { status: "cancelled" };
      let snapshot: PublicAuditCaptureSessionSnapshotV1;
      try {
        snapshot = parsePublicAuditCaptureSessionSnapshotV1(options.snapshotInput, options.requestInput);
      } catch {
        return { status: "snapshot_invalid" };
      }
      if (snapshot.phase !== "accepted" || snapshot.turnId !== 3) return { status: "snapshot_invalid" };
      if (snapshot.navigation.status !== "complete") {
        return { status: "capture_incomplete", causeCode: snapshot.navigation.causeCode ?? "capture_observation_incomplete" };
      }
      if (snapshot.consentUi.status === "incomplete") {
        return { status: "capture_incomplete", causeCode: snapshot.consentUi.causeCode ?? "capture_observation_incomplete" };
      }
      if (snapshot.consentUi.status !== "complete" || snapshot.consentUi.screenshotBase64 === null) {
        return { status: "capture_unavailable" };
      }

      const capture = toCapture(snapshot.consentUi);
      try {
        const untrusted = await dependencies.interpret(capture, { signal: options.signal });
        if (options.signal.aborted) return { status: "cancelled" };
        try {
          return {
            status: "inspected",
            interpretation: parsePublicAuditConsentUiInterpretationV1(untrusted, capture),
          };
        } catch {
          return { status: "interpretation_unavailable", causeCode: "response_invalid" };
        }
      } catch (error) {
        if (options.signal.aborted) return { status: "cancelled" };
        return {
          status: "interpretation_unavailable",
          causeCode: error instanceof PublicAuditLunaResponsesErrorV1 ? error.code : "transport",
        };
      }
    },
  };
}

function toCapture(consentUi: PublicAuditCaptureSessionSnapshotV1["consentUi"]): PublicAuditConsentUiCaptureV1 {
  return {
    status: "complete",
    causeCode: null,
    phase: "accepted",
    viewport: consentUi.viewport,
    screenshot: Buffer.from(consentUi.screenshotBase64 ?? "", "base64"),
    nodes: consentUi.nodes,
  };
}
