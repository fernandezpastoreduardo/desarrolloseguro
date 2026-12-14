import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import {
  executePublicAuditConsentControlActionV1,
  type PublicAuditConsentControlActionCauseV1,
  type PublicAuditConsentControlPageV1,
} from "./public-audit-consent-control-action-v1.js";

export type PublicAuditConsentAcceptanceSelectionV1 = {
  intent: "accept_all";
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

export type PublicAuditConsentAcceptanceActionResultV1 =
  | { status: "applied"; phase: "accepted"; causeCode: null }
  | { status: "not_applied"; phase: "before_consent"; causeCode: Exclude<PublicAuditConsentControlActionCauseV1, "consent_action_outcome_uncertain"> }
  | { status: "uncertain"; phase: "before_consent"; causeCode: "consent_action_outcome_uncertain" };

/** Executes one exact accept-all control; `applied` describes the click, not persisted consent. */
export async function executePublicAuditConsentAcceptanceActionV1(options: {
  page: PublicAuditConsentControlPageV1;
  currentCapture: PublicAuditConsentUiCaptureV1;
  selection: PublicAuditConsentAcceptanceSelectionV1;
  captureCurrent: () => Promise<PublicAuditConsentUiCaptureV1>;
  signal: AbortSignal;
}): Promise<PublicAuditConsentAcceptanceActionResultV1> {
  const result = await executePublicAuditConsentControlActionV1({
    ...options,
    allowedIntents: ["accept_all"],
  });
  if (result.status === "applied") return { status: "applied", phase: "accepted", causeCode: null };
  return { ...result, phase: "before_consent" };
}
