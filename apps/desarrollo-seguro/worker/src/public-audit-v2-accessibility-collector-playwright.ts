import type { Browser, CDPSession, Page } from "playwright";
import { isThirdPartyPrivacyHost, type PublicAuditAccessibilityCheckCodeV1, type PublicAuditAccessibilityProfileV1 } from "@desarrolloseguro/core";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import { installRequestGate, type PrivacyBrowserRequestLedger } from "./privacy-browser-request-recorder.js";
import { ACCESSIBILITY_LOAD_MAX_REQUESTS, ACCESSIBILITY_STAGE_BUDGET } from "./public-audit-v2-accessibility-budget.js";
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
const CONSENT_STATE = "not_interacted";
const NAV_ERROR_FALLBACK_REASON = "server_error";

export type AccessibilityLoadRunnerOptionsV1 = {
  readonly browser: Browser;
  /** URL de la página de inicio. */
  readonly targetUrl: string;
  /** Reloj en ms, para `measuredAt`. */
  readonly now: () => number;
  /** Tiempo límite de navegación en ms. Si se agota, la carga falla y el perfil queda `not_measured_failed`. */
  readonly timeoutMs: number;
};

/** Consumo de la etapa, compartido por todas sus cargas (H3). Lo crea un solo `createPlaywrightAccessibilityLoadRunner`. */
type StageUsageV1 = { requests: number; receivedBytes: number };

export const ACCESSIBILITY_REQUEST_BUDGET_ERROR = "accessibility_request_budget_exceeded";
export const ACCESSIBILITY_BYTE_BUDGET_ERROR = "accessibility_byte_budget_exceeded";

export function createPlaywrightAccessibilityLoadRunner(options: AccessibilityLoadRunnerOptionsV1): AccessibilityLoadRunnerV1 {
  const usage: StageUsageV1 = { requests: 0, receivedBytes: 0 };
  return (profile, loadNumber, codes) => measureLoad(options, usage, profile, loadNumber, codes);
}

/**
 * Una carga. Peticiones y bytes cuentan contra el presupuesto de la etapa: el cupo de la puerta es el que queda. Si la
 * carga desborda (peticiones o bytes), lanza y el perfil queda «No evaluada»; nunca se evalúa una página incompleta.
 */
async function measureLoad(
  options: AccessibilityLoadRunnerOptionsV1,
  usage: StageUsageV1,
  profile: PublicAuditAccessibilityProfileV1,
  loadNumber: AccessibilityConfirmationLoadNumberV1,
  codes: readonly PublicAuditAccessibilityCheckCodeV1[],
) {
  if (usage.requests >= ACCESSIBILITY_STAGE_BUDGET.maxRequests) throw new Error(ACCESSIBILITY_REQUEST_BUDGET_ERROR);
  const settings = PERFORMANCE_COLLECTOR_PROFILES[profile];
  const context = await options.browser.newContext({
    viewport: { width: settings.viewport.width, height: settings.viewport.height },
    isMobile: settings.isMobile,
    hasTouch: settings.hasTouch,
    acceptDownloads: false,
    serviceWorkers: "block",
  });
  try {
    // La misma puerta que la medición de rendimiento: solo lecturas a destinos públicos. Su cupo es el de la carga, sin
    // pasar del que queda en la etapa.
    const gate = new PrivacyBrowserRequestGate({
      requestedHostname: new URL(options.targetUrl).hostname,
      isThirdPartyHost: isThirdPartyPrivacyHost,
      maxRequests: Math.min(ACCESSIBILITY_LOAD_MAX_REQUESTS, ACCESSIBILITY_STAGE_BUDGET.maxRequests - usage.requests),
    });
    await installRequestGate(context, gate, emptyRequestLedger());
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    cdp.on("Network.dataReceived", (event: { encodedDataLength?: unknown }) => {
      // Un tamaño que no es un número finito no se puede contar: se trata como desbordamiento (fallo cerrado).
      const bytes = event.encodedDataLength;
      usage.receivedBytes += typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0 ? bytes : Number.POSITIVE_INFINITY;
    });
    let observation: PublicAuditAccessibilityPageObservationV1;
    try {
      observation = await navigate(page, options);
    } finally {
      usage.requests += gate.getRequestCount();
    }
    assertWithinStageBudget(gate, usage);
    const snapshot: AccessibilityPageSnapshotV1 =
      observation.status === "blocked"
        ? { observation, htmlLang: null, title: null, elements: [] }
        : await readSnapshot(page, cdp);
    assertWithinStageBudget(gate, usage);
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
 * Navega y decide si la página se puede ver. HTTP ≥ 400 y fallos de red distintos del tiempo límite dejan la carga
 * bloqueada (no evaluable). El tiempo límite se propaga como error de la carga.
 */
async function navigate(page: Page, options: AccessibilityLoadRunnerOptionsV1): Promise<PublicAuditAccessibilityPageObservationV1> {
  let response;
  try {
    response = await page.goto(options.targetUrl, { waitUntil: "load", timeout: options.timeoutMs });
  } catch (error) {
    if (isTimeout(error)) throw error;
    return { status: "blocked", reasonCode: NAV_ERROR_FALLBACK_REASON };
  }
  if (response === null) throw new Error("accessibility_navigation_without_response");
  if (response.status() >= 400) return { status: "blocked", reasonCode: "server_error" };
  return { status: "observed" };
}

/** Desbordamiento de la puerta (peticiones) o de bytes de la etapa: la carga no es evaluable. */
function assertWithinStageBudget(gate: PrivacyBrowserRequestGate, usage: StageUsageV1): void {
  if (gate.hasExceededBudget() || usage.requests > ACCESSIBILITY_STAGE_BUDGET.maxRequests) {
    throw new Error(ACCESSIBILITY_REQUEST_BUDGET_ERROR);
  }
  if (usage.receivedBytes > ACCESSIBILITY_STAGE_BUDGET.maxReceivedBytes) throw new Error(ACCESSIBILITY_BYTE_BUDGET_ERROR);
}

function emptyRequestLedger(): PrivacyBrowserRequestLedger {
  return { requestCount: 0, blockedRequestCount: 0, thirdPartyRequestHosts: new Set(), signalHosts: new Set(), overflow: false };
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

type RawElement = { tag: string; hidden: boolean; attributes: Record<string, string> };
type RawSnapshot = { htmlLang: string | null; title: string | null; elements: RawElement[] };
type CdpNode = { nodeName: string; backendNodeId: number; attributes?: string[] };
type CdpAxValue = { value?: string; sources?: CdpAxSource[] };
type CdpAxSource = { type?: string; attribute?: string; nativeSource?: string; superseded?: boolean; value?: unknown };
type CdpAxNode = { backendDOMNodeId?: number; name?: CdpAxValue };

/**
 * Lee la página y la vincula con CDP. Si el DOM cambia entre la lectura y el enlace (un script de la página inserta o
 * quita un elemento), la discrepancia se relee hasta `DOM_READ_ATTEMPTS` veces (H5); solo si persiste, la carga falla
 * con el diagnóstico de la última lectura.
 */
async function readSnapshot(page: Page, cdp: CDPSession): Promise<AccessibilityPageSnapshotV1> {
  await cdp.send("DOM.enable");
  await cdp.send("Accessibility.enable");
  let lastError: unknown;
  for (let attempt = 0; attempt < DOM_READ_ATTEMPTS; attempt += 1) {
    const raw = (await page.evaluate(READ_PAGE_EXPRESSION)) as RawSnapshot;
    if (raw.elements.length > MAX_ELEMENTS_PER_LOAD) throw new Error("accessibility_too_many_elements");
    try {
      const backendIds = await candidateBackendIds(cdp, raw.elements);
      return snapshotOf(raw, backendIds, await accessibleNamesByBackendId(cdp));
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

function snapshotOf(
  raw: RawSnapshot,
  backendIds: readonly number[],
  names: Map<number, CdpAxNode>,
): AccessibilityPageSnapshotV1 {
  const elements: PublicAuditAccessibilityElementV1[] = raw.elements.map((element, position) => {
    const backendId = backendIds[position];
    const ax = backendId === undefined ? undefined : names.get(backendId);
    return {
      tag: element.tag,
      position,
      attributes: element.attributes,
      hidden: element.hidden,
      accessibleName: ax?.name?.value !== undefined && ax.name.value.length > 0 ? ax.name.value : null,
      nameSource: nameSourceOf(ax?.name),
    };
  });
  return {
    observation: { status: "observed" },
    htmlLang: raw.htmlLang,
    title: raw.title,
    elements,
  };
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
    const described = (await cdp.send("DOM.describeNode", { nodeId, depth: 0 })) as { node: CdpNode };
    if (described.node.nodeName.toLowerCase() !== expected[index]?.tag) {
      throw new Error(`${DOM_MISMATCH_PREFIX}tag:${index}`);
    }
    backendIds.push(described.node.backendNodeId);
  }
  return backendIds;
}

async function accessibleNamesByBackendId(cdp: CDPSession): Promise<Map<number, CdpAxNode>> {
  const tree = (await cdp.send("Accessibility.getFullAXTree")) as { nodes: CdpAxNode[] };
  const byId = new Map<number, CdpAxNode>();
  for (const node of tree.nodes) {
    if (node.backendDOMNodeId !== undefined) byId.set(node.backendDOMNodeId, node);
  }
  return byId;
}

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
  const titleElement = document.querySelector("title");
  return {
    htmlLang: document.documentElement.getAttribute("lang"),
    title: titleElement === null ? null : titleElement.textContent,
    elements,
  };
})()`;
