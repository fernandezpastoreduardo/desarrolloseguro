import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditCaptureSessionRejectionSelectionV1 } from "./public-audit-capture-session-protocol-v1.js";

export type PublicAuditConsentRejectionActionResultV1 =
  | { status: "applied"; phase: "rejected"; causeCode: null }
  | { status: "not_applied"; phase: "before_consent"; causeCode: PublicAuditConsentRejectionActionCauseV1 }
  | { status: "uncertain"; phase: "before_consent"; causeCode: "consent_action_outcome_uncertain" };

export type PublicAuditConsentRejectionActionCauseV1 =
  | "consent_action_cancelled"
  | "consent_action_input_invalid"
  | "consent_capture_unavailable"
  | "consent_control_stale"
  | "consent_control_not_actionable";

type ConsentLocatorV1 = {
  count(): Promise<number>;
  isVisible(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  click(options: { timeout: number }): Promise<void>;
};

export type PublicAuditConsentRejectionPageV1 = {
  getByRole(
    role: "button" | "link",
    options: { name: string; exact: true },
  ): ConsentLocatorV1;
};

const MAX_ACTION_TIMEOUT_MS = 5_000;

/** Revalidates one allowlisted control in the same page before executing a single click. */
export async function executePublicAuditConsentRejectionActionV1(options: {
  page: PublicAuditConsentRejectionPageV1;
  currentCapture: PublicAuditConsentUiCaptureV1;
  selection: PublicAuditCaptureSessionRejectionSelectionV1;
  captureCurrent: () => Promise<PublicAuditConsentUiCaptureV1>;
  signal: AbortSignal;
}): Promise<PublicAuditConsentRejectionActionResultV1> {
  if (options.signal.aborted) return notApplied("consent_action_cancelled");
  if (!isValidSelection(options.selection) || options.currentCapture.phase !== "before_consent" ||
      options.currentCapture.status !== "complete") {
    return notApplied("consent_action_input_invalid");
  }
  const initialNode = options.currentCapture.nodes[options.selection.nodeIndex];
  if (!initialNode || initialNode.role !== options.selection.role || initialNode.text !== options.selection.label) {
    return notApplied("consent_control_stale");
  }

  let latest: PublicAuditConsentUiCaptureV1;
  try {
    latest = await options.captureCurrent();
  } catch {
    return notApplied("consent_capture_unavailable");
  }
  if (options.signal.aborted) return notApplied("consent_action_cancelled");
  const node = latest.nodes[options.selection.nodeIndex];
  if (latest.status !== "complete" || latest.phase !== "before_consent" || latest.screenshot === null ||
      !node || node.role !== options.selection.role || node.text !== options.selection.label ||
      node.states.disabled === true) {
    return notApplied("consent_control_stale");
  }

  try {
    const locator = options.page.getByRole(options.selection.role, { name: options.selection.label, exact: true });
    if (await locator.count() !== 1 || !await locator.isVisible() || !await locator.isEnabled()) {
      return notApplied("consent_control_not_actionable");
    }
    if (options.signal.aborted) return notApplied("consent_action_cancelled");
    await locator.click({ timeout: MAX_ACTION_TIMEOUT_MS });
    if (options.signal.aborted) return { status: "uncertain", phase: "before_consent", causeCode: "consent_action_outcome_uncertain" };
    return { status: "applied", phase: "rejected", causeCode: null };
  } catch {
    return { status: "uncertain", phase: "before_consent", causeCode: "consent_action_outcome_uncertain" };
  }
}

function isValidSelection(
  value: PublicAuditCaptureSessionRejectionSelectionV1,
): value is PublicAuditCaptureSessionRejectionSelectionV1 & { role: "button" | "link" } {
  return (value.intent === "reject_all" || value.intent === "reject_optional") &&
    (value.role === "button" || value.role === "link") &&
    typeof value.label === "string" && value.label.trim().length > 0 && value.nodeIndex >= 0;
}

function notApplied(causeCode: PublicAuditConsentRejectionActionCauseV1): PublicAuditConsentRejectionActionResultV1 {
  return { status: "not_applied", phase: "before_consent", causeCode };
}
