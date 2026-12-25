import type { Locator } from "playwright";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import { readPublicAuditConsentDomIdsV1 } from "./public-audit-consent-dom-ids-v1.js";
import { readPublicAuditV2ControlReadings } from "./public-audit-v2-consent-control-measure.js";
import type { PublicAuditV2RejectControlMeasure } from "./public-audit-v2-consent-reject-visibility.js";

const MAX_SCREENSHOT_BYTES = 512 * 1024;
const MAX_NODES = 256;
/** Proyección `reject_controls`: solo botones y enlaces, con presupuesto propio para no ocultar el banner. */
const MAX_REJECT_CONTROL_NODES = 512;
const MAX_TEXT_BYTES = 16 * 1024;
/**
 * B4 (INCREJ): tope de texto propio de `reject_controls`. Solo cuentan sus botones y enlaces; con 16 KB compartidos, una
 * página con enlaces largos antes del banner cortaba la captura (heraldo.es). Sigue acotado: 64 KiB, y el tope de nodos.
 */
const MAX_REJECT_CONTROL_TEXT_BYTES = 64 * 1024;
const MAX_TEXT_LENGTH = 512;
const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"']+|\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"']*)?/giu;
const QUERY_PATTERN = /\?[^\s<>"']*/gu;
const MASK_SELECTORS = ["input", "textarea", "select", "[contenteditable]", "iframe"] as const;
const ALLOWED_ROLES = new Set([
  "dialog", "alertdialog", "heading", "text", "paragraph", "button", "link", "checkbox",
  "switch", "radio", "generic", "list", "listitem", "menu", "menuitem", "tab", "tablist",
  "status", "alert", "img", "navigation", "main", "region",
]);
const REJECT_CONTROL_ROLES = new Set(["button", "link"]);
const ALLOWED_STATES = new Set(["checked", "disabled", "expanded", "focused", "selected"]);

type PublicAuditConsentUiAccessibleLocatorV1 = Pick<Locator, "count" | "isVisible">;

export type PublicAuditConsentUiPageV1 = {
  locator(selector: string): Locator;
  getByRole?(role: "checkbox" | "switch", options: { name: string; exact: true }): PublicAuditConsentUiAccessibleLocatorV1;
  screenshot(options: {
    fullPage: false;
    type: "png";
    animations: "disabled";
    caret: "hide";
    mask: Locator[];
    maskColor: "#000000";
  }): Promise<Uint8Array>;
  viewportSize(): { width: number; height: number } | null;
};

export type PublicAuditConsentUiNodeV1 = {
  role: string;
  text: string;
  states: Record<string, boolean>;
  /** Solo si la captura se pidió con `includeDomIds`. Sirve para localizar; nunca se publica ni se guarda. */
  domId?: string | null;
  /** Solo si la captura pidió `measureControls` y el nodo fue seleccionado. Nunca se publica. */
  measure?: PublicAuditV2RejectControlMeasure;
  /** Solo junto con `measure`: clave interna del contenedor de consentimiento. Nunca se publica. */
  mechanismKey?: string | null;
  /** Solo si la captura se pidió con `includeBackendNodeIds`. Referencia viva del navegador; nunca se publica ni se guarda. */
  backendNodeId?: number | null;
};

/**
 * `standard`: todos los roles permitidos, hasta 256 nodos (V1 y captura privada). `reject_controls`: solo botones y
 * enlaces, hasta 512 nodos; es la proyección que usa el paso de rechazo V2, donde el banner puede aparecer tarde.
 */
export type PublicAuditConsentUiProjectionV1 = "standard" | "reject_controls";

export type PublicAuditConsentUiCaptureV1 = {
  status: "complete" | "incomplete" | "failed";
  causeCode: "capture_budget_exceeded" | "capture_protocol_failed" | null;
  phase: "before_consent" | "accepted" | "after_withdrawal" | "after_withdrawal_reload";
  viewport: { width: number; height: number } | null;
  screenshot: Uint8Array | null;
  nodes: PublicAuditConsentUiNodeV1[];
};

export async function capturePublicAuditConsentUiV1(options: {
  page: PublicAuditConsentUiPageV1;
  session: PublicAuditCdpSessionV1;
  phase?: PublicAuditConsentUiCaptureV1["phase"];
  /** Por defecto `false`: la salida no incluye `domId` y es idéntica a la captura sin identificadores. */
  includeDomIds?: boolean;
  /** Por defecto `false`. Añade `backendNodeId` a botones y enlaces de una captura completa. */
  includeBackendNodeIds?: boolean;
  /** Por defecto `true`. Con `false` no se toma ni se cuenta la captura de pantalla; `screenshot` sale `null`. */
  includeScreenshot?: boolean;
  /** Por defecto `standard`. */
  projection?: PublicAuditConsentUiProjectionV1;
  /**
   * Solo CUB2 (bandera del localizador V2). Mide visibilidad, cobertura y mecanismo de los botones y enlaces que `select`
   * acepta. Sin esta opción la captura no cambia.
   */
  measureControls?: { select: (node: PublicAuditConsentUiNodeV1) => boolean };
}): Promise<PublicAuditConsentUiCaptureV1> {
  const phase = options.phase ?? "before_consent";
  const viewport = readViewport(options.page);
  if (!viewport) return result(phase, "failed", "capture_protocol_failed", null, null, []);
  const includeScreenshot = options.includeScreenshot ?? true;
  const projection = options.projection ?? "standard";
  try {
    const screenshot = includeScreenshot ? await takeScreenshot(options.page) : null;
    const accessibility = await options.session.send("Accessibility.getFullAXTree", {});
    const projected = await projectTree(accessibility, options.page, projection);
    if ((screenshot !== null && screenshot.byteLength > MAX_SCREENSHOT_BYTES) || projected.exceeded) {
      return result(phase, "incomplete", "capture_budget_exceeded", viewport, null, projected.nodes);
    }
    if (options.includeDomIds === true) await attachDomIds(options.session, projected);
    if (options.measureControls !== undefined) await attachControlReadings(options.session, projected, options.measureControls.select);
    if (options.includeBackendNodeIds === true) attachBackendNodeIds(projected);
    return result(phase, "complete", null, viewport, screenshot, projected.nodes);
  } catch {
    return result(phase, "failed", "capture_protocol_failed", viewport, null, []);
  }
}

function takeScreenshot(page: PublicAuditConsentUiPageV1): Promise<Uint8Array> {
  return page.screenshot({
    fullPage: false,
    type: "png",
    animations: "disabled",
    caret: "hide",
    mask: MASK_SELECTORS.map((selector) => page.locator(selector)),
    maskColor: "#000000",
  });
}

type ProjectedTreeV1 = {
  nodes: PublicAuditConsentUiNodeV1[];
  /** `backendDOMNodeId` de cada nodo proyectado (solo para botones y enlaces; `null` en el resto). */
  backendNodeIds: Array<number | null>;
  exceeded: boolean;
};

/**
 * Añade medición y mecanismo a los botones y enlaces seleccionados. Un nodo que no se puede medir queda no visible
 * (fail-closed). Los nodos sin `backendDOMNodeId` no se miden y conservan su forma anterior.
 */
async function attachControlReadings(
  session: PublicAuditCdpSessionV1,
  projected: ProjectedTreeV1,
  select: (node: PublicAuditConsentUiNodeV1) => boolean,
): Promise<void> {
  const targets: Array<{ index: number; backendNodeId: number }> = [];
  projected.nodes.forEach((node, index) => {
    const backendNodeId = projected.backendNodeIds[index];
    if (typeof backendNodeId === "number" && select(node)) targets.push({ index, backendNodeId });
  });
  const readings = await readPublicAuditV2ControlReadings(session, targets);
  for (const [index, reading] of readings) {
    const node = projected.nodes[index];
    if (node === undefined) continue;
    node.measure = reading.measure;
    node.mechanismKey = reading.mechanismKey;
  }
}

/** Añade `domId` a cada nodo proyectado. Un fallo de lectura deja `null`; nunca aborta la captura. */
async function attachDomIds(session: PublicAuditCdpSessionV1, projected: ProjectedTreeV1): Promise<void> {
  const read = await readPublicAuditConsentDomIdsV1({ session, backendNodeIds: projected.backendNodeIds });
  projected.nodes.forEach((node, index) => {
    node.domId = read.ids[index] ?? null;
  });
}

function attachBackendNodeIds(projected: ProjectedTreeV1): void {
  projected.nodes.forEach((node, index) => {
    node.backendNodeId = projected.backendNodeIds[index] ?? null;
  });
}

async function projectTree(
  value: unknown,
  page: PublicAuditConsentUiPageV1,
  projection: PublicAuditConsentUiProjectionV1,
): Promise<ProjectedTreeV1> {
  if (!isRecord(value) || !Array.isArray(value.nodes)) throw new Error("public_audit_accessibility_tree_invalid");
  const rejectOnly = projection === "reject_controls";
  const nodeLimit = rejectOnly ? MAX_REJECT_CONTROL_NODES : MAX_NODES;
  const textBudget = rejectOnly ? MAX_REJECT_CONTROL_TEXT_BYTES : MAX_TEXT_BYTES;
  const nodes: PublicAuditConsentUiNodeV1[] = [];
  const backendNodeIds: Array<number | null> = [];
  const visibilityChecks: Array<{ index: number; role: "checkbox" | "switch"; name: string }> = [];
  let textBytes = 0;
  let exceeded = false;
  for (const rawNode of value.nodes) {
    if (!isRecord(rawNode) || rawNode.ignored === true) continue;
    const role = readAxValue(rawNode.role);
    if (!role || !ALLOWED_ROLES.has(role)) continue;
    if (rejectOnly && !REJECT_CONTROL_ROLES.has(role)) continue;
    const rawText = (readAxValue(rawNode.name) ?? "")
      .replace(URL_PATTERN, "[URL omitida]")
      .replace(QUERY_PATTERN, "[consulta omitida]");
    const text = truncateUtf8(rawText, MAX_TEXT_LENGTH);
    const bytes = Buffer.byteLength(text, "utf8");
    if (nodes.length >= nodeLimit || textBytes + bytes > textBudget) {
      exceeded = true;
      break;
    }
    textBytes += bytes;
    const states = projectStates(rawNode.properties);
    if (role === "checkbox" || role === "switch") {
      states.visible = false;
      const accessibleName = readAxValue(rawNode.name);
      if (accessibleName !== null && accessibleName.trim().length > 0) {
        visibilityChecks.push({ index: nodes.length, role, name: accessibleName });
      }
    }
    nodes.push({ role, text, states });
    backendNodeIds.push(role === "button" || role === "link" ? readBackendNodeId(rawNode.backendDOMNodeId) : null);
  }
  await Promise.all(visibilityChecks.map(async ({ index, role, name }) => {
    const node = nodes[index];
    if (!node) return;
    node.states.visible = await isUniquelyVisibleAccessibleControl(page, role, name);
  }));
  return { nodes, backendNodeIds, exceeded };
}

function readBackendNodeId(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

async function isUniquelyVisibleAccessibleControl(
  page: PublicAuditConsentUiPageV1,
  role: "checkbox" | "switch",
  name: string,
): Promise<boolean> {
  if (!page.getByRole) return false;
  try {
    const locator = page.getByRole(role, { name, exact: true });
    return await locator.count() === 1 && await locator.isVisible();
  } catch {
    return false;
  }
}

function projectStates(value: unknown): Record<string, boolean> {
  const states: Record<string, boolean> = {};
  if (!Array.isArray(value)) return states;
  for (const property of value) {
    if (!isRecord(property) || typeof property.name !== "string" || !ALLOWED_STATES.has(property.name)) continue;
    if (!isRecord(property.value)) continue;
    if (property.name === "checked") {
      if (typeof property.value.value === "boolean") {
        states.checked = property.value.value;
      } else if (property.value.type === "tristate" &&
          (property.value.value === "true" || property.value.value === "false")) {
        states.checked = property.value.value === "true";
      }
      continue;
    }
    if (typeof property.value.value === "boolean") states[property.name] = property.value.value;
  }
  return states;
}

function readAxValue(value: unknown): string | null {
  if (!isRecord(value) || typeof value.value !== "string") return null;
  return value.value;
}

function truncateUtf8(value: string, maximumCharacters: number): string {
  const characters = Array.from(value).slice(0, maximumCharacters);
  let output = "";
  for (const character of characters) {
    const candidate = output + character;
    if (Buffer.byteLength(candidate, "utf8") > MAX_TEXT_BYTES) break;
    output = candidate;
  }
  return output;
}

function readViewport(page: PublicAuditConsentUiPageV1): { width: number; height: number } | null {
  try {
    const viewport = page.viewportSize();
    if (!viewport || !Number.isSafeInteger(viewport.width) || !Number.isSafeInteger(viewport.height) ||
        viewport.width <= 0 || viewport.height <= 0) return null;
    return { width: viewport.width, height: viewport.height };
  } catch {
    return null;
  }
}

function result(
  phase: PublicAuditConsentUiCaptureV1["phase"],
  status: PublicAuditConsentUiCaptureV1["status"],
  causeCode: PublicAuditConsentUiCaptureV1["causeCode"],
  viewport: PublicAuditConsentUiCaptureV1["viewport"],
  screenshot: Uint8Array | null,
  nodes: PublicAuditConsentUiNodeV1[],
): PublicAuditConsentUiCaptureV1 {
  return { status, causeCode, phase, viewport, screenshot, nodes };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
