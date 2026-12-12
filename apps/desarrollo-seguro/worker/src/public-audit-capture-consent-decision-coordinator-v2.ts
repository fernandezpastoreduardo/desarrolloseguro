import type { PublicAuditCaptureDockerExecutorBridgeV2 } from "./public-audit-capture-docker-executor-bridge-v2.js";
import type { PublicAuditCaptureUntrustedConsentPromptV1 } from "./public-audit-capture-executor-host-v2.js";
import type {
  PublicAuditLunaConsentDecisionOptionsV2,
  PublicAuditLunaConsentDecisionV2,
} from "./public-audit-luna-consent-decision-client-v2.js";

type ConsentDecision = Parameters<PublicAuditCaptureDockerExecutorBridgeV2["decideConsent"]>[0];
type ConsentBridgePort = Pick<PublicAuditCaptureDockerExecutorBridgeV2, "receiveNext" | "decideConsent" | "abort">;
type ConsentDecisionClientPort = {
  interpret(
    prompt: unknown,
    image: Uint8Array,
    options: PublicAuditLunaConsentDecisionOptionsV2,
  ): Promise<PublicAuditLunaConsentDecisionV2>;
};

export type PublicAuditCaptureConsentDecisionCoordinatorInputV2 = {
  bridge: ConsentBridgePort;
  prompt: PublicAuditCaptureUntrustedConsentPromptV1;
  client: ConsentDecisionClientPort;
  signal: AbortSignal;
  deadlineAt: number;
  now(): number;
};

export type PublicAuditCaptureConsentDecisionCoordinatorResultV2 =
  | { status: "decision_sent" }
  | { status: "no_action_sent"; causeCode: "image_unavailable" | "model_error" | "decision_unconfirmed" };

export type PublicAuditCaptureConsentDecisionCoordinatorErrorCodeV2 =
  | "capture_protocol_failed" | "capture_cancelled" | "capture_timeout" | "capture_cleanup_failed";

export class PublicAuditCaptureConsentDecisionCoordinatorErrorV2 extends Error {
  constructor(readonly code: PublicAuditCaptureConsentDecisionCoordinatorErrorCodeV2) {
    super(code);
    this.name = "PublicAuditCaptureConsentDecisionCoordinatorErrorV2";
  }
}

/** Pairs one host-validated prompt/image exchange with one Luna request and one closed decision. */
export async function coordinatePublicAuditCaptureConsentDecisionV2(
  input: PublicAuditCaptureConsentDecisionCoordinatorInputV2,
): Promise<PublicAuditCaptureConsentDecisionCoordinatorResultV2> {
  let payload: Uint8Array | undefined;
  const bridge = isRecord(input) && isRecord(input.bridge) &&
    typeof input.bridge.abort === "function" ? input.bridge as unknown as ConsentBridgePort : undefined;
  try {
    if (!isInput(input)) throw new PublicAuditCaptureConsentDecisionCoordinatorErrorV2("capture_protocol_failed");
    const prompt = validatePrompt(input.prompt);
    if (!prompt) throw new PublicAuditCaptureConsentDecisionCoordinatorErrorV2("capture_protocol_failed");
    assertActive(input);

    if (!prompt.imageAvailable) {
      await input.bridge.decideConsent(noAction(prompt.promptId));
      return { status: "no_action_sent", causeCode: "image_unavailable" };
    }

    const event = await input.bridge.receiveNext();
    if (event.kind === "consent_image" && event.payload instanceof Uint8Array) payload = event.payload;
    assertActive(input);
    if (event.kind !== "consent_image" || event.promptId !== prompt.promptId ||
        !(event.payload instanceof Uint8Array) || event.payload.byteLength === 0) {
      throw new PublicAuditCaptureConsentDecisionCoordinatorErrorV2("capture_protocol_failed");
    }
    payload = event.payload;
    let decision: ConsentDecision;
    let noActionCause: "model_error" | "decision_unconfirmed" | null = null;
    try {
      const output = await input.client.interpret(prompt, payload, {
        signal: input.signal, deadlineAt: input.deadlineAt, now: input.now,
      });
      assertActive(input);
      const validation = validateDecision(output, prompt);
      decision = validation.status === "confirmed" ? validation.decision : noAction(prompt.promptId);
      if (validation.status === "invalid") noActionCause = "model_error";
      else if (validation.status === "unconfirmed") noActionCause = "decision_unconfirmed";
    } catch {
      assertActive(input);
      decision = noAction(prompt.promptId);
      noActionCause = "model_error";
    }

    // The bridge transfers exclusive ownership of this decoder buffer to the caller.
    payload.fill(0);
    payload = undefined;
    await input.bridge.decideConsent(decision);
    return noActionCause
      ? { status: "no_action_sent", causeCode: noActionCause }
      : { status: "decision_sent" };
  } catch (error) {
    const code = errorCode(error, isInput(input) ? input : undefined);
    if (bridge) {
      try { await bridge.abort(abortCodeFor(code)); }
      catch { throw new PublicAuditCaptureConsentDecisionCoordinatorErrorV2("capture_cleanup_failed"); }
    }
    throw new PublicAuditCaptureConsentDecisionCoordinatorErrorV2(code);
  } finally {
    // Also erase correlated-but-invalid image events and every failed Luna path.
    payload?.fill(0);
  }
}

type DecisionValidation =
  | { status: "confirmed"; decision: ConsentDecision }
  | { status: "unconfirmed" }
  | { status: "invalid" };

function validateDecision(output: unknown, prompt: PublicAuditCaptureUntrustedConsentPromptV1): DecisionValidation {
  if (!isRecord(output) || !exactKeys(output, ["promptId", "bannerStatus", "intent", "certainty", "controlRef"]) ||
      output.promptId !== prompt.promptId ||
      !["confirmed", "not_found", "ambiguous"].includes(String(output.bannerStatus)) ||
      !["reject_all", "reject_optional", "accept_all", "withdraw", "none"].includes(String(output.intent)) ||
      !["confirmed", "uncertain"].includes(String(output.certainty)) ||
      !(output.controlRef === null || typeof output.controlRef === "string" && /^[A-Za-z0-9._:-]{1,32}$/u.test(output.controlRef))) {
    return { status: "invalid" };
  }
  if (output.bannerStatus === "not_found" || output.bannerStatus === "ambiguous" ||
      output.certainty !== "confirmed" || output.intent !== prompt.requiredIntent || output.controlRef === null) {
    return { status: "unconfirmed" };
  }
  const matching = prompt.controls.filter(({ controlRef, enabled, role }) =>
    controlRef === output.controlRef && enabled && (role === "button" || role === "link"));
  if (matching.length !== 1) return { status: "unconfirmed" };
  return { status: "confirmed", decision: {
      promptId: prompt.promptId,
      bannerStatus: "confirmed",
      intent: prompt.requiredIntent,
      certainty: "confirmed",
      controlRef: output.controlRef,
    } };
}

function validatePrompt(input: unknown): PublicAuditCaptureUntrustedConsentPromptV1 | null {
  if (!isRecord(input) || !exactKeys(input, ["schemaVersion", "promptId", "requiredIntent", "imageAvailable", "width", "height", "controls"]) ||
      input.schemaVersion !== "public-audit-consent-prompt-v1" || !isUuid(input.promptId) ||
      !["reject_all", "reject_optional"].includes(String(input.requiredIntent)) ||
      typeof input.imageAvailable !== "boolean" || !isDimension(input.width) || !isDimension(input.height) ||
      !Array.isArray(input.controls) || input.controls.length > 16) return null;
  const controls: PublicAuditCaptureUntrustedConsentPromptV1["controls"][number][] = [];
  const refs = new Set<string>();
  let namesBytes = 0;
  for (const control of input.controls) {
    if (!isRecord(control) || !exactKeys(control, ["controlRef", "role", "name", "visible", "enabled"]) ||
        typeof control.controlRef !== "string" || !/^[A-Za-z0-9._:-]{1,32}$/u.test(control.controlRef) ||
        refs.has(control.controlRef) || !["button", "link", "checkbox", "switch", "radio"].includes(String(control.role)) ||
        typeof control.name !== "string" || control.name.length === 0 || control.visible !== true ||
        typeof control.enabled !== "boolean" || control.name !== control.name.trim().replace(/\s+/gu, " ") ||
        control.name.normalize("NFC") !== control.name || hasControlCharacter(control.name) ||
        Buffer.byteLength(control.name, "utf8") > 128) return null;
    namesBytes += Buffer.byteLength(control.name, "utf8");
    if (namesBytes > 2_048) return null;
    refs.add(control.controlRef);
    controls.push({
      controlRef: control.controlRef,
      role: control.role as PublicAuditCaptureUntrustedConsentPromptV1["controls"][number]["role"],
      name: control.name,
      visible: true,
      enabled: control.enabled,
    });
  }
  return {
    schemaVersion: "public-audit-consent-prompt-v1",
    promptId: input.promptId,
    requiredIntent: input.requiredIntent as PublicAuditCaptureUntrustedConsentPromptV1["requiredIntent"],
    imageAvailable: input.imageAvailable,
    width: input.width,
    height: input.height,
    controls,
  };
}

function isInput(input: unknown): input is PublicAuditCaptureConsentDecisionCoordinatorInputV2 {
  return isRecord(input) && exactKeys(input, ["bridge", "prompt", "client", "signal", "deadlineAt", "now"]) &&
    isRecord(input.bridge) && typeof input.bridge.receiveNext === "function" &&
    typeof input.bridge.decideConsent === "function" && typeof input.bridge.abort === "function" &&
    isRecord(input.client) && typeof input.client.interpret === "function" && isAbortSignal(input.signal) &&
    Number.isFinite(input.deadlineAt) && typeof input.now === "function";
}

function assertActive(input: PublicAuditCaptureConsentDecisionCoordinatorInputV2): void {
  if (input.signal.aborted) throw new PublicAuditCaptureConsentDecisionCoordinatorErrorV2("capture_cancelled");
  let now: number;
  try { now = input.now(); } catch { now = Number.NaN; }
  if (!Number.isFinite(now)) throw new PublicAuditCaptureConsentDecisionCoordinatorErrorV2("capture_protocol_failed");
  if (now >= input.deadlineAt) throw new PublicAuditCaptureConsentDecisionCoordinatorErrorV2("capture_timeout");
}

function errorCode(error: unknown, input: PublicAuditCaptureConsentDecisionCoordinatorInputV2 | undefined): PublicAuditCaptureConsentDecisionCoordinatorErrorCodeV2 {
  if (error instanceof PublicAuditCaptureConsentDecisionCoordinatorErrorV2) return error.code;
  if (!input) return "capture_protocol_failed";
  if (input.signal.aborted) return "capture_cancelled";
  let now: number;
  try { now = input.now(); } catch { now = Number.POSITIVE_INFINITY; }
  return now >= input.deadlineAt ? "capture_timeout" : "capture_protocol_failed";
}

function abortCodeFor(code: PublicAuditCaptureConsentDecisionCoordinatorErrorCodeV2):
  "capture_protocol_failed" | "capture_timeout" | "capture_observation_incomplete" {
  if (code === "capture_timeout") return "capture_timeout";
  if (code === "capture_cancelled") return "capture_observation_incomplete";
  return "capture_protocol_failed";
}

function noAction(promptId: string): ConsentDecision {
  return { promptId, bannerStatus: "ambiguous", intent: "none", certainty: "uncertain", controlRef: null };
}

function isDimension(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 4_096;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return isRecord(value) && typeof value.aborted === "boolean" &&
    typeof value.addEventListener === "function" && typeof value.removeEventListener === "function";
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (code <= 0x1f || code >= 0x7f && code <= 0x9f) return true;
  }
  return false;
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
