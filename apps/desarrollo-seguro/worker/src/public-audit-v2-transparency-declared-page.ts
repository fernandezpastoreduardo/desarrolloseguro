/**
 * Textos del propio sitio sobre lo que se comparte al aceptar: el aviso o muro, los documentos de cookies del mismo
 * origen que enlaza y su panel de preferencias. El panel se abre en una carga aparte, con un solo clic en «Configurar» o
 * «Ver nuestros socios»: nunca se pulsa «Aceptar», no se guarda nada y la carga se descarta. Los textos solo existen en
 * memoria.
 */
import type { BrowserContext, Frame, Page } from "playwright";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import { listConsentContainerDomIds } from "./public-audit-v2-consent-container-context.js";
import { isPublicAuditV2PartnersLabel } from "./public-audit-v2-first-layer-offer.js";
import { PUBLIC_AUDIT_V2_LIST_ITEM_MARK } from "./public-audit-v2-transparency-declared.js";

const MAX_TEXT_CHARS = 100_000;
const MAX_LINKED_DOCUMENTS = 2;
const MAX_DOCUMENT_CHARS = 2_000_000;
const MAX_STEP_MS = 10_000;
const PANEL_SETTLE_MS = 1_000;
const POLL_MS = 200;
/** Aunque el detector lo clasifique como «configurar», un botón con estas palabras no se pulsa. */
const NEVER_CLICKED = /acept|accept|permitir|allow|guardar|save|confirm|enviar|agree|consiento|pagar|suscri/iu;

export type PublicAuditV2NoticeText = {
  text: string;
  /** Documentos de cookies del mismo origen enlazados en el aviso. No salen del ejecutor. */
  cookieUrls: string[];
};

type PanelControl = { role: "button" | "link"; text: string };

export async function readPublicAuditV2NoticeText(page: Page): Promise<PublicAuditV2NoticeText> {
  const texts: string[] = [];
  const links: string[] = [];
  for (const frame of page.frames()) {
    const read = await readContainers(frame);
    texts.push(...read.texts);
    links.push(...read.links);
  }
  return { text: texts.join("\n").slice(0, MAX_TEXT_CHARS), cookieUrls: sameOriginDocuments(links, page.url()) };
}

/** Avisos y paneles visibles: contenedores del catálogo de CMP o bloques que hablen de cookies o de socios. */
function readContainers(frame: Frame): Promise<{ texts: string[]; links: string[] }> {
  return frame.evaluate(({ containerIds, mark }) => {
    const selector = 'dialog, [role="dialog"], [role="alertdialog"], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i]';
    const found = Array.from(document.querySelectorAll<HTMLElement>("*")).filter((element) =>
      element !== document.body && element !== document.documentElement &&
      (containerIds.includes(element.id.toLowerCase()) ||
        (element.matches(selector) && /cookie|socios|partners/iu.test(element.innerText ?? ""))) &&
      element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");
    const outermost = found.filter((element) => !found.some((other) => other !== element && other.contains(element)));
    // Las líneas que son elementos de una lista se marcan sin tocar la página.
    const marked = (element: HTMLElement): string => {
      const items = new Set(Array.from(element.querySelectorAll<HTMLElement>("li"), (item) => item.innerText.trim()));
      return element.innerText.split("\n").map((line) => items.has(line.trim()) && line.trim() !== "" ? mark + line.trim() : line)
        .join("\n");
    };
    return {
      texts: outermost.map(marked),
      links: outermost.flatMap((element) => Array.from(element.querySelectorAll<HTMLAnchorElement>("a[href]"))
        .filter((link) => /cookie/iu.test(`${link.textContent} ${link.getAttribute("href")}`))
        .map((link) => link.href)),
    };
  }, { containerIds: [...listConsentContainerDomIds()], mark: PUBLIC_AUDIT_V2_LIST_ITEM_MARK });
}

function sameOriginDocuments(links: readonly string[], pageUrl: string): string[] {
  const site = new URL(pageUrl);
  const documents = links.filter((href) => URL.canParse(href)).map((href) => new URL(href))
    .filter((link) => link.origin === site.origin && /^https?:$/u.test(link.protocol) &&
      (link.pathname !== site.pathname || link.search !== site.search))
    .map((link) => { link.hash = ""; return link.href; });
  return [...new Set(documents)].slice(0, MAX_LINKED_DOCUMENTS);
}

/** El control que abre el panel: «Configurar» y, sin él, la mención de los socios. `null`: no hay ninguno. */
export function publicAuditV2TransparencyPanelControl(
  nodes: readonly PublicAuditV2ConsentControlNode[] | null,
): PanelControl | null {
  const inNotice = (nodes ?? []).filter((node) => node.consentContainer === true && !NEVER_CLICKED.test(node.text ?? ""));
  // Sin «Aceptar» en el aviso no hay nada que declarar al pulsarlo: no se carga nada.
  if (!(nodes ?? []).some((node) => node.consentContainer === true &&
      analyzePublicAuditV2ConsentControls([node], null).classes[0] === "accept")) return null;
  const found = inNotice.find((node) => analyzePublicAuditV2ConsentControls([node], null).classes[0] === "configure") ??
    inNotice.find((node) => isPublicAuditV2PartnersLabel(node.text ?? ""));
  if (found?.text === undefined || found.text === null) return null;
  const { role, text } = found;
  return role === "button" || role === "link" ? { role, text } : null;
}

export type PublicAuditV2DeclaredReadInput = {
  /** Página de la carga inicial: desde ella se piden los documentos enlazados. No se pulsa nada en ella. */
  page: Page;
  cookieUrls: readonly string[];
  panelControl: PanelControl | null;
  /** Contexto de la carga aparte del panel. */
  openContext(): Promise<{ context: BrowserContext }>;
  budgetMs: number;
  signal: AbortSignal;
};

/** Lo que no se llega a leer queda fuera: el informe dice qué fuentes se leyeron. */
export async function readPublicAuditV2DeclaredSources(
  input: PublicAuditV2DeclaredReadInput,
): Promise<{ linkedTexts: string[]; panelText: string | null }> {
  const deadline = performance.now() + input.budgetMs;
  const remaining = () => input.signal.aborted ? 0 : Math.max(0, Math.min(MAX_STEP_MS, deadline - performance.now()));
  const linkedTexts: string[] = [];
  for (const url of input.cookieUrls) {
    const text = remaining() === 0 ? null : await readDocument(input.page, url, remaining());
    if (text !== null) linkedTexts.push(text);
  }
  const panelText = input.panelControl === null || remaining() === 0
    ? null : await readPanel(input, input.panelControl, remaining);
  return { linkedTexts, panelText };
}

/** Texto de un documento, una línea por bloque. Sin credenciales. `null`: no se pudo leer. */
function readDocument(page: Page, url: string, timeout: number): Promise<string | null> {
  return page.evaluate(async ({ address, limit, maximum, chars, mark }) => {
    try {
      const response = await fetch(address, { credentials: "omit", signal: AbortSignal.timeout(limit) });
      if (!response.ok || !/text\/(html|plain)/iu.test(response.headers.get("content-type") ?? "")) return null;
      const source = await response.text();
      if (source.length > maximum) return null;
      const parsed = new DOMParser().parseFromString(source, "text/html");
      parsed.querySelectorAll("script, style, noscript, template, nav, header, footer").forEach((element) => element.remove());
      parsed.querySelectorAll("p, li, div, h1, h2, h3, h4, h5, h6, tr, td, dt, dd, br, section, article")
        .forEach((element) => element.after("\n"));
      parsed.querySelectorAll("li").forEach((element) => element.prepend(mark));
      return (parsed.body?.textContent ?? "").slice(0, chars) || null;
    } catch {
      // La fuente no figura entre las leídas.
      return null;
    }
  }, {
    address: url, limit: Math.ceil(timeout), maximum: MAX_DOCUMENT_CHARS, chars: MAX_TEXT_CHARS,
    mark: PUBLIC_AUDIT_V2_LIST_ITEM_MARK,
  }).catch(() => null);
}

/** Carga aparte, un clic para abrir el panel y lectura de su texto. La carga se cierra sin guardar. */
async function readPanel(
  input: PublicAuditV2DeclaredReadInput,
  control: PanelControl,
  remaining: () => number,
): Promise<string | null> {
  let context: BrowserContext | undefined;
  try {
    context = (await input.openContext()).context;
    const page = await context.newPage();
    await page.goto(input.page.url(), { waitUntil: "load", timeout: remaining() });
    const button = await waitForControl(page, control, remaining);
    if (button === null) return null;
    const before = (await readPublicAuditV2NoticeText(page)).text;
    await button.click({ timeout: Math.max(1, Math.min(remaining(), 2_000)) });
    await page.waitForTimeout(Math.min(PANEL_SETTLE_MS, remaining()));
    const after = (await readPublicAuditV2NoticeText(page)).text;
    // Solo lo que aparece al abrirlo es del panel. Sin texto nuevo no se abrió: no cuenta como leído.
    const shown = new Set(before.split("\n"));
    return after.split("\n").filter((line) => !shown.has(line)).join("\n").trim() || null;
  } catch {
    return null;
  } finally {
    await context?.close().catch(() => undefined);
  }
}

async function waitForControl(page: Page, { role, text }: PanelControl, remaining: () => number) {
  while (remaining() > 0) {
    for (const frame of page.frames()) {
      const locator = frame.getByRole(role, { name: text, exact: true }).filter({ visible: true });
      if (await locator.count() === 1) return locator;
    }
    await page.waitForTimeout(Math.min(POLL_MS, Math.max(1, remaining())));
  }
  return null;
}
