export const PUBLIC_AUDIT_CONSENT_UI_WIRE_MAX_IMAGE_BYTES_V1 = 512 * 1024;
export const PUBLIC_AUDIT_CONSENT_UI_WIRE_MAX_NODES_V1 = 256;
const MAX_TREE_TEXT_BYTES = 16 * 1024;
const ROLES = new Set([
  "dialog", "alertdialog", "heading", "text", "paragraph", "button", "link", "checkbox",
  "switch", "radio", "generic", "list", "listitem", "menu", "menuitem", "tab", "tablist",
  "status", "alert", "img", "navigation", "main", "region",
]);
const STATES = new Set(["checked", "disabled", "expanded", "focused", "selected", "visible"]);
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export type PublicAuditConsentUiWireV1 = {
  status: "complete" | "incomplete" | "failed";
  causeCode: "capture_budget_exceeded" | "capture_protocol_failed" | null;
  phase: "before_consent";
  viewport: { width: number; height: number } | null;
  screenshotBase64: string | null;
  nodes: Array<{ role: string; text: string; states: Record<string, boolean> }>;
};

export type PublicAuditConsentUiSessionWireV1 = Omit<PublicAuditConsentUiWireV1, "phase"> & {
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal" | "after_withdrawal_reload";
};

/** Validates the bounded JSON wire representation of an ephemeral consent capture. */
export function parsePublicAuditConsentUiWireV1(input: unknown): PublicAuditConsentUiWireV1 {
  return parseWire(input, ["before_consent"]);
}

/** Extends the ephemeral wire contract for the persistent consent session. */
export function parsePublicAuditConsentUiSessionWireV1(input: unknown): PublicAuditConsentUiSessionWireV1 {
  return parseWire(input, ["before_consent", "rejected", "accepted", "after_withdrawal", "after_withdrawal_reload"]);
}

function parseWire<TPhase extends "before_consent" | "rejected" | "accepted" | "after_withdrawal" | "after_withdrawal_reload" = "before_consent">(
  input: unknown,
  phases: readonly TPhase[],
): Omit<PublicAuditConsentUiWireV1, "phase"> & { phase: TPhase } {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "status", "causeCode", "phase", "viewport", "screenshotBase64", "nodes",
    ]) || !isOneOf(["complete", "incomplete", "failed"], input.status) ||
        !phases.includes(input.phase as TPhase) || !isCauseCode(input.causeCode) || !Array.isArray(input.nodes) ||
        input.nodes.length > PUBLIC_AUDIT_CONSENT_UI_WIRE_MAX_NODES_V1) invalid();
    const viewport = parseViewport(input.viewport);
    const nodes = parseNodes(input.nodes);
    const screenshotBase64 = parsePng(input.screenshotBase64);
    if (input.status === "complete" && (input.causeCode !== null || !viewport || !screenshotBase64) ||
        input.status === "incomplete" && input.causeCode !== "capture_budget_exceeded" ||
        input.status === "failed" && (input.causeCode !== "capture_protocol_failed" || screenshotBase64 !== null || nodes.length !== 0)) {
      invalid();
    }
    return { status: input.status, causeCode: input.causeCode, phase: input.phase as TPhase, viewport,
      screenshotBase64, nodes };
  } catch {
    throw new Error("public_audit_consent_ui_wire_invalid");
  }
}

function parseViewport(value: unknown): { width: number; height: number } | null {
  if (value === null) return null;
  if (!isRecord(value) || !hasExactKeys(value, ["width", "height"]) ||
      !Number.isSafeInteger(value.width) || !Number.isSafeInteger(value.height) ||
      typeof value.width !== "number" || typeof value.height !== "number" ||
      value.width < 1 || value.width > 8_192 || value.height < 1 || value.height > 8_192) invalid();
  return { width: value.width, height: value.height };
}

function parseNodes(value: unknown): PublicAuditConsentUiWireV1["nodes"] {
  if (!Array.isArray(value)) invalid();
  let totalTextBytes = 0;
  return value.map((node) => {
    if (!isRecord(node) || !hasExactKeys(node, ["role", "text", "states"]) ||
        typeof node.role !== "string" || !ROLES.has(node.role) || typeof node.text !== "string" ||
        !isRecord(node.states)) invalid();
    totalTextBytes += Buffer.byteLength(node.text, "utf8");
    if (totalTextBytes > MAX_TREE_TEXT_BYTES || Object.keys(node.states).some((key) => !STATES.has(key)) ||
        Object.values(node.states).some((state) => typeof state !== "boolean")) invalid();
    const hasVisibility = Object.hasOwn(node.states, "visible");
    if ((node.role === "checkbox" || node.role === "switch") !== hasVisibility) invalid();
    return { role: node.role, text: node.text, states: { ...node.states } as Record<string, boolean> };
  });
}

function parsePng(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || value.length === 0 || value.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(value)) invalid();
  const image = Buffer.from(value, "base64");
  if (image.byteLength > PUBLIC_AUDIT_CONSENT_UI_WIRE_MAX_IMAGE_BYTES_V1 ||
      image.toString("base64") !== value || image.byteLength < PNG_SIGNATURE.byteLength ||
      !image.subarray(0, PNG_SIGNATURE.byteLength).equals(PNG_SIGNATURE)) invalid();
  return value;
}

function isCauseCode(value: unknown): value is PublicAuditConsentUiWireV1["causeCode"] {
  return value === null || value === "capture_budget_exceeded" || value === "capture_protocol_failed";
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value as T[number]);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error("public_audit_consent_ui_wire_invalid");
}
