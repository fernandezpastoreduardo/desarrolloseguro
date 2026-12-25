import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import { createPublicAuditV2ControlMatcher } from "./public-audit-v2-consent-control-candidates.js";
import { PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES } from "./public-audit-v2-consent-reject-vocabulary.js";
import { isDivRejectControlCandidate, type DivRejectControlFacts } from "./public-audit-v2-div-control-decision.js";
import type { PublicAuditV2RejectControlMeasure, PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";
import { NOTICE_CONSENT_ATTRIBUTE_PATTERN } from "./public-audit-v2-notice-vocabulary.js";

/**
 * Lector CDP de controles de rechazo sin rol (DIV o SPAN). El árbol de accesibilidad expone su texto como `StaticText`, no
 * como `button`; por eso se parte de esos nodos con una etiqueta del vocabulario cerrado y se verifica el elemento en la
 * página (solo lectura de propiedades y un clic de ratón del CDP). Fallo seguro: cualquier lectura que no encaje devuelve
 * "no hay candidato". Nunca devuelve texto de la página: solo etiquetas del vocabulario cerrado y mediciones.
 */

/** Tope de nodos de texto que se verifican en la página, para acotar el coste de la lectura. */
export const MAX_DIV_REJECT_CANDIDATES = 64;

/** Candidato verificado: etiqueta del vocabulario y `backendNodeId` del nodo de texto en el árbol AX. */
export type DivRejectControlTarget = { label: string; backendNodeId: number };

const REJECT_MATCHER = createPublicAuditV2ControlMatcher(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES, []);

/** Función que se ejecuta con `this` = nodo de texto. Solo lee propiedades y mediciones; no modifica la página. */
const FACTS_FUNCTION = `function (label, cookiePatternSource) {
  const cookieRx = new RegExp(cookiePatternSource, "iu");
  const norm = (value) => (value || "").replace(/\\s+/gu, " ").trim();
  const el = this.parentElement;
  if (!el) return null;
  const up = (node) => node.parentElement || (node.parentNode && node.parentNode.host) || null;
  const interactiveSelector = "button,a,input,select,textarea,label,[role=button],[role=link],[role=checkbox],[role=switch],[role=tab],[role=menuitem],[role=option]";
  let disabled = false;
  for (let a = el, depth = 0; a && depth < 3; a = up(a), depth++) {
    if (a.getAttribute("aria-disabled") === "true") disabled = true;
  }
  let cookieContainer = false;
  let containerVisible = false;
  for (let a = el, depth = 0; a && depth < 8; a = up(a), depth++) {
    const cls = typeof a.className === "string" ? a.className : "";
    const role = a.getAttribute("role");
    const isDialog = role === "dialog" || role === "alertdialog" || a.getAttribute("aria-modal") === "true";
    const byMark = cookieRx.test(a.id + " " + cls);
    const byDialog = isDialog && new RegExp(cookiePatternSource + "|galet", "iu").test(norm(a.textContent).slice(0, 4000));
    if (byMark || byDialog) {
      cookieContainer = true;
      const cs = getComputedStyle(a);
      const cr = a.getBoundingClientRect();
      containerVisible = cs.display !== "none" && cs.visibility === "visible" && cr.width > 0 && cr.height > 0;
      break;
    }
  }
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  let measure = null;
  if (r.width > 0 && r.height > 0) {
    let centerCovered = false;
    for (let node = el; node && !centerCovered;) {
      const root = node.getRootNode();
      const top = root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      centerCovered = !(top !== null && (top === node || node.contains(top)));
      node = root.host || null;
    }
    measure = {
      box: { x: r.x, y: r.y, width: r.width, height: r.height },
      opacity: Number(cs.opacity),
      visibility: cs.visibility,
      centerCovered: centerCovered,
    };
  }
  return {
    textEqualsLabel: norm(el.textContent) === norm(label),
    interactiveAncestor: el.closest(interactiveSelector) !== null,
    disabled: disabled,
    cookieContainer: cookieContainer,
    containerVisible: containerVisible,
    measure: measure,
  };
}`;

/** Busca, en el árbol AX, nodos de texto con una etiqueta del vocabulario cerrado de rechazo (sin verificar aún). */
export function listDivRejectTextCandidates(tree: unknown): DivRejectControlTarget[] {
  if (!isRecord(tree) || !Array.isArray(tree.nodes)) return [];
  const out: DivRejectControlTarget[] = [];
  for (const node of tree.nodes) {
    if (!isRecord(node) || node.ignored === true) continue;
    if (readValue(node.role) !== "StaticText") continue;
    const name = readValue(node.name);
    if (name === null || !REJECT_MATCHER.names.has(REJECT_MATCHER.normalize(name))) continue;
    const backendNodeId = node.backendDOMNodeId;
    if (typeof backendNodeId !== "number" || !Number.isSafeInteger(backendNodeId) || backendNodeId <= 0) continue;
    out.push({ label: name, backendNodeId });
    if (out.length >= MAX_DIV_REJECT_CANDIDATES) break;
  }
  return out;
}

/**
 * Devuelve los candidatos de rechazo sin rol que cumplen el criterio. Ningún fallo de CDP aborta: si no se puede leer el
 * árbol o un elemento, ese elemento no es candidato y se avisa por `onReadFailure` (INC56: la búsqueda no fue completa).
 */
export async function readDivRejectControlTargets(
  session: PublicAuditCdpSessionV1,
  viewport: PublicAuditV2Viewport | null,
  onReadFailure: () => void = () => undefined,
): Promise<DivRejectControlTarget[]> {
  if (viewport === null) return [];
  let tree: unknown;
  try {
    tree = await session.send("Accessibility.getFullAXTree", {});
  } catch {
    onReadFailure();
    return [];
  }
  const targets: DivRejectControlTarget[] = [];
  for (const candidate of listDivRejectTextCandidates(tree)) {
    const facts = await readDivRejectControlFacts(session, candidate).catch(() => {
      onReadFailure();
      return null;
    });
    if (facts !== null && isDivRejectControlCandidate(facts, viewport)) targets.push(candidate);
  }
  return targets;
}

/** Mediciones actuales del elemento de un candidato; `null` si no se puede leer o la forma no es la esperada. */
export async function readDivRejectControlFacts(
  session: PublicAuditCdpSessionV1,
  target: DivRejectControlTarget,
): Promise<DivRejectControlFacts | null> {
  const resolved = await session.send("DOM.resolveNode", { backendNodeId: target.backendNodeId });
  const objectId = isRecord(resolved) && isRecord(resolved.object) ? resolved.object.objectId : undefined;
  if (typeof objectId !== "string") return null;
  try {
    const called = await session.send("Runtime.callFunctionOn", {
      objectId,
      functionDeclaration: FACTS_FUNCTION,
      arguments: [{ value: target.label }, { value: NOTICE_CONSENT_ATTRIBUTE_PATTERN.source }],
      returnByValue: true,
    });
    return parseFacts(isRecord(called) && isRecord(called.result) ? called.result.value : undefined);
  } finally {
    await session.send("Runtime.releaseObject", { objectId }).catch(() => undefined);
  }
}

/** Clic de ratón del CDP en el centro del elemento, tras revalidarlo. Devuelve `false` si ya no cumple el criterio. */
export async function clickDivRejectControl(
  session: PublicAuditCdpSessionV1,
  target: DivRejectControlTarget,
  viewport: PublicAuditV2Viewport | null,
): Promise<boolean> {
  const facts = await readDivRejectControlFacts(session, target);
  if (facts === null || facts.measure === null || !isDivRejectControlCandidate(facts, viewport)) return false;
  await clickAtCenter(session, facts.measure.box);
  return true;
}

/** Un clic de ratón del CDP en el centro de la caja. */
export async function clickAtCenter(
  session: PublicAuditCdpSessionV1,
  box: PublicAuditV2RejectControlMeasure["box"],
): Promise<void> {
  const { x, y, width, height } = box;
  const point = { x: x + width / 2, y: y + height / 2, button: "left", clickCount: 1 };
  await session.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
  await session.send("Input.dispatchMouseEvent", { type: "mousePressed", ...point });
  await session.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point });
}

function parseFacts(value: unknown): DivRejectControlFacts | null {
  if (!isRecord(value)) return null;
  const { textEqualsLabel, interactiveAncestor, disabled, cookieContainer, containerVisible, measure } = value;
  if (![textEqualsLabel, interactiveAncestor, disabled, cookieContainer, containerVisible].every((flag) => typeof flag === "boolean")) {
    return null;
  }
  const parsedMeasure = measure === null ? null : parseMeasure(measure);
  if (measure !== null && parsedMeasure === null) return null;
  return {
    textEqualsLabel: textEqualsLabel as boolean,
    interactiveAncestor: interactiveAncestor as boolean,
    disabled: disabled as boolean,
    cookieContainer: cookieContainer as boolean,
    containerVisible: containerVisible as boolean,
    measure: parsedMeasure,
  };
}

function parseMeasure(value: unknown): PublicAuditV2RejectControlMeasure | null {
  if (!isRecord(value) || !isRecord(value.box)) return null;
  const { x, y, width, height } = value.box;
  const numbers = [x, y, width, height, value.opacity];
  if (!numbers.every((item) => typeof item === "number" && Number.isFinite(item))) return null;
  if (typeof value.visibility !== "string" || typeof value.centerCovered !== "boolean") return null;
  return {
    box: { x: x as number, y: y as number, width: width as number, height: height as number },
    opacity: value.opacity as number,
    visibility: value.visibility,
    centerCovered: value.centerCovered,
  };
}

function readValue(value: unknown): string | null {
  if (!isRecord(value) || typeof value.value !== "string") return null;
  return value.value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
