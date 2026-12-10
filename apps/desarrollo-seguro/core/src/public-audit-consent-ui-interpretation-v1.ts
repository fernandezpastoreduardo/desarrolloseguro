export const PUBLIC_AUDIT_CONSENT_UI_INTERPRETATION_VERSION_V1 =
  "public-audit-consent-ui-interpretation-v1" as const;

const BANNER_PRESENCE = ["visible", "not_visible", "indeterminate"] as const;
const CERTAINTY = ["confirmed", "candidate", "uncertain"] as const;
const INTENTS = ["reject_optional", "reject_all", "accept_all", "manage_preferences", "withdraw", "close"] as const;
const ACTIONABLE_ROLES = ["button", "link", "checkbox", "switch"] as const;
const MAX_CONTROLS = 16;
const MAX_LABEL_BYTES = 128;

export type PublicAuditConsentUiControlInterpretationV1 = {
  intent: (typeof INTENTS)[number];
  role: (typeof ACTIONABLE_ROLES)[number];
  label: string;
  nodeIndex: number;
  certainty: (typeof CERTAINTY)[number];
};

export type PublicAuditConsentUiInterpretationV1 = {
  policyVersion: typeof PUBLIC_AUDIT_CONSENT_UI_INTERPRETATION_VERSION_V1;
  bannerPresence: (typeof BANNER_PRESENCE)[number];
  certainty: (typeof CERTAINTY)[number];
  controls: PublicAuditConsentUiControlInterpretationV1[];
};

/** Parses the model's consent interpretation and binds proposed controls to captured nodes. */
export function parsePublicAuditConsentUiInterpretationV1(
  input: unknown,
  captureInput: unknown,
): PublicAuditConsentUiInterpretationV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["policyVersion", "bannerPresence", "certainty", "controls"]) ||
        input.policyVersion !== PUBLIC_AUDIT_CONSENT_UI_INTERPRETATION_VERSION_V1 ||
        !isOneOf(BANNER_PRESENCE, input.bannerPresence) || !isOneOf(CERTAINTY, input.certainty) ||
        !Array.isArray(input.controls) || input.controls.length > MAX_CONTROLS) invalid();
    const nodes = readNodes(captureInput);
    const controls = input.controls.map((control) => parseControl(control, nodes));
    validateNoDuplicateIntentAndNode(controls);
    return {
      policyVersion: PUBLIC_AUDIT_CONSENT_UI_INTERPRETATION_VERSION_V1,
      bannerPresence: input.bannerPresence,
      certainty: input.certainty,
      controls,
    };
  } catch {
    invalid();
  }
}

type CapturedNode = { role: string; text: string };

function readNodes(value: unknown): CapturedNode[] {
  if (!isRecord(value) || value.phase !== "before_consent" && value.phase !== "accepted" ||
      !Array.isArray(value.nodes) || value.nodes.length > 256) invalid();
  return value.nodes.map((node) => {
    if (!isRecord(node) || typeof node.role !== "string" || typeof node.text !== "string") invalid();
    return { role: node.role, text: node.text };
  });
}

function parseControl(value: unknown, nodes: readonly CapturedNode[]): PublicAuditConsentUiControlInterpretationV1 {
  if (!isRecord(value) || !hasExactKeys(value, ["intent", "role", "label", "nodeIndex", "certainty"]) ||
      !isOneOf(INTENTS, value.intent) || !isOneOf(ACTIONABLE_ROLES, value.role) ||
      typeof value.label !== "string" || !value.label.trim() ||
      new TextEncoder().encode(value.label).length > MAX_LABEL_BYTES ||
      !Number.isSafeInteger(value.nodeIndex) || typeof value.nodeIndex !== "number" ||
      value.nodeIndex < 0 || value.nodeIndex >= nodes.length || !isOneOf(CERTAINTY, value.certainty)) invalid();
  const node = nodes[value.nodeIndex];
  if (!node || !isOneOf(ACTIONABLE_ROLES, node.role) || node.role !== value.role || node.text !== value.label) invalid();
  return {
    intent: value.intent,
    role: value.role,
    label: value.label,
    nodeIndex: value.nodeIndex,
    certainty: value.certainty,
  };
}

function validateNoDuplicateIntentAndNode(controls: readonly PublicAuditConsentUiControlInterpretationV1[]): void {
  const seen = new Set<number>();
  for (const control of controls) {
    if (seen.has(control.nodeIndex)) invalid();
    seen.add(control.nodeIndex);
  }
}

function hasExactKeys(record: Record<string, unknown>, required: readonly string[]): boolean {
  const keys = Object.keys(record);
  return keys.length === required.length && required.every((key) => Object.hasOwn(record, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value as T[number]);
}

function invalid(): never {
  throw new Error("public_audit_consent_ui_interpretation_invalid");
}
