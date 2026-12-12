export type PublicAuditCaptureConsentControlCandidateV2 = {
  role: string;
  name: string;
  visible: boolean;
  enabled: boolean;
};

export type PublicAuditCaptureConsentPromptV2 = {
  schemaVersion: "public-audit-consent-prompt-v1";
  promptId: string;
  requiredIntent: "reject_all" | "reject_optional";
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

export type PublicAuditCaptureConsentPromptResultV2 =
  | {
      status: "ready";
      prompt: PublicAuditCaptureConsentPromptV2;
      /** Local executor-only lookup; the map itself is never part of the prompt. */
      resolveControl(controlRef: string): { role: string; name: string } | null;
    }
  | { status: "incomplete"; causeCode: "consent_prompt_candidate_limit" | "consent_prompt_control_limit" | "consent_prompt_name_limit" | "consent_prompt_bytes_limit" | "consent_prompt_control_character" | "capture_budget_exceeded" };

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
export function createPublicAuditCaptureConsentPromptV2(input: {
  promptId: string;
  requiredIntent: "reject_all" | "reject_optional";
  width: number;
  height: number;
  candidates: readonly PublicAuditCaptureConsentControlCandidateV2[];
  reserve(byteLength: number): void;
}): PublicAuditCaptureConsentPromptResultV2 {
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

  const prompt: PublicAuditCaptureConsentPromptV2 = Object.freeze({
    schemaVersion: "public-audit-consent-prompt-v1",
    promptId: input.promptId,
    requiredIntent: input.requiredIntent,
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
  requiredIntent: "reject_all" | "reject_optional";
  width: number;
  height: number;
  candidates: readonly PublicAuditCaptureConsentControlCandidateV2[];
  reserve(byteLength: number): void;
} {
  if (!isRecord(input) || !exactKeys(input, ["promptId", "requiredIntent", "width", "height", "candidates", "reserve"]) ||
      !isUuid(input.promptId) || !["reject_all", "reject_optional"].includes(String(input.requiredIntent)) ||
      typeof input.width !== "number" || !Number.isSafeInteger(input.width) || input.width < 1 || input.width > MAX_DIMENSION ||
      typeof input.height !== "number" || !Number.isSafeInteger(input.height) || input.height < 1 || input.height > MAX_DIMENSION ||
      !Array.isArray(input.candidates) || typeof input.reserve !== "function") fail();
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
