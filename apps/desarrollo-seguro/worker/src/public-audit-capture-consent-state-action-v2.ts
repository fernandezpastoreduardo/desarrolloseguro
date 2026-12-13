import type { PublicAuditCaptureConsentRejectDecisionV2 } from "./public-audit-capture-consent-reject-action-v2.js";
import type { PublicAuditCaptureConsentRejectActionResultV2 } from "./public-audit-capture-consent-reject-action-v2.js";
import type { PublicAuditCaptureUntrustedConsentPromptV1 } from "./public-audit-capture-executor-host-v2.js";

export type PublicAuditCaptureConsentStateIntentV2 = "accept_all" | "withdraw";
export type PublicAuditCaptureConsentStateClickResultV2 =
  | "applied" | "not_actionable" | "stale" | "semantic_mismatch" | "uncertain";

const CHECKPOINT_BY_INTENT = { accept_all: 2, withdraw: 4 } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const CONTROL_REF = /^[A-Za-z0-9._:-]{1,32}$/u;

/** Authorizes one accept or withdrawal click against its exact consent checkpoint. */
export async function authorizePublicAuditConsentStateActionV2(input: {
  checkpointIndex: 2 | 4;
  prompt: PublicAuditCaptureUntrustedConsentPromptV1;
  decision: PublicAuditCaptureConsentRejectDecisionV2;
  signal: AbortSignal;
  deadlineAt: number;
  now(): number;
  revalidateAndClick(input: {
    controlRef: string;
    role: "button" | "link";
    name: string;
    expectedIntent: PublicAuditCaptureConsentStateIntentV2;
    signal: AbortSignal;
    deadlineAt: number;
  }): Promise<PublicAuditCaptureConsentStateClickResultV2>;
}): Promise<PublicAuditCaptureConsentRejectActionResultV2> {
  if (input.signal.aborted) return notApplied("consent_action_cancelled");
  let currentTime: number;
  try { currentTime = input.now(); } catch { currentTime = Number.NaN; }
  if (!Number.isFinite(input.deadlineAt) || !Number.isFinite(currentTime) || currentTime >= input.deadlineAt) {
    return notApplied("consent_action_timeout");
  }
  if (!isIntent(input.prompt?.requiredIntent) || input.checkpointIndex !== CHECKPOINT_BY_INTENT[input.prompt.requiredIntent] ||
      !isPrompt(input.prompt) || !isDecision(input.decision) || input.prompt.requiredIntent !== input.decision.intent ||
      input.prompt.promptId !== input.decision.promptId || input.prompt.imageAvailable !== true ||
      input.decision.bannerStatus !== "confirmed" || input.decision.certainty !== "confirmed" ||
      input.decision.controlRef === null) return notApplied("consent_decision_invalid");

  const intent = input.prompt.requiredIntent;
  const matchingIntentControls = input.prompt.controls.filter(({ name }) => hasExpectedIntent(name, intent));
  if (matchingIntentControls.length !== 1 || matchingIntentControls[0]?.controlRef !== input.decision.controlRef) {
    return notApplied("consent_decision_invalid");
  }
  const matching = input.prompt.controls.filter(({ controlRef }) => controlRef === input.decision.controlRef);
  if (matching.length !== 1) return notApplied("consent_control_stale");
  const control = matching[0]!;
  if ((control.role !== "button" && control.role !== "link") || !control.visible || !control.enabled) {
    return notApplied("consent_control_not_actionable");
  }
  if (input.signal.aborted) return notApplied("consent_action_cancelled");
  try {
    if (input.now() >= input.deadlineAt) return notApplied("consent_action_timeout");
  } catch {
    return notApplied("consent_action_timeout");
  }

  let outcome: PublicAuditCaptureConsentStateClickResultV2;
  try {
    outcome = await input.revalidateAndClick({
      controlRef: control.controlRef,
      role: control.role,
      name: control.name,
      expectedIntent: intent,
      signal: input.signal,
      deadlineAt: input.deadlineAt,
    });
  } catch {
    return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
  }
  let actionCompletedAfterDeadline = true;
  try { actionCompletedAfterDeadline = input.now() >= input.deadlineAt; } catch { /* An unknown completion time is uncertain. */ }
  if (input.signal.aborted || actionCompletedAfterDeadline) {
    return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
  }
  if (outcome === "applied") return { status: "applied" };
  if (outcome === "not_actionable") return notApplied("consent_control_not_actionable");
  if (outcome === "stale") return notApplied("consent_control_stale");
  if (outcome === "semantic_mismatch") return notApplied("consent_decision_invalid");
  return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
}

function isPrompt(input: unknown): input is PublicAuditCaptureUntrustedConsentPromptV1 {
  if (!isRecord(input) || !exactKeys(input, ["schemaVersion", "promptId", "requiredIntent", "imageAvailable", "width", "height", "controls"]) ||
      input.schemaVersion !== "public-audit-consent-prompt-v1" || !UUID.test(String(input.promptId)) ||
      !isIntent(input.requiredIntent) || typeof input.imageAvailable !== "boolean" ||
      !isDimension(input.width) || !isDimension(input.height) || !Array.isArray(input.controls) || input.controls.length > 16) return false;
  const references = new Set<string>();
  let nameBytes = 0;
  for (const control of input.controls) {
    if (!isRecord(control) || !exactKeys(control, ["controlRef", "role", "name", "visible", "enabled"]) ||
        typeof control.controlRef !== "string" || !CONTROL_REF.test(control.controlRef) || references.has(control.controlRef) ||
        !["button", "link", "checkbox", "switch", "radio"].includes(String(control.role)) ||
        typeof control.name !== "string" || control.name.length === 0 || control.name.trim() !== control.name ||
        hasControlCharacter(control.name) || /\s{2,}/u.test(control.name) || Buffer.byteLength(control.name, "utf8") > 128 ||
        control.visible !== true || typeof control.enabled !== "boolean") return false;
    references.add(control.controlRef);
    nameBytes += Buffer.byteLength(control.name, "utf8");
  }
  return nameBytes <= 2_048;
}

function isDecision(input: unknown): input is PublicAuditCaptureConsentRejectDecisionV2 {
  return isRecord(input) && exactKeys(input, ["promptId", "bannerStatus", "intent", "certainty", "controlRef"]) &&
    typeof input.promptId === "string" && UUID.test(input.promptId) &&
    ["confirmed", "not_found", "ambiguous"].includes(String(input.bannerStatus)) &&
    ["reject_all", "reject_optional", "accept_all", "withdraw", "none"].includes(String(input.intent)) &&
    ["confirmed", "uncertain"].includes(String(input.certainty)) &&
    (input.controlRef === null || typeof input.controlRef === "string" && CONTROL_REF.test(input.controlRef));
}

function hasExpectedIntent(name: string, intent: PublicAuditCaptureConsentStateIntentV2): boolean {
  const normalized = name.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase().trim().replace(/\s+/gu, " ");
  if (intent === "accept_all") {
    return /^(?:(?:i |we )?(?:accept|allow|agree(?: to)?|consent to) (?:all(?: cookies)?|everything|cookies)|(?:aceptar|permitir) (?:todas? las? cookies|todas?|todo))$/u.test(normalized);
  }
  return /^(?:(?:withdraw|revoke|retract) (?:my )?(?:cookie )?consent|(?:retirar|revocar) (?:mi )?consentimiento|(?:reject|decline|refuse|deny|rechazar|denegar) (?:all(?: cookies)?|everything|todas? las? cookies|todas?|todo))$/u.test(normalized);
}

function isIntent(value: unknown): value is PublicAuditCaptureConsentStateIntentV2 {
  return value === "accept_all" || value === "withdraw";
}

function isDimension(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 4_096;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0)!;
    return code <= 0x1f || code === 0x7f;
  });
}

function notApplied(causeCode: Extract<PublicAuditCaptureConsentRejectActionResultV2, { status: "not_applied" }> ["causeCode"]): PublicAuditCaptureConsentRejectActionResultV2 {
  return { status: "not_applied", causeCode };
}
