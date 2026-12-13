import {
  createPublicAuditCaptureConsentPromptV2,
  matchesPublicAuditConsentIntentV2,
  type PublicAuditCaptureConsentPromptV2,
  type PublicAuditCaptureConsentPromptResultV2,
  type PublicAuditCaptureConsentIntentV2,
} from "./public-audit-capture-consent-prompt-v2.js";

const IMAGE_RESERVATION_BYTES = 512 * 1024;
const AX_TREE_RESERVATION_BYTES = 512 * 1024;
const MAX_IMAGE_BYTES = 512 * 1024;
const MAX_AX_NODES = 4_096;
const MAX_AX_TREE_BYTES = 512 * 1024;
const CONSENT_LABEL = /\b(cookie|cookies|consent|privacy|privacidad|consentimiento|tracking|preferences|preferencias)\b/iu;
const CHOICE_LABEL = /\b(reject|decline|refuse|accept|allow|necessary|optional|save|manage|withdraw|revoke|remove|retir\w*|revoc\w*|rechaz\w*|deneg\w*|acept\w*|permit\w*|guardar|gestionar|essentiel|essential)\b/iu;
const MASK_SELECTOR = "input,textarea,select,[contenteditable=true],form,iframe,canvas,video,audio,img,picture,svg,object,embed,[aria-live],[role=status],[role=alert]";

type BoundingBox = { x: number; y: number; width: number; height: number };
type CaptureLocator = {
  all(): Promise<CaptureLocator[]>;
  count(): Promise<number>;
  isVisible(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  boundingBox(): Promise<BoundingBox | null>;
  getAttribute(name: string): Promise<string | null>;
  innerText(): Promise<string>;
  locator(selector: string): CaptureLocator;
  getByRole(role: string, options: { name: string; exact: true }): CaptureLocator;
  evaluate<R, A = undefined>(fn: (element: Element, argument: A) => R, argument?: A): Promise<R>;
};
export type PublicAuditConsentCapturePageV2 = {
  viewportSize(): { width: number; height: number } | null;
  getByRole(role: "dialog" | "alertdialog" | "region", options: { name: string; exact: true }): CaptureLocator;
  locator(selector: string): CaptureLocator;
  screenshot(options: {
    type: "png";
    fullPage: false;
    animations: "disabled";
    caret: "hide";
    clip: BoundingBox;
    mask: CaptureLocator[];
    maskColor: "#000000";
  }): Promise<Uint8Array>;
};
export type PublicAuditConsentCaptureSessionV2 = {
  send(method: "Accessibility.getFullAXTree"): Promise<unknown>;
};

type AxNode = {
  nodeId: string;
  childIds: string[];
  role: string;
  name: string;
  disabled: boolean;
};
type CaptureArgs<I extends PublicAuditCaptureConsentIntentV2 = PublicAuditCaptureConsentIntentV2> = {
  page: PublicAuditConsentCapturePageV2;
  session: PublicAuditConsentCaptureSessionV2;
  promptId: string;
  requiredIntent: I;
  reserve(byteLength: number): void;
};
export type PublicAuditConsentEvidenceV2<I extends PublicAuditCaptureConsentIntentV2 = PublicAuditCaptureConsentIntentV2> =
  | { status: "ready"; prompt: Omit<PublicAuditCaptureConsentPromptV2<I>, "imageAvailable"> & { imageAvailable: true }; image: Uint8Array; resolveControl(controlRef: string): { role: string; name: string } | null }
  | { status: "unavailable"; causeCode: "consent_capture_unavailable" | "consent_capture_budget_exceeded" | "consent_capture_image_invalid" | "consent_capture_ax_limit"; prompt?: PublicAuditCaptureConsentPromptV2<I>; resolveControl?(controlRef: string): { role: string; name: string } | null };

/** Captures only a unique, semantically consent-labelled viewport region. It never navigates or interacts. */
export async function capturePublicAuditConsentEvidenceV2<I extends PublicAuditCaptureConsentIntentV2>(args: CaptureArgs<I>): Promise<PublicAuditConsentEvidenceV2<I>> {
  const viewport = args.page.viewportSize();
  if (!viewport || !Number.isSafeInteger(viewport.width) || !Number.isSafeInteger(viewport.height) || viewport.width <= 0 || viewport.height <= 0) {
    return unavailable("consent_capture_unavailable");
  }
  let nodes: AxNode[];
  try { args.reserve(AX_TREE_RESERVATION_BYTES); }
  catch { return unavailable("consent_capture_budget_exceeded"); }
  try {
    const tree = await args.session.send("Accessibility.getFullAXTree");
    if (!isRecord(tree) || !Array.isArray(tree.nodes)) return unavailable("consent_capture_unavailable");
    if (!isWithinRawAxBounds(tree)) return unavailable("consent_capture_ax_limit");
    const bounded = boundAxNodes(tree.nodes);
    if (!bounded) return unavailable("consent_capture_ax_limit");
    nodes = bounded;
  } catch {
    return unavailable("consent_capture_unavailable");
  }
  const selected = await selectCandidate(args.page, nodes, args.requiredIntent);
  if (!selected) return unavailable("consent_capture_unavailable");
  const { locator, controls } = selected;
  const box = await safeCall(() => locator.boundingBox());
  if (!box || !isContained(box, viewport.width, viewport.height) || box.width * box.height > viewport.width * viewport.height * 0.6) {
    return unavailable("consent_capture_unavailable");
  }

  const projection = createPublicAuditCaptureConsentPromptV2({
    promptId: args.promptId,
    requiredIntent: args.requiredIntent,
    width: Math.ceil(box.width),
    height: Math.ceil(box.height),
    candidates: controls,
    reserve: args.reserve,
  });
  if (projection.status !== "ready") return unavailable("consent_capture_unavailable");

  let image: Uint8Array | null = null;
  let markedCount: number;
  let markerPassStarted = false;
  const markerToken = crypto.randomUUID();
  try {
    markerPassStarted = true;
    const inspection = await markUnsafeVisibleText(locator, markerToken);
    if (!inspection.safe) return unavailableWithPrompt("consent_capture_unavailable", projection);
    markedCount = inspection.markCount;
    try { args.reserve(IMAGE_RESERVATION_BYTES); }
    catch { return unavailableWithPrompt("consent_capture_budget_exceeded", projection); }
    const masks = [locator.locator(MASK_SELECTOR), ...Array.from({ length: markedCount }, (_, index) => locator.locator(`[data-public-audit-mask="${markerToken}:${index}"]`))];
    image = await args.page.screenshot({
      type: "png", fullPage: false, animations: "disabled", caret: "hide",
      clip: box, mask: masks, maskColor: "#000000",
    });
    if (!(image instanceof Uint8Array) || image.byteLength === 0 || image.byteLength > MAX_IMAGE_BYTES || !hasPngSignature(image)) {
      wipe(image);
      return unavailableWithPrompt("consent_capture_image_invalid", projection);
    }
    await clearMarkers(locator, markerToken);
    markerPassStarted = false;
    const prompt = Object.freeze({ ...projection.prompt, imageAvailable: true as const });
    return { status: "ready", prompt, image, resolveControl: projection.resolveControl };
  } catch {
    wipe(image);
    return unavailableWithPrompt("consent_capture_unavailable", projection);
  } finally {
    if (markerPassStarted) {
      try { await clearMarkers(locator, markerToken); }
      catch { /* The image has already been wiped and the result is unavailable. */ }
    }
  }
}

async function selectCandidate(
  page: PublicAuditConsentCapturePageV2,
  nodes: AxNode[],
  requiredIntent: PublicAuditCaptureConsentIntentV2,
): Promise<{ locator: CaptureLocator; controls: { role: string; name: string; visible: boolean; enabled: boolean }[] } | null> {
  const children = new Map<string, AxNode[]>();
  const nodeById = new Map(nodes.flatMap((node) => typeof node.nodeId === "string" ? [[node.nodeId, node] as const] : []));
  for (const node of nodes) for (const childId of node.childIds ?? []) {
    const entries = children.get(node.nodeId ?? "") ?? [];
    const child = nodeById.get(childId);
    if (child) entries.push(child);
    children.set(node.nodeId ?? "", entries);
  }
  const descendants = (root: AxNode): AxNode[] => {
    const result: AxNode[] = [];
    const visited = new Set<string>();
    const visit = (node: AxNode) => {
      for (const child of children.get(node.nodeId ?? "") ?? []) {
        if (!child.nodeId || visited.has(child.nodeId)) continue;
        visited.add(child.nodeId); result.push(child); visit(child);
      }
    };
    visit(root);
    return result;
  };
  const eligibleDialogs: { locator: CaptureLocator; controls: { role: string; name: string; visible: boolean; enabled: boolean }[] }[] = [];
  for (const node of nodes) {
    if (!["dialog", "alertdialog"].includes(node.role) || !CONSENT_LABEL.test(node.name)) continue;
    const candidate = await projectCandidate(page, node, descendants(node), requiredIntent);
    if (candidate) eligibleDialogs.push(candidate);
  }
  if (eligibleDialogs.length > 1) return null;
  if (eligibleDialogs.length === 1) return eligibleDialogs[0]!;
  const eligibleRegions = [];
  for (const node of nodes) {
    if (node.role !== "region" || !CONSENT_LABEL.test(node.name)) continue;
    const candidate = await projectCandidate(page, node, descendants(node), requiredIntent);
    if (candidate) eligibleRegions.push(candidate);
  }
  return eligibleRegions.length === 1 ? eligibleRegions[0]! : null;
}

async function projectCandidate(
  page: PublicAuditConsentCapturePageV2,
  candidate: AxNode,
  subtree: AxNode[],
  requiredIntent: PublicAuditCaptureConsentIntentV2,
): Promise<{ locator: CaptureLocator; controls: { role: string; name: string; visible: boolean; enabled: boolean }[] } | null> {
  const role = candidate.role as "dialog" | "alertdialog" | "region";
  const matches = await safeCall(() => page.getByRole(role, { name: candidate.name, exact: true }).all());
  if (!matches || matches.length !== 1 || !(await safeCall(() => matches[0]!.isVisible()))) return null;
  const controls = [];
  for (const node of subtree) {
    const controlRole = node.role;
    const name = node.name;
    if (!CHOICE_LABEL.test(name) || !["button", "link", "checkbox", "switch", "radio"].includes(controlRole)) continue;
    const matchesByRole = await safeCall(() => matches[0]!.getByRole(controlRole, { name, exact: true }).all());
    if (!matchesByRole || matchesByRole.length !== 1 || !(await safeCall(() => matchesByRole[0]!.isVisible()))) continue;
    const enabled = await safeCall(() => matchesByRole[0]!.isEnabled());
    if (enabled === null) continue;
    controls.push({ role: controlRole, name, visible: true, enabled: enabled && !node.disabled });
  }
  if (!controls.some(({ name, enabled }) => enabled && matchesPublicAuditConsentIntentV2(requiredIntent, name))) return null;
  return { locator: matches[0]!, controls };
}

async function markUnsafeVisibleText(container: CaptureLocator, markerToken: string): Promise<{ safe: boolean; markCount: number }> {
  return container.evaluate((root, markerToken) => {
    if (window.scrollX !== 0 || window.scrollY !== 0) return { safe: false, markCount: 0 };
    const maxDomElements = 2_048;
    const allowed = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "SPAN", "DIV", "LI", "LABEL", "BUTTON", "A", "STRONG", "EM"]);
    const pii = /(?:\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|https?:\/\/|www\.|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b|\b(?:\d{1,3}\.){3}\d{1,3}\b|(?:^|\D)\+?\d(?:[\d ().-]{6,}\d)(?:$|\D)|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b|\b[A-Z0-9_-]{32,}\b)/iu;
    const volatile = /\b(?:\d{1,4}[./-]\d{1,2}[./-]\d{1,4}|\d{1,2}:\d{2}(?::\d{2})?|\d{6,})\b/u;
    const background = getComputedStyle(root).backgroundColor;
    const opaqueBackground = /^rgb\([^)]+\)$/iu.test(background) || /^rgba\([\d.,%\s]+,\s*1(?:\.0+)?\)$/iu.test(background);
    if (!opaqueBackground || getComputedStyle(root).backgroundImage !== "none") return { safe: false, markCount: 0 };
    for (let ancestor: Element | null = root; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor);
      const webkitBackdrop = style.getPropertyValue("-webkit-backdrop-filter");
      if (Number(style.opacity) !== 1 || style.filter !== "none" || style.backdropFilter !== "none" || webkitBackdrop !== "" && webkitBackdrop !== "none") return { safe: false, markCount: 0 };
    }
    if (getComputedStyle(root).borderRadius !== "0px" || getComputedStyle(root).clipPath !== "none" || getComputedStyle(root).maskImage !== "none") return { safe: false, markCount: 0 };
    const rootBefore = getComputedStyle(root, "::before").content;
    const rootAfter = getComputedStyle(root, "::after").content;
    if (!["none", "normal", "\"\"", "''"].includes(rootBefore) || !["none", "normal", "\"\"", "''"].includes(rootAfter)) return { safe: false, markCount: 0 };
    const elements = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let inspectedElements = 0;
    while (elements.nextNode()) {
      const element = elements.currentNode as Element;
      if (++inspectedElements > maxDomElements) return { safe: false, markCount: 0 };
      if (getComputedStyle(element).backgroundImage !== "none") return { safe: false, markCount: 0 };
      const before = getComputedStyle(element, "::before").content;
      const after = getComputedStyle(element, "::after").content;
      if (!["none", "normal", "\"\"", "''"].includes(before) || !["none", "normal", "\"\"", "''"].includes(after)) return { safe: false, markCount: 0 };
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const targets = new Set<Element>();
    const maxTextNodes = 4_096;
    const maxTextUnitsPerNode = 2_048;
    const maxTextBytes = 256 * 1_024;
    let inspectedTextNodes = 0;
    let inspectedTextBytes = 0;
    while (walker.nextNode()) {
      const textNode = walker.currentNode;
      const rawText = textNode.textContent ?? "";
      if (++inspectedTextNodes > maxTextNodes || rawText.length > maxTextUnitsPerNode) return { safe: false, markCount: 0 };
      inspectedTextBytes += rawText.length * 2;
      if (inspectedTextBytes > maxTextBytes) return { safe: false, markCount: 0 };
      const text = rawText.trim();
      if (!text) continue;
      const parent = textNode.parentElement;
      if (!parent || !allowed.has(parent.tagName) || parent.closest("input,textarea,select,[contenteditable=true],form,iframe,canvas,[aria-live],[role=status],[role=alert]")) {
        if (parent === root) return { safe: false, markCount: 0 };
        if (parent) targets.add(parent);
        continue;
      }
      if (pii.test(text) || volatile.test(text)) {
        if (parent === root) return { safe: false, markCount: 0 };
        targets.add(parent);
      }
    }
    let index = 0;
    for (const target of targets) target.setAttribute("data-public-audit-mask", `${markerToken}:${index++}`);
    return { safe: true, markCount: index };
  }, markerToken);
}

async function clearMarkers(container: CaptureLocator, markerToken: string): Promise<void> {
  const cleared = await container.evaluate((root, markerToken) => {
    const marked = root.querySelectorAll("[data-public-audit-mask]");
    if (root.matches("[data-public-audit-mask]") && root.getAttribute("data-public-audit-mask")?.startsWith(`${markerToken}:`)) root.removeAttribute("data-public-audit-mask");
    marked.forEach((node) => {
      if (node.getAttribute("data-public-audit-mask")?.startsWith(`${markerToken}:`)) node.removeAttribute("data-public-audit-mask");
    });
    return true;
  }, markerToken);
  if (!cleared) throw new Error("consent_capture_cleanup_failed");
}

function unavailable<I extends PublicAuditCaptureConsentIntentV2 = PublicAuditCaptureConsentIntentV2>(causeCode: "consent_capture_unavailable" | "consent_capture_budget_exceeded" | "consent_capture_image_invalid" | "consent_capture_ax_limit"): PublicAuditConsentEvidenceV2<I> {
  return { status: "unavailable", causeCode };
}
function unavailableWithPrompt<I extends PublicAuditCaptureConsentIntentV2>(causeCode: "consent_capture_unavailable" | "consent_capture_budget_exceeded" | "consent_capture_image_invalid", result: Extract<PublicAuditCaptureConsentPromptResultV2<I>, { status: "ready" }>): PublicAuditConsentEvidenceV2<I> {
  return { status: "unavailable", causeCode, prompt: result.prompt, resolveControl: result.resolveControl };
}
function isContained(box: BoundingBox, width: number, height: number): boolean {
  return [box.x, box.y, box.width, box.height].every(Number.isFinite) && box.x >= 0 && box.y >= 0 && box.width > 0 && box.height > 0 && box.x + box.width <= width && box.y + box.height <= height;
}
function hasPngSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
}
function wipe(bytes: Uint8Array | null): void { bytes?.fill(0); }
async function safeCall<T>(operation: () => Promise<T>): Promise<T | null> { try { return await operation(); } catch { return null; } }
function isRecord(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value); }
function boundAxNodes(input: unknown[]): AxNode[] | null {
  if (input.length > MAX_AX_NODES) return null;
  let bytes = 0;
  const nodes: AxNode[] = [];
  const ids = new Set<string>();
  let totalChildren = 0;
  let totalProperties = 0;
  const allowedNodeKeys = new Set(["nodeId", "ignored", "ignoredReasons", "role", "chromeRole", "name", "description", "value", "properties", "childIds", "backendDOMNodeId", "frameId", "parentId", "actions"]);
  const allowedAxValueKeys = new Set(["type", "value", "relatedNodes", "sources"]);
  for (const value of input) {
    if (!isRecord(value)) return null;
    const raw = value;
    if (Object.keys(raw).some((key) => !allowedNodeKeys.has(key))) return null;
    const id = typeof raw.nodeId === "string" ? raw.nodeId : "";
    const role = readAxText(raw.role, allowedAxValueKeys);
    const name = readAxText(raw.name, allowedAxValueKeys);
    if (!id || id.length > 128 || ids.has(id) || role === null || role.length > 64 || name === null || Buffer.byteLength(name, "utf8") > 4_096) return null;
    ids.add(id);
    const children = raw.childIds ?? [];
    totalChildren += Array.isArray(children) ? children.length : MAX_AX_NODES + 1;
    if (!Array.isArray(children) || children.length > MAX_AX_NODES || totalChildren > 8_192 || children.some((child) => typeof child !== "string" || child.length > 128) || new Set(children).size !== children.length) return null;
    let disabled = false;
    const propertyNames = new Set<string>();
    const properties = raw.properties ?? [];
    totalProperties += Array.isArray(properties) ? properties.length : 8_193;
    if (!Array.isArray(properties) || properties.length > 128 || totalProperties > 8_192) return null;
    for (const property of properties) {
      if (!isRecord(property) || Object.keys(property).some((key) => !["name", "value"].includes(key)) || typeof property.name !== "string" || property.name.length > 64) return null;
      if (propertyNames.has(property.name)) return null;
      propertyNames.add(property.name);
      if (property.name !== "disabled") continue;
      if (!isRecord(property.value) || Object.keys(property.value).some((key) => !["type", "value"].includes(key)) ||
        property.value.type !== undefined && property.value.type !== "boolean" || typeof property.value.value !== "boolean") return null;
      disabled = property.value.value;
    }
    bytes += 64 + Buffer.byteLength(id, "utf8") + Buffer.byteLength(role, "utf8") + Buffer.byteLength(name, "utf8") +
      children.reduce((sum, child) => sum + Buffer.byteLength(child, "utf8") + 16, 0) + Buffer.byteLength("disabled") + 1;
    if (bytes > MAX_AX_TREE_BYTES) return null;
    nodes.push({ nodeId: id, childIds: [...children], role, name, disabled });
  }
  return nodes;
}
function isWithinRawAxBounds(root: unknown): boolean {
  const allowedKeys = new Set(["nodes", "nodeId", "ignored", "ignoredReasons", "role", "chromeRole", "name", "description", "value", "properties", "childIds", "backendDOMNodeId", "frameId", "parentId", "actions", "type", "relatedNodes", "sources", "id", "text", "reason", "invalid", "invalidReason", "superseded", "nativeSource", "nativeSourceValue", "attribute", "attributeValue"]);
  const stack: { value: unknown; depth: number }[] = [{ value: root, depth: 0 }];
  const seen = new WeakSet<object>();
  let items = 0;
  let bytes = 0;
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (++items > 60_000 || current.depth > 12 || stack.length > 8_192) return false;
    if (typeof current.value === "string") {
      if (current.value.length > 16_384) return false;
      bytes += Buffer.byteLength(current.value, "utf8");
      if (bytes > MAX_AX_TREE_BYTES) return false;
      continue;
    }
    if (current.value === null || typeof current.value !== "object") continue;
    if (seen.has(current.value)) continue;
    seen.add(current.value);
    if (Array.isArray(current.value)) {
      if (current.value.length > MAX_AX_NODES) return false;
      for (const value of current.value) stack.push({ value, depth: current.depth + 1 });
      continue;
    }
    const entries = Object.entries(current.value);
    if (entries.length > 32) return false;
    for (const [key, value] of entries) {
      if (!allowedKeys.has(key)) return false;
      bytes += Buffer.byteLength(key, "utf8");
      if (bytes > MAX_AX_TREE_BYTES) return false;
      stack.push({ value, depth: current.depth + 1 });
    }
  }
  return true;
}
function readAxText(input: unknown, allowedKeys: Set<string>): string | null {
  if (input === undefined) return "";
  if (!isRecord(input) || Object.keys(input).some((key) => !allowedKeys.has(key))) return null;
  return input.value === undefined ? "" : typeof input.value === "string" ? input.value : null;
}
