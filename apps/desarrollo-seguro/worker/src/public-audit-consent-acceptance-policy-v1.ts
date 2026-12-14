import { parsePublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";

export type PublicAuditConsentAcceptanceAuthorizationV1 =
  | { status: "authorized"; selection: PublicAuditConsentAcceptanceSelectionV1 }
  | { status: "not_authorized"; causeCode: PublicAuditConsentAcceptanceCauseV1 };

export type PublicAuditConsentAcceptanceSelectionV1 = {
  intent: "accept_all";
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

export type PublicAuditConsentAcceptanceCauseV1 =
  | "consent_interpretation_invalid"
  | "consent_banner_not_confirmed"
  | "consent_acceptance_not_proposed"
  | "consent_acceptance_ambiguous"
  | "consent_acceptance_not_confirmed"
  | "consent_acceptance_control_not_actionable";

/** Authorizes only one confirmed accept-all node bound to the exact capture. */
export function authorizePublicAuditConsentAcceptanceV1(
  interpretationInput: unknown,
  captureInput: unknown,
): PublicAuditConsentAcceptanceAuthorizationV1 {
  let interpretation;
  try {
    interpretation = parsePublicAuditConsentUiInterpretationV1(interpretationInput, captureInput);
  } catch {
    return { status: "not_authorized", causeCode: "consent_interpretation_invalid" };
  }

  if (interpretation.bannerPresence !== "visible" || interpretation.certainty !== "confirmed") {
    return { status: "not_authorized", causeCode: "consent_banner_not_confirmed" };
  }

  const acceptances = interpretation.controls.filter(({ intent }) => intent === "accept_all");
  if (acceptances.length === 0) return { status: "not_authorized", causeCode: "consent_acceptance_not_proposed" };
  if (acceptances.length !== 1) return { status: "not_authorized", causeCode: "consent_acceptance_ambiguous" };

  const [control] = acceptances;
  if (!control || control.certainty !== "confirmed") {
    return { status: "not_authorized", causeCode: "consent_acceptance_not_confirmed" };
  }
  if (control.role !== "button" && control.role !== "link") {
    return { status: "not_authorized", causeCode: "consent_acceptance_control_not_actionable" };
  }

  return {
    status: "authorized",
    selection: {
      intent: "accept_all",
      role: control.role,
      label: control.label,
      nodeIndex: control.nodeIndex,
    },
  };
}
