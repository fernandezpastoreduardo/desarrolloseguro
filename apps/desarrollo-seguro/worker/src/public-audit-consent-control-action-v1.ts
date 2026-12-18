import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";

export type PublicAuditConsentControlActionCauseV1 =
  | "consent_action_cancelled"
  | "consent_action_input_invalid"
  | "consent_capture_unavailable"
  | "consent_control_stale"
  | "consent_control_not_actionable"
  | "consent_action_outcome_uncertain";

export type PublicAuditConsentControlSelectionV1 = {
  intent: string;
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

export type PublicAuditConsentControlActionResultV1 =
  | { status: "applied" }
  | { status: "not_applied"; causeCode: Exclude<PublicAuditConsentControlActionCauseV1, "consent_action_outcome_uncertain"> }
  | { status: "uncertain"; causeCode: "consent_action_outcome_uncertain" };

type ConsentLocatorV1 = {
  count(): Promise<number>;
  isVisible(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  click(options: { timeout: number }): Promise<void>;
};

export type PublicAuditConsentControlPageV1 = {
  getByRole(role: "button" | "link", options: { name: string; exact: true }): ConsentLocatorV1;
};

const MAX_ACTION_TIMEOUT_MS = 5_000;

/** Revalidates one allowlisted consent control and performs one exact accessible click. */
export async function executePublicAuditConsentControlActionV1(options: {
  page: PublicAuditConsentControlPageV1;
  currentCapture: PublicAuditConsentUiCaptureV1;
  selection: PublicAuditConsentControlSelectionV1;
  allowedIntents: readonly string[];
  expectedPhase?: PublicAuditConsentUiCaptureV1["phase"];
  captureCurrent: () => Promise<PublicAuditConsentUiCaptureV1>;
  signal: AbortSignal;
}): Promise<PublicAuditConsentControlActionResultV1> {
  if (options.signal.aborted) return notApplied("consent_action_cancelled");
  const expectedPhase = options.expectedPhase ?? "before_consent";
  if (!isValidSelection(options.selection, options.allowedIntents) || options.currentCapture.phase !== expectedPhase ||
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
  // Una captura `complete` es la garantía de cobertura: la captura de pantalla es opcional (`includeScreenshot`)
  // y su presencia ya no se exige aquí. Para capturas V1 (con pantalla) `complete` implica pantalla, así que no cambia.
  if (latest.status !== "complete" || latest.phase !== expectedPhase ||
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
    if (options.signal.aborted) return uncertain();
    return { status: "applied" };
  } catch {
    return uncertain();
  }
}

function isValidSelection(
  value: PublicAuditConsentControlSelectionV1,
  allowedIntents: readonly string[],
): boolean {
  return allowedIntents.includes(value.intent) && (value.role === "button" || value.role === "link") &&
    typeof value.label === "string" && value.label.trim().length > 0 &&
    Number.isSafeInteger(value.nodeIndex) && value.nodeIndex >= 0;
}

function notApplied(
  causeCode: Exclude<PublicAuditConsentControlActionCauseV1, "consent_action_outcome_uncertain">,
): PublicAuditConsentControlActionResultV1 {
  return { status: "not_applied", causeCode };
}

function uncertain(): PublicAuditConsentControlActionResultV1 {
  return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
}
