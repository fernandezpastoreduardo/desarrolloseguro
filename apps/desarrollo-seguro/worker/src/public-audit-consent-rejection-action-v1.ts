import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditCaptureSessionRejectionSelectionV1 } from "./public-audit-capture-session-protocol-v1.js";
import {
  executePublicAuditConsentControlActionV1,
  type PublicAuditConsentControlActionCauseV1,
  type PublicAuditConsentControlPageV1,
} from "./public-audit-consent-control-action-v1.js";

export type PublicAuditConsentRejectionActionResultV1 =
  | { status: "applied"; phase: "rejected"; causeCode: null }
  | { status: "not_applied"; phase: "before_consent"; causeCode: PublicAuditConsentRejectionActionCauseV1 }
  | { status: "uncertain"; phase: "before_consent"; causeCode: "consent_action_outcome_uncertain" };

export type PublicAuditConsentRejectionActionCauseV1 = Exclude<
  PublicAuditConsentControlActionCauseV1,
  "consent_action_outcome_uncertain"
>;

export type PublicAuditConsentRejectionPageV1 = PublicAuditConsentControlPageV1;

/** Applies one explicitly authorized reject control through the shared safe click executor. */
export async function executePublicAuditConsentRejectionActionV1(options: {
  page: PublicAuditConsentRejectionPageV1;
  currentCapture: PublicAuditConsentUiCaptureV1;
  selection: PublicAuditCaptureSessionRejectionSelectionV1;
  captureCurrent: () => Promise<PublicAuditConsentUiCaptureV1>;
  signal: AbortSignal;
}): Promise<PublicAuditConsentRejectionActionResultV1> {
  const result = await executePublicAuditConsentControlActionV1({
    ...options,
    allowedIntents: ["reject_all", "reject_optional"],
  });
  if (result.status === "applied") return { status: "applied", phase: "rejected", causeCode: null };
  if (result.status === "uncertain") return { ...result, phase: "before_consent" };
  return { ...result, phase: "before_consent" };
}
