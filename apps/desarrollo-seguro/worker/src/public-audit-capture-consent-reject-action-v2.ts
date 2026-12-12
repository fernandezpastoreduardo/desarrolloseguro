import type { PublicAuditCaptureUntrustedConsentPromptV1 } from "./public-audit-capture-executor-host-v2.js";

export type PublicAuditCaptureConsentRejectDecisionV2 = {
  promptId: string;
  bannerStatus: "confirmed" | "not_found" | "ambiguous";
  intent: "reject_all" | "reject_optional" | "accept_all" | "withdraw" | "none";
  certainty: "confirmed" | "uncertain";
  controlRef: string | null;
};

export type PublicAuditCaptureConsentRejectActionResultV2 =
  | { status: "applied" }
  | { status: "not_applied"; causeCode: "consent_decision_invalid" | "consent_control_stale" | "consent_control_not_actionable" | "consent_action_cancelled" | "consent_action_timeout" }
  | { status: "uncertain"; causeCode: "consent_action_outcome_uncertain" };

type ClickResult = "applied" | "not_actionable" | "stale" | "semantic_mismatch" | "uncertain";

/** Authorizes one executor-owned, exact accessible-control revalidation and click. */
export async function authorizePublicAuditConsentRejectActionV2(input: {
  checkpointIndex: number;
  prompt: PublicAuditCaptureUntrustedConsentPromptV1;
  decision: PublicAuditCaptureConsentRejectDecisionV2;
  signal: AbortSignal;
  deadlineAt: number;
  now(): number;
  revalidateAndClick(input: {
    controlRef: string;
    role: "button" | "link";
    name: string;
    expectedIntent: "reject_all" | "reject_optional";
    signal: AbortSignal;
    deadlineAt: number;
  }): Promise<ClickResult>;
}): Promise<PublicAuditCaptureConsentRejectActionResultV2> {
  if (input.signal.aborted) return notApplied("consent_action_cancelled");
  if (!Number.isFinite(input.deadlineAt) || !Number.isFinite(input.now()) || input.now() >= input.deadlineAt) {
    return notApplied("consent_action_timeout");
  }
  if (!isRejectPrompt(input.prompt) || input.checkpointIndex !== 0 || !isDecision(input.decision) ||
      input.prompt.imageAvailable !== true ||
      input.prompt.requiredIntent !== input.decision.intent || input.decision.promptId !== input.prompt.promptId ||
      input.decision.bannerStatus !== "confirmed" || input.decision.certainty !== "confirmed" ||
      input.decision.controlRef === null) return notApplied("consent_decision_invalid");

  const matching = input.prompt.controls.filter(({ controlRef }) => controlRef === input.decision.controlRef);
  if (matching.length !== 1) return notApplied("consent_control_stale");
  const control = matching[0]!;
  if (!control.visible || !control.enabled || (control.role !== "button" && control.role !== "link")) {
    return notApplied("consent_control_not_actionable");
  }
  if (input.signal.aborted) return notApplied("consent_action_cancelled");
  if (input.now() >= input.deadlineAt) return notApplied("consent_action_timeout");

  let outcome: ClickResult;
  try {
    outcome = await input.revalidateAndClick({
      controlRef: control.controlRef,
      role: control.role,
      name: control.name,
      expectedIntent: input.decision.intent as "reject_all" | "reject_optional",
      signal: input.signal,
      deadlineAt: input.deadlineAt,
    });
  } catch {
    return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
  }
  if (input.signal.aborted) return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
  if (input.now() >= input.deadlineAt) return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
  if (outcome === "applied") return { status: "applied" };
  if (outcome === "not_actionable") return notApplied("consent_control_not_actionable");
  if (outcome === "stale") return notApplied("consent_control_stale");
  if (outcome === "semantic_mismatch") return notApplied("consent_decision_invalid");
  return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
}

function isRejectPrompt(input: unknown): input is PublicAuditCaptureUntrustedConsentPromptV1 {
  if (!isRecord(input) || !exactKeys(input, ["schemaVersion", "promptId", "requiredIntent", "imageAvailable", "width", "height", "controls"]) ||
      input.schemaVersion !== "public-audit-consent-prompt-v1" ||
      input.imageAvailable !== true ||
      !isUuid(input.promptId) || !["reject_all", "reject_optional"].includes(String(input.requiredIntent)) ||
      typeof input.width !== "number" || !Number.isSafeInteger(input.width) || input.width < 1 || input.width > 4_096 ||
      typeof input.height !== "number" || !Number.isSafeInteger(input.height) || input.height < 1 || input.height > 4_096 ||
      !Array.isArray(input.controls) || input.controls.length > 16) return false;
  const seen = new Set<string>();
  let totalNameBytes = 0;
  for (const control of input.controls) {
    if (!isRecord(control) || !exactKeys(control, ["controlRef", "role", "name", "visible", "enabled"]) ||
        typeof control.controlRef !== "string" || !/^[A-Za-z0-9._:-]{1,32}$/u.test(control.controlRef) ||
        seen.has(control.controlRef) || !["button", "link", "checkbox", "switch", "radio"].includes(String(control.role)) ||
        typeof control.name !== "string" || control.name.length === 0 || control.name.trim() !== control.name ||
        hasControlCharacter(control.name) || /\s{2,}/u.test(control.name) ||
        Buffer.byteLength(control.name, "utf8") > 128 || control.visible !== true || typeof control.enabled !== "boolean") return false;
    seen.add(control.controlRef);
    totalNameBytes += Buffer.byteLength(control.name, "utf8");
  }
  return totalNameBytes <= 2_048;
}

function isDecision(input: unknown): input is PublicAuditCaptureConsentRejectDecisionV2 {
  return isRecord(input) && exactKeys(input, ["promptId", "bannerStatus", "intent", "certainty", "controlRef"]) &&
    isUuid(input.promptId) && ["confirmed", "not_found", "ambiguous"].includes(String(input.bannerStatus)) &&
    ["reject_all", "reject_optional", "accept_all", "withdraw", "none"].includes(String(input.intent)) &&
    ["confirmed", "uncertain"].includes(String(input.certainty)) &&
    (input.controlRef === null || typeof input.controlRef === "string" && /^[A-Za-z0-9._:-]{1,32}$/u.test(input.controlRef));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function notApplied(causeCode: Extract<PublicAuditCaptureConsentRejectActionResultV2, { status: "not_applied" }> ["causeCode"]): PublicAuditCaptureConsentRejectActionResultV2 {
  return { status: "not_applied", causeCode };
}
