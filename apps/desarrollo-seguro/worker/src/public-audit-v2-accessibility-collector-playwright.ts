import type { Browser, CDPSession, Page } from "playwright";
import { isThirdPartyPrivacyHost, type PublicAuditAccessibilityCheckCodeV1, type PublicAuditAccessibilityProfileV1 } from "@desarrolloseguro/core";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import { installRequestGate, type PrivacyBrowserRequestLedger } from "./privacy-browser-request-recorder.js";
import { ACCESSIBILITY_LOAD_MAX_RECEIVED_BYTES, ACCESSIBILITY_LOAD_MAX_REQUESTS } from "./public-audit-v2-accessibility-budget.js";
import { evaluateAccessibilityLoadV1, type AccessibilityPageSnapshotV1 } from "./public-audit-v2-accessibility-load-evaluator.js";
import type { AccessibilityLoadRunnerV1 } from "./public-audit-v2-accessibility-profile-measurement.js";
import type {
  AccessibleNameSourceV1,
  PublicAuditAccessibilityElementV1,
  PublicAuditAccessibilityPageObservationV1,
} from "./public-audit-v2-accessibility-check-input.js";
import type { AccessibilityConfirmationLoadNumberV1 } from "./public-audit-v2-accessibility-confirmation-types.js";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";

/**
 * Colector de navegador de accesibilidad (tarea 5 de la spec, sección «Productor»). Es la única pieza que toca el
 * navegador. Una carga limpia por contexto: navegación `load`, sin clics ni pulsaciones, sin interacción con el
 * consentimiento. Contexto propio por carga, cerrado siempre.
 *
 * Lectura: en la página, la estructura (`lang`, `title`, elementos candidatos, atributos y ocultación). Por CDP, el
 * nombre accesible y su origen: se vincula cada elemento con su `backendNodeId` (la etiqueta debe coincidir en cada
 * posición) y se toma el nombre que calcula el árbol de accesibilidad de Chromium.
 *
 * Limitaciones: no lee iframes ni shadow DOM. Un origen de nombre que no se reconoce cuenta como `none`.
 */

/** Selector de los elementos que leen las comprobaciones (meta, imágenes, campos, enlaces y botones, y roles). */
export const ACCESSIBILITY_ELEMENT_SELECTOR = "meta, img, input, textarea, select, a, button, [role]";

/** Tope de elementos candidatos por carga. Pasarlo es un fallo de la carga, no una medición parcial. */
const MAX_ELEMENTS_PER_LOAD = 5000;
/** Lecturas que se intentan si el DOM cambia entre la lectura de la página y el enlace CDP (H5). */
const DOM_READ_ATTEMPTS = 3;
const DOM_MISMATCH_PREFIX = "accessibility_dom_mismatch:";
/** Mensaje de CDP cuando un nodo recién listado ya no está en el documento. */
const GONE_NODE_MESSAGE = "Could not find node with given id";
const CONSENT_STATE = "not_interacted";
/** Espera máxima tras `load` a que la página se pinte; nunca pasa del plazo de la carga. */
const RENDER_WAIT_MS = 8_000;
/** Tiempo sin que cambie el número de nodos para dar la página pintada por asentada. */
const RENDER_STABLE_MS = 500;
/** Pintada: hay texto o algún control visible. Una imagen o un indicador de carga solos no bastan. */
const PAINTED_EXPRESSION = `(document.body !== null && (document.body.innerText.trim() !== "" ||
  Array.from(document.querySelectorAll("input:not([type=hidden]), textarea, select, button, a[href]"))
    .some((element) => element.checkVisibility({ visibilityProperty: true }))))`;
const SETTLED_EXPRESSION = `(() => {
  const nodes = document.getElementsByTagName("*").length;
  const now = performance.now();
  if (window.__dsAccessibilitySettle?.nodes !== nodes) window.__dsAccessibilitySettle = { nodes, since: now };
  return ${PAINTED_EXPRESSION} && now - window.__dsAccessibilitySettle.since >= ${RENDER_STABLE_MS};
})()`;

export type AccessibilityLoadRunnerOptionsV1 = {
  readonly browser: Browser;
  /** URL de la página de inicio. */
  readonly targetUrl: string;
  /** Reloj en ms, para `measuredAt`. */
  readonly now: () => number;
  /** Plazo de cada carga en ms. Sin `DOMContentLoaded` dentro del plazo, la carga falla. */
  readonly timeoutMs: number;
};

/** Imagen transparente de 1x1: ninguna comprobación lee los recursos, y servirla vacía no dispara `onerror`. */
const EMPTY_GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export function createPlaywrightAccessibilityLoadRunner(options: AccessibilityLoadRunnerOptionsV1): AccessibilityLoadRunnerV1 {
  return (profile, loadNumber, codes) => measureLoad(options, profile, loadNumber, codes);
}

/**
 * Una carga, con su propio cupo de peticiones y bytes. Al agotarlo no falla: la puerta bloquea lo que sobra o se detiene
 * la carga, y se mide la página tal como quedó.
 */
async function measureLoad(
  options: AccessibilityLoadRunnerOptionsV1,
  profile: PublicAuditAccessibilityProfileV1,
  loadNumber: AccessibilityConfirmationLoadNumberV1,
  codes: readonly PublicAuditAccessibilityCheckCodeV1[],
) {
  const settings = PERFORMANCE_COLLECTOR_PROFILES[profile];
  const context = await options.browser.newContext({
    viewport: { width: settings.viewport.width, height: settings.viewport.height },
    isMobile: settings.isMobile,
    hasTouch: settings.hasTouch,
    acceptDownloads: false,
    serviceWorkers: "block",
  });
  try {
    // La misma puerta que la medición de rendimiento: solo lecturas a destinos públicos.
    const gate = new PrivacyBrowserRequestGate({
      requestedHostname: new URL(options.targetUrl).hostname,
      isThirdPartyHost: isThirdPartyPrivacyHost,
      maxRequests: ACCESSIBILITY_LOAD_MAX_REQUESTS,
    });
    await installRequestGate(context, gate, emptyRequestLedger());
    // Registrada después de la puerta, Playwright la ejecuta antes: estos recursos no salen a la red ni gastan cupo.
    await context.route("**/*", async (route) => {
      const type = route.request().resourceType();
      if (type === "image") await route.fulfill({ status: 200, contentType: "image/gif", body: EMPTY_GIF }).catch(() => undefined);
      else if (type === "media" || type === "font") await route.abort("blockedbyclient").catch(() => undefined);
      else await route.fallback().catch(() => undefined);
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    let receivedBytes = 0;
    let stopped = false;
    cdp.on("Network.dataReceived", (event: { encodedDataLength?: unknown }) => {
      const bytes = event.encodedDataLength;
      if (typeof bytes === "number" && Number.isFinite(bytes) && bytes > 0) receivedBytes += bytes;
      if (!stopped && receivedBytes > ACCESSIBILITY_LOAD_MAX_RECEIVED_BYTES) {
        stopped = true;
        void cdp.send("Page.stopLoading").catch(() => undefined);
      }
    });
    const observation = await navigate(page, options);
    const snapshot: AccessibilityPageSnapshotV1 =
      observation.status === "blocked"
        ? { observation, htmlLang: null, title: null, elements: [] }
        : await readSnapshot(page, cdp);
    return evaluateAccessibilityLoadV1(
      snapshot,
      {
        profile,
        loadNumber,
        requestedUrl: options.targetUrl,
        finalUrl: page.url(),
        measuredAt: new Date(options.now()).toISOString(),
        browser: { name: "Chromium", version: options.browser.version() },
        viewport: { width: settings.viewport.width, height: settings.viewport.height },
        consentState: CONSENT_STATE,
      },
      codes,
    );
  } finally {
    await context.close().catch(() => undefined);
  }
}

/**
 * Navega y decide si la página se puede ver. HTTP ≥ 400 (`server_error`) y una navegación sin respuesta (DNS, conexión,
 * TLS: `navigation_failed`) dejan la carga bloqueada (no evaluable). Sin `DOMContentLoaded` en el plazo, la carga falla;
 * si solo falta `load`, se mide lo que hay.
 */
async function navigate(page: Page, options: AccessibilityLoadRunnerOptionsV1): Promise<PublicAuditAccessibilityPageObservationV1> {
  const startedAt = Date.now();
  let response;
  try {
    response = await page.goto(options.targetUrl, { waitUntil: "domcontentloaded", timeout: options.timeoutMs });
  } catch (error) {
    if (isTimeout(error)) throw error;
    return { status: "blocked", reasonCode: "navigation_failed" };
  }
  if (response === null) throw new Error("accessibility_navigation_without_response");
  if (response.status() >= 400) return { status: "blocked", reasonCode: "server_error" };
  const remaining = Math.max(1, options.timeoutMs - (Date.now() - startedAt));
  await page.waitForLoadState("load", { timeout: remaining }).catch(() => undefined);
  await waitForRender(page, startedAt + options.timeoutMs);
  return { status: "observed" };
}

/**
 * Muchas páginas piden sus módulos o vistas después de `load` y muestran mientras una pantalla de carga. Se espera a la
 * red en calma y a que lo pintado se asiente; agotada la espera se lee lo que haya (la instantánea dice si está pintado).
 */
async function waitForRender(page: Page, loadDeadline: number): Promise<void> {
  const deadline = Math.min(loadDeadline, Date.now() + RENDER_WAIT_MS);
  const left = () => Math.max(1, deadline - Date.now());
  await page.waitForLoadState("networkidle", { timeout: left() }).catch(() => undefined);
  await page.waitForFunction(SETTLED_EXPRESSION, undefined, { timeout: left(), polling: 250 }).catch(() => undefined);
}

function emptyRequestLedger(): PrivacyBrowserRequestLedger {
  return { requestCount: 0, blockedRequestCount: 0, thirdPartyRequestHosts: new Set(), signalHosts: new Set(), overflow: false };
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

type RawElement = { tag: string; hidden: boolean; attributes: Record<string, string> };
type RawSnapshot = { htmlLang: string | null; title: string | null; elements: RawElement[]; painted?: boolean };
type CdpNode = { nodeName: string; backendNodeId: number; attributes?: string[] };
type CdpAxValue = { value?: string; sources?: CdpAxSource[] };
type CdpAxSource = { type?: string; attribute?: string; nativeSource?: string; superseded?: boolean; value?: unknown };
type CdpAxNode = { backendDOMNodeId?: number; ignored?: boolean; name?: CdpAxValue };

/**
 * Lee la página y la vincula con CDP. Si el DOM cambia entre la lectura y el enlace (un script de la página inserta o
 * quita un elemento), la discrepancia se relee hasta `DOM_READ_ATTEMPTS` veces (H5); solo si persiste, la carga falla
 * con el diagnóstico de la última lectura.
 */
export async function readSnapshot(page: Page, cdp: CDPSession): Promise<AccessibilityPageSnapshotV1> {
  await cdp.send("DOM.enable");
  await cdp.send("Accessibility.enable");
  const noticeObserved = (await page.evaluate(UNBLOCK_NOTICE_EXPRESSION) as number) > 0;
  let lastError: unknown;
  for (let attempt = 0; attempt < DOM_READ_ATTEMPTS; attempt += 1) {
    const raw = (await page.evaluate(READ_PAGE_EXPRESSION)) as RawSnapshot;
    if (raw.elements.length > MAX_ELEMENTS_PER_LOAD) throw new Error("accessibility_too_many_elements");
    try {
      const backendIds = await candidateBackendIds(cdp, raw.elements);
      return snapshotOf(raw, backendIds, await accessibleNamesByBackendId(cdp), noticeObserved);
    } catch (error) {
      if (!isDomMismatch(error)) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

function isDomMismatch(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith(DOM_MISMATCH_PREFIX);
}

export function snapshotOf(
  raw: RawSnapshot,
  backendIds: readonly number[],
  names: Map<number, CdpAxNode>,
  noticeObserved = false,
): AccessibilityPageSnapshotV1 {
  const elements: PublicAuditAccessibilityElementV1[] = raw.elements.map((element, position) => {
    const backendId = backendIds[position];
    const ax = backendId === undefined ? undefined : names.get(backendId);
    return {
      tag: element.tag,
      position,
      attributes: element.attributes,
      hidden: element.hidden || isExcludedFromAccessibilityTree(element.tag, ax),
      accessibleName: ax?.name?.value !== undefined && ax.name.value.length > 0 ? ax.name.value : null,
      nameSource: nameSourceOf(ax?.name),
    };
  });
  let needing = 0;
  let exposed = 0;
  raw.elements.forEach((element, position) => {
    if (element.hidden || !needsTreeNode(element)) return;
    needing += 1;
    const backendId = backendIds[position];
    if (!isExcludedFromAccessibilityTree(element.tag, backendId === undefined ? undefined : names.get(backendId))) exposed += 1;
  });
  return {
    observation: { status: "observed" },
    htmlLang: raw.htmlLang,
    title: raw.title,
    elements,
    ...(needing > 0 && exposed / needing < TREE_COVERAGE_MIN ? { treeUnavailable: true } : {}),
    ...(noticeObserved ? { noticeObserved: true } : {}),
    ...(raw.painted === false ? { notPainted: true } : {}),
  };
}

/** Fracción mínima de candidatos visibles que deben estar en el árbol de accesibilidad para evaluar nombres. */
export const TREE_COVERAGE_MIN = 0.5;

/**
 * Candidatos visibles que las comprobaciones de nombre esperan encontrar en el árbol: imágenes con alternativa (no
 * decorativas), campos, enlaces con destino y botones. Un `alt` vacío o `role=presentation` es decorativo a propósito.
 */
function needsTreeNode(element: RawElement): boolean {
  const { tag, attributes } = element;
  const role = (attributes.role ?? "").trim().toLowerCase();
  if (role === "presentation" || role === "none") return false;
  if (tag === "img") return attributes.alt !== "";
  if (tag === "input") return !["hidden", "submit", "button", "reset", "image"].includes((attributes.type ?? "text").toLowerCase());
  if (tag === "textarea" || tag === "select" || tag === "button") return true;
  if (tag === "a") return attributes.href !== undefined;
  return role === "button" || role === "link";
}

/**
 * Vincula cada candidato de la página con su nodo de CDP. `DOM.querySelectorAll` devuelve los nodos en orden de documento
 * (el árbol plano no lo garantiza: un hijo puede aparecer antes que su padre). La etiqueta de cada posición debe coincidir
 * con la de la página; cualquier desvío lanza, sin valores de la página en el mensaje.
 */
async function candidateBackendIds(cdp: CDPSession, expected: readonly RawElement[]): Promise<number[]> {
  const root = (await cdp.send("DOM.getDocument", { depth: 0 })) as { root: { nodeId: number } };
  const matched = (await cdp.send("DOM.querySelectorAll", {
    nodeId: root.root.nodeId,
    selector: ACCESSIBILITY_ELEMENT_SELECTOR,
  })) as { nodeIds: number[] };
  if (matched.nodeIds.length !== expected.length) {
    throw new Error(`${DOM_MISMATCH_PREFIX}count:${matched.nodeIds.length}/${expected.length}`);
  }
  const backendIds: number[] = [];
  for (const [index, nodeId] of matched.nodeIds.entries()) {
    const described = await describeCandidate(cdp, nodeId);
    if (described.node.nodeName.toLowerCase() !== expected[index]?.tag) {
      throw new Error(`${DOM_MISMATCH_PREFIX}tag:${index}`);
    }
    backendIds.push(described.node.backendNodeId);
  }
  return backendIds;
}

/**
 * Un nodo puede retirarse entre listarlo y describirlo (p. ej. un aviso que el sitio quita al cerrarse, cosa que provoca
 * el propio desbloqueo previo): es un cambio del DOM como cualquier otro y la lectura se repite.
 */
async function describeCandidate(cdp: CDPSession, nodeId: number): Promise<{ node: CdpNode }> {
  try {
    return (await cdp.send("DOM.describeNode", { nodeId, depth: 0 })) as { node: CdpNode };
  } catch (error) {
    if (error instanceof Error && error.message.includes(GONE_NODE_MESSAGE)) throw new Error(`${DOM_MISMATCH_PREFIX}gone`, { cause: error });
    throw error;
  }
}

async function accessibleNamesByBackendId(cdp: CDPSession): Promise<Map<number, CdpAxNode>> {
  const tree = (await cdp.send("Accessibility.getFullAXTree")) as { nodes: CdpAxNode[] };
  const byId = new Map<number, CdpAxNode>();
  for (const node of tree.nodes) {
    if (node.backendDOMNodeId !== undefined) byId.set(node.backendDOMNodeId, node);
  }
  return byId;
}

/**
 * Un elemento que Chromium excluye del árbol de accesibilidad (`ignored`) no se expone a una tecnología de apoyo: un fondo
 * inerte tras un diálogo modal, `aria-hidden`, un `img` con `alt` vacío. No tiene nombre porque no se anuncia, no porque
 * falte; se trata como oculto. Un elemento sin nodo en el árbol tampoco se anuncia (el fondo de un diálogo modal ni
 * siquiera aparece). `meta` nunca está en el árbol. Si menos de la mitad de los candidatos visibles tiene nodo, el
 * árbol no es utilizable y las comprobaciones de nombre quedan no evaluables (`snapshotOf`), nunca favorables.
 */
function isExcludedFromAccessibilityTree(tag: string, ax: CdpAxNode | undefined): boolean {
  return tag !== "meta" && (ax === undefined || ax.ignored === true);
}

/**
 * Última lectura de una carga desechable: un aviso abierto como diálogo modal vuelve inerte el resto de la página y el
 * navegador lo saca del árbol de accesibilidad. Sin pulsar nada del aviso, el `<dialog>` modal pasa a no modal
 * (`close()` y `show()`) y se retiran `inert` y `aria-hidden` de los contenedores hermanos de su rama. El contexto se cierra
 * al terminar la carga: nada de esto alcanza a las cookies, al consentimiento ni al rendimiento medidos en otras etapas.
 * Devuelve cuántos de esos diálogos se veían y hablaban de cookies, consentimiento o privacidad: sin ninguno no consta que
 * un aviso cubriera la página.
 */
const UNBLOCK_NOTICE_EXPRESSION = `(() => {
  const dialogs = Array.from(document.querySelectorAll("dialog[open], [role=dialog][aria-modal=true], [role=alertdialog]"));
  for (const dialog of dialogs) {
    if (dialog.localName === "dialog" && dialog.matches(":modal")) { dialog.close(); dialog.show(); }
    for (let node = dialog; node !== null && node.parentElement !== null; node = node.parentElement) {
      for (const sibling of Array.from(node.parentElement.children)) {
        if (sibling === node) continue;
        sibling.removeAttribute("inert");
        if (sibling.getAttribute("aria-hidden") === "true") sibling.removeAttribute("aria-hidden");
      }
    }
  }
  return dialogs.filter((dialog) => dialog.getClientRects().length > 0 && getComputedStyle(dialog).visibility !== "hidden" &&
    /cookie|consent|privacidad|privacy/i.test(dialog.textContent + " " + dialog.id + " " + dialog.className)).length;
})()`;

const ATTRIBUTE_NAME_SOURCES: ReadonlySet<string> = new Set(["alt", "aria-label", "aria-labelledby", "title", "placeholder"]);

/**
 * Origen del nombre, según la fuente que usó el árbol de accesibilidad. Una fuente no reconocida o sin nombre es `none`,
 * que nunca cuenta como alternativa identificada en los campos ni en las imágenes.
 */
export function nameSourceOf(name: CdpAxValue | undefined): AccessibleNameSourceV1 {
  if (name?.value === undefined || name.value.length === 0) return "none";
  const source = (name.sources ?? []).find((item) => item.superseded !== true && item.value !== undefined);
  if (source === undefined) return "none";
  if (source.attribute !== undefined && ATTRIBUTE_NAME_SOURCES.has(source.attribute)) {
    return source.attribute as AccessibleNameSourceV1;
  }
  if (source.type === "relatedElement" || source.nativeSource === "label" || source.nativeSource === "labelfor" || source.nativeSource === "labelwrapped") {
    return "label";
  }
  if (source.type === "contents") return "content";
  return "none";
}

/**
 * Lectura de la página en el navegador, como expresión de texto (igual que el colector de rendimiento). Devuelve los
 * elementos candidatos en orden de documento; los valores de atributos viajan solo en memoria.
 */
const READ_PAGE_EXPRESSION = `(() => {
  const selector = ${JSON.stringify(ACCESSIBILITY_ELEMENT_SELECTOR)};
  const isHidden = (element) => {
    for (let node = element; node !== null; node = node.parentElement) {
      if (node.hasAttribute("hidden") || getComputedStyle(node).display === "none") return true;
    }
    return getComputedStyle(element).visibility === "hidden";
  };
  const elements = Array.from(document.querySelectorAll(selector)).map((element) => {
    const attributes = {};
    for (const attribute of Array.from(element.attributes)) attributes[attribute.name.toLowerCase()] = attribute.value;
    return { tag: element.localName, hidden: isHidden(element), attributes };
  });
  // El title de un SVG no es el título de la página.
  const titleElement = Array.from(document.querySelectorAll("title"))
    .find((element) => element.namespaceURI === "http://www.w3.org/1999/xhtml") ?? null;
  return {
    htmlLang: document.documentElement.getAttribute("lang"),
    title: titleElement === null ? null : titleElement.textContent,
    elements,
    painted: ${PAINTED_EXPRESSION},
  };
})()`;
