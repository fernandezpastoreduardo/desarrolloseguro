import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import {
  executePublicAuditConsentControlActionV1,
  type PublicAuditConsentControlActionCauseV1,
  type PublicAuditConsentControlPageV1,
} from "./public-audit-consent-control-action-v1.js";

export type PublicAuditConsentWithdrawalSelectionV1 = {
  intent: "withdraw" | "reject_all";
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

export type PublicAuditConsentWithdrawalActionResultV1 =
  | { status: "applied"; causeCode: null }
  | { status: "not_applied"; causeCode: Exclude<PublicAuditConsentControlActionCauseV1, "consent_action_outcome_uncertain"> }
  | { status: "uncertain"; causeCode: "consent_action_outcome_uncertain" };

/** Applies one exact, snapshot-bound withdrawal click; it does not assert persistence. */
export async function executePublicAuditConsentWithdrawalActionV1(options: {
  page: PublicAuditConsentControlPageV1;
  currentCapture: PublicAuditConsentUiCaptureV1;
  selection: PublicAuditConsentWithdrawalSelectionV1;
  captureCurrent: () => Promise<PublicAuditConsentUiCaptureV1>;
  signal: AbortSignal;
}): Promise<PublicAuditConsentWithdrawalActionResultV1> {
  const result = await executePublicAuditConsentControlActionV1({
    ...options,
    allowedIntents: ["withdraw", "reject_all"],
    expectedPhase: "accepted",
  });
  return result.status === "applied" ? { status: "applied", causeCode: null } : result;
}
