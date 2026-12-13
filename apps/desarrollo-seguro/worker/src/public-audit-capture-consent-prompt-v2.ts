export type PublicAuditCaptureConsentControlCandidateV2 = {
  role: string;
  name: string;
  visible: boolean;
  enabled: boolean;
};

export type PublicAuditCaptureConsentIntentV2 = "reject_all" | "reject_optional" | "accept_all" | "withdraw";

export type PublicAuditCaptureConsentPromptV2<I extends PublicAuditCaptureConsentIntentV2 = PublicAuditCaptureConsentIntentV2> = {
  schemaVersion: "public-audit-consent-prompt-v1";
  promptId: string;
  requiredIntent: I;
  imageAvailable: boolean;
  width: number;
  height: number;
  controls: readonly {
    controlRef: string;
    role: "button" | "link" | "checkbox" | "switch" | "radio";
    name: string;
    visible: true;
    enabled: boolean;
  }[];
};

export type PublicAuditCaptureConsentPromptResultV2<I extends PublicAuditCaptureConsentIntentV2 = PublicAuditCaptureConsentIntentV2> =
  | {
      status: "ready";
      prompt: PublicAuditCaptureConsentPromptV2<I>;
      /** Local executor-only lookup; the map itself is never part of the prompt. */
      resolveControl(controlRef: string): { role: string; name: string } | null;
    }
  | { status: "incomplete"; causeCode: "consent_prompt_candidate_limit" | "consent_prompt_control_limit" | "consent_prompt_name_limit" | "consent_prompt_bytes_limit" | "consent_prompt_control_character" | "consent_capture_unavailable" | "capture_budget_exceeded" };

const ALLOWED_ROLES = new Set(["button", "link", "checkbox", "switch", "radio"]);
const MAX_CANDIDATES = 256;
const MAX_CONTROLS = 16;
const MAX_NAME_BYTES = 128;
const MAX_TOTAL_NAME_BYTES = 2_048;
const MAX_DIMENSION = 4_096;
const MAX_RESERVATION_CHUNK_BYTES = 512 * 1024;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/iu;
const URL_OR_DOMAIN = /(?:https?:\/\/|www\.)[^\s]+|\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?/iu;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/u;
const PHONE = /(?:^|\D)\+?\d(?:[\d ().-]{6,}\d)(?:$|\D)/u;
const LONG_TOKEN = /\b[A-Z0-9_-]{32,}\b/iu;

/** Projects accessible controls to the exact bounded consent prompt schema. */
export function createPublicAuditCaptureConsentPromptV2<I extends PublicAuditCaptureConsentIntentV2>(input: {
  promptId: string;
  requiredIntent: I;
  width: number;
  height: number;
  candidates: readonly PublicAuditCaptureConsentControlCandidateV2[];
  reserve(byteLength: number): void;
}): PublicAuditCaptureConsentPromptResultV2<I> {
  validateInput(input);
  if (input.candidates.length > MAX_CANDIDATES) {
    return { status: "incomplete", causeCode: "consent_prompt_candidate_limit" };
  }
  for (const candidate of input.candidates) validateCandidate(candidate);
  if (input.candidates.some(({ visible, role, name }) => visible && ALLOWED_ROLES.has(role) && hasControlCharacter(name))) {
    return { status: "incomplete", causeCode: "consent_prompt_control_character" };
  }
  try {
    reserveProjection(input);
  } catch {
    return { status: "incomplete", causeCode: "capture_budget_exceeded" };
  }

  const controls: PublicAuditCaptureConsentPromptV2["controls"][number][] = [];
  const localControls = new Map<string, { role: string; name: string }>();
  let totalNameBytes = 0;
  for (const candidate of input.candidates) {
    if (!candidate.visible || !ALLOWED_ROLES.has(candidate.role)) continue;
    const name = normalizeName(candidate.name);
    if (name.length === 0) continue;
    if (containsSensitiveText(name)) continue;
    const nameBytes = Buffer.byteLength(name, "utf8");
    if (nameBytes > MAX_NAME_BYTES) {
      return { status: "incomplete", causeCode: "consent_prompt_name_limit" };
    }
    if (controls.length >= MAX_CONTROLS) {
      return { status: "incomplete", causeCode: "consent_prompt_control_limit" };
    }
    if (totalNameBytes + nameBytes > MAX_TOTAL_NAME_BYTES) {
      return { status: "incomplete", causeCode: "consent_prompt_bytes_limit" };
    }

    const controlRef = `c${controls.length + 1}`;
    const role = candidate.role as PublicAuditCaptureConsentPromptV2["controls"][number]["role"];
    controls.push({ controlRef, role, name, visible: true, enabled: candidate.enabled });
    localControls.set(controlRef, Object.freeze({ role, name }));
    totalNameBytes += nameBytes;
  }

  if (!controls.some(({ name, enabled }) => enabled && matchesPublicAuditConsentIntentV2(input.requiredIntent, name))) {
    return { status: "incomplete", causeCode: "consent_capture_unavailable" };
  }

  const prompt: PublicAuditCaptureConsentPromptV2<I> = Object.freeze({
    schemaVersion: "public-audit-consent-prompt-v1",
    promptId: input.promptId,
      requiredIntent: input.requiredIntent as I,
    imageAvailable: false,
    width: input.width,
    height: input.height,
    controls: Object.freeze(controls.map((control) => Object.freeze(control))),
  });
  return {
    status: "ready",
    prompt,
    resolveControl(controlRef) {
      if (typeof controlRef !== "string") return null;
      const control = localControls.get(controlRef);
      return control ?? null;
    },
  };
}

function validateInput(input: unknown): asserts input is {
  promptId: string;
  requiredIntent: PublicAuditCaptureConsentIntentV2;
  width: number;
  height: number;
  candidates: readonly PublicAuditCaptureConsentControlCandidateV2[];
  reserve(byteLength: number): void;
} {
  if (!isRecord(input) || !exactKeys(input, ["promptId", "requiredIntent", "width", "height", "candidates", "reserve"]) ||
      !isUuid(input.promptId) || !["reject_all", "reject_optional", "accept_all", "withdraw"].includes(String(input.requiredIntent)) ||
      typeof input.width !== "number" || !Number.isSafeInteger(input.width) || input.width < 1 || input.width > MAX_DIMENSION ||
      typeof input.height !== "number" || !Number.isSafeInteger(input.height) || input.height < 1 || input.height > MAX_DIMENSION ||
      !Array.isArray(input.candidates) || typeof input.reserve !== "function") fail();
}

export function matchesPublicAuditConsentIntentV2(intent: PublicAuditCaptureConsentIntentV2, name: string): boolean {
  const normalized = name.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase();
  if (intent === "reject_all") {
    return /\b(reject|decline|refuse|deny|rechaz\w*|deneg\w*)\b/u.test(normalized) &&
      !/\b(optional|opcional|non[- ]essential|no esencial)\b/u.test(normalized);
  }
  if (intent === "reject_optional") {
    const reject = /\b(reject|decline|refuse|deny|rechaz\w*|deneg\w*)\b/u.test(normalized);
    const optional = /\b(optional|opcional|non[- ]essential|no esencial)\b/u.test(normalized);
    const necessaryOnly = /\b(only|solo)\s+(necessary|essential|necesari\w*|esencial\w*)\b/u.test(normalized);
    return reject && optional || necessaryOnly;
  }
  if (intent === "accept_all") {
    return /\b(accept|allow|agree|acept\w*|permit\w*)\b/u.test(normalized) &&
      !/\b(optional|opcional|necessary|necesari\w*)\b/u.test(normalized);
  }
  return /\b(withdraw\w*|revoke\w*|retir\w*|revoc\w*)\b/u.test(normalized) ||
    /\bremove\b/u.test(normalized) && /\b(consent|consentimiento)\b/u.test(normalized) ||
    /\b(reject|decline|refuse|deny|rechaz\w*|deneg\w*)\b/u.test(normalized) &&
    /\b(all|everything|todas?|todos?|cookies?|consent|consentimiento)\b/u.test(normalized);
}

function validateCandidate(input: unknown): asserts input is PublicAuditCaptureConsentControlCandidateV2 {
  if (!isRecord(input) || !exactKeys(input, ["role", "name", "visible", "enabled"]) ||
      typeof input.role !== "string" || input.role.length > 32 || typeof input.name !== "string" ||
      Buffer.byteLength(input.name, "utf8") > 4_096 || typeof input.visible !== "boolean" ||
      typeof input.enabled !== "boolean") fail();
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/gu, " ");
}

function reserveProjection(input: {
  candidates: readonly PublicAuditCaptureConsentControlCandidateV2[];
  reserve(byteLength: number): void;
}): void {
  let bytes = 2_048 + input.candidates.length * 512;
  for (const candidate of input.candidates) {
    if (candidate.visible && ALLOWED_ROLES.has(candidate.role)) bytes += Buffer.byteLength(candidate.name, "utf8") * 2;
  }
  for (let offset = 0; offset < bytes; offset += MAX_RESERVATION_CHUNK_BYTES) {
    input.reserve(Math.min(MAX_RESERVATION_CHUNK_BYTES, bytes - offset));
  }
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (code <= 0x1f || code >= 0x7f && code <= 0x9f) return true;
  }
  return false;
}

function containsSensitiveText(value: string): boolean {
  return EMAIL.test(value) || URL_OR_DOMAIN.test(value) || IPV4.test(value) || PHONE.test(value) || LONG_TOKEN.test(value);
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

function fail(): never {
  throw new Error("consent_prompt_invalid");
}
