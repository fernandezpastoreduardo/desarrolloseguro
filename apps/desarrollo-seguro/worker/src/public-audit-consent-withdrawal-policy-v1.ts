import { parsePublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";

export type PublicAuditConsentWithdrawalAuthorizationV1 =
  | { status: "authorized"; selection: PublicAuditConsentWithdrawalSelectionV1 }
  | { status: "not_authorized"; causeCode: PublicAuditConsentWithdrawalCauseV1 };

export type PublicAuditConsentWithdrawalSelectionV1 = {
  intent: "withdraw" | "reject_all";
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

export type PublicAuditConsentWithdrawalCauseV1 =
  | "consent_interpretation_invalid"
  | "consent_capture_incomplete"
  | "consent_capture_not_accepted"
  | "consent_withdrawal_context_not_confirmed"
  | "consent_withdrawal_not_proposed"
  | "consent_withdrawal_ambiguous"
  | "consent_withdrawal_not_confirmed"
  | "consent_withdrawal_control_not_actionable";

const WITHDRAWAL_INTENTS = new Set(["withdraw", "reject_all"]);

/** Authorizes one confirmed, exact-node withdrawal intent on a complete accepted capture. */
export function authorizePublicAuditConsentWithdrawalV1(
  interpretationInput: unknown,
  captureInput: unknown,
): PublicAuditConsentWithdrawalAuthorizationV1 {
  if (!isRecord(captureInput) || captureInput.status !== "complete") {
    return { status: "not_authorized", causeCode: "consent_capture_incomplete" };
  }
  if (captureInput.phase !== "accepted") {
    return { status: "not_authorized", causeCode: "consent_capture_not_accepted" };
  }

  let interpretation;
  try {
    interpretation = parsePublicAuditConsentUiInterpretationV1(interpretationInput, captureInput);
  } catch {
    return { status: "not_authorized", causeCode: "consent_interpretation_invalid" };
  }
  if (interpretation.certainty !== "confirmed") {
    return { status: "not_authorized", causeCode: "consent_withdrawal_context_not_confirmed" };
  }

  const withdrawals = interpretation.controls.filter(({ intent }) => WITHDRAWAL_INTENTS.has(intent));
  if (withdrawals.length === 0) {
    return { status: "not_authorized", causeCode: "consent_withdrawal_not_proposed" };
  }
  if (withdrawals.length !== 1) {
    return { status: "not_authorized", causeCode: "consent_withdrawal_ambiguous" };
  }

  const [control] = withdrawals;
  if (!control || control.certainty !== "confirmed") {
    return { status: "not_authorized", causeCode: "consent_withdrawal_not_confirmed" };
  }
  if (control.role !== "button" && control.role !== "link") {
    return { status: "not_authorized", causeCode: "consent_withdrawal_control_not_actionable" };
  }

  return {
    status: "authorized",
    selection: {
      intent: control.intent as "withdraw" | "reject_all",
      role: control.role,
      label: control.label,
      nodeIndex: control.nodeIndex,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
