import {
  parsePublicAuditConsentUiInterpretationV1,
} from "@desarrolloseguro/core";

export type PublicAuditConsentRejectionAuthorizationV1 =
  | { status: "authorized"; selection: PublicAuditConsentRejectionSelectionV1 }
  | { status: "not_authorized"; causeCode: PublicAuditConsentRejectionCauseV1 };

export type PublicAuditConsentRejectionSelectionV1 = {
  intent: "reject_all" | "reject_optional";
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

export type PublicAuditConsentRejectionCauseV1 =
  | "consent_interpretation_invalid"
  | "consent_banner_not_confirmed"
  | "consent_rejection_not_proposed"
  | "consent_rejection_ambiguous"
  | "consent_rejection_not_confirmed"
  | "consent_rejection_control_not_actionable";

const REJECTION_INTENTS = new Set(["reject_all", "reject_optional"]);

/** Applies deterministic policy to Luna's untrusted, snapshot-bound control interpretation. */
export function authorizePublicAuditConsentRejectionV1(
  interpretationInput: unknown,
  captureInput: unknown,
): PublicAuditConsentRejectionAuthorizationV1 {
  let interpretation;
  try {
    interpretation = parsePublicAuditConsentUiInterpretationV1(interpretationInput, captureInput);
  } catch {
    return { status: "not_authorized", causeCode: "consent_interpretation_invalid" };
  }

  if (interpretation.bannerPresence !== "visible" || interpretation.certainty !== "confirmed") {
    return { status: "not_authorized", causeCode: "consent_banner_not_confirmed" };
  }

  const rejections = interpretation.controls.filter(({ intent }) => REJECTION_INTENTS.has(intent));
  if (rejections.length === 0) return { status: "not_authorized", causeCode: "consent_rejection_not_proposed" };
  if (rejections.length !== 1) return { status: "not_authorized", causeCode: "consent_rejection_ambiguous" };

  const [control] = rejections;
  if (!control || control.certainty !== "confirmed") {
    return { status: "not_authorized", causeCode: "consent_rejection_not_confirmed" };
  }
  if (control.role !== "button" && control.role !== "link") {
    return { status: "not_authorized", causeCode: "consent_rejection_control_not_actionable" };
  }

  return {
    status: "authorized",
    selection: {
      intent: control.intent as "reject_all" | "reject_optional",
      role: control.role,
      label: control.label,
      nodeIndex: control.nodeIndex,
    },
  };
}
