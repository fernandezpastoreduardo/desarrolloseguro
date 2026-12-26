/**
 * Texto del aviso o muro y de su panel de preferencias. El panel se abre en una carga aparte, con un solo clic en
 * «Configurar» o «Ver nuestros socios»: nunca se pulsa «Aceptar», no se guarda nada y la carga se descarta. Los textos
 * solo existen en memoria; la política enlazada no se lee.
 */
import type { BrowserContext, Frame, Page } from "playwright";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import { listConsentContainerDomIds } from "./public-audit-v2-consent-container-context.js";
import { isPublicAuditV2PartnersLabel } from "./public-audit-v2-first-layer-offer.js";
import { PUBLIC_AUDIT_V2_LIST_ITEM_MARK } from "./public-audit-v2-transparency-declared.js";

const MAX_TEXT_CHARS = 100_000;
const MAX_STEP_MS = 10_000;
const MAX_CLICK_MS = 2_000;
const POLL_MS = 250;
const PRESS_AGAIN_MS = 1_500;
/** Lecturas seguidas iguales para dar el panel por asentado. */
const SETTLED_READS = 3;
/** Aunque el detector lo clasifique como «configurar», un botón con estas palabras no se pulsa. */
const NEVER_CLICKED = /acept|accept|permitir|allow|guardar|save|confirm|enviar|agree|consiento|pagar|suscri/iu;

type PanelControl = { role: "button" | "link"; text: string };

/** Avisos y paneles visibles: contenedores del catálogo de CMP o bloques que hablen de cookies o de socios. */
export async function readPublicAuditV2NoticeText(page: Page): Promise<string> {
  const texts: string[] = [];
  for (const frame of page.frames()) texts.push(...await readContainers(frame));
  return texts.join("\n").slice(0, MAX_TEXT_CHARS);
}

function readContainers(frame: Frame): Promise<string[]> {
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
    return outermost.map(marked);
  }, { containerIds: [...listConsentContainerDomIds()], mark: PUBLIC_AUDIT_V2_LIST_ITEM_MARK });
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

export type PublicAuditV2DeclaredPanelInput = {
  /** Dirección de la carga inicial. En ella no se pulsa nada. */
  url: string;
  control: PanelControl | null;
  /** Contexto de la carga aparte del panel. */
  openContext(): Promise<{ context: BrowserContext }>;
  budgetMs: number;
  signal: AbortSignal;
};

/** Paso en el que se quedó la lectura del panel: diagnóstico interno, sin contenido del sitio. */
export type PublicAuditV2DeclaredPanelStep = "control" | "context" | "navigation" | "button" | "click" | "new_text";
export type PublicAuditV2DeclaredPanel =
  | { status: "read"; text: string }
  | { status: "not_read"; reason: "time_limit" | "read_error" | "not_offered"; step: PublicAuditV2DeclaredPanelStep };

export async function readPublicAuditV2DeclaredPanel(input: PublicAuditV2DeclaredPanelInput): Promise<PublicAuditV2DeclaredPanel> {
  const { control } = input;
  if (control === null) return { status: "not_read", reason: "not_offered", step: "control" };
  const deadline = performance.now() + input.budgetMs;
  const remaining = () => input.signal.aborted ? 0 : Math.max(0, Math.min(MAX_STEP_MS, deadline - performance.now()));
  let step: PublicAuditV2DeclaredPanelStep = "context";
  const notRead = (reason: "time_limit" | "read_error") => ({ status: "not_read" as const, reason, step });
  let context: BrowserContext | undefined;
  try {
    if (remaining() === 0) return notRead("time_limit");
    context = (await input.openContext()).context;
    const page = await context.newPage();
    step = "navigation";
    // Basta el documento: el aviso se espera por su botón, no por el resto de la carga.
    await page.goto(input.url, { waitUntil: "domcontentloaded", timeout: Math.max(1, remaining()) });
    step = "button";
    const button = await waitForControl(page, control, remaining);
    if (button === null) return notRead("time_limit");
    const shown = new Set((await readPublicAuditV2NoticeText(page)).split("\n"));
    step = "click";
    const press = () => button.click({ timeout: Math.max(1, Math.min(remaining(), MAX_CLICK_MS)) });
    await press();
    step = "new_text";
    const text = await settledNewText(page, shown, remaining, async () => {
      // Sin nada nuevo no se abrió: el gestor puede no haber puesto aún su código en el botón.
      if (await button.isVisible()) await press();
    });
    // Sin texto nuevo no se abrió; si aún cambiaba al acabar el plazo, lo leído sería parcial.
    return text === null ? notRead("time_limit") : { status: "read", text };
  } catch (error) {
    return notRead(remaining() === 0 || (error instanceof Error && error.name === "TimeoutError") ? "time_limit" : "read_error");
  } finally {
    await context?.close().catch(() => undefined);
  }
}

/**
 * Lo que aparece al abrirlo, una vez deja de cambiar. Mientras no aparezca nada se vuelve a pedir con `pressAgain`.
 * `null`: no apareció o no se asentó a tiempo.
 */
async function settledNewText(
  page: Page,
  shown: ReadonlySet<string>,
  remaining: () => number,
  pressAgain: () => Promise<void>,
): Promise<string | null> {
  let previous = "";
  let unchanged = 0;
  let pressed = performance.now();
  while (remaining() > 0) {
    await page.waitForTimeout(Math.min(POLL_MS, Math.max(1, remaining())));
    const text = (await readPublicAuditV2NoticeText(page)).split("\n").filter((line) => !shown.has(line)).join("\n").trim();
    unchanged = text !== "" && text === previous ? unchanged + 1 : 0;
    if (unchanged >= SETTLED_READS) return text;
    previous = text;
    if (text === "" && performance.now() - pressed >= PRESS_AGAIN_MS) {
      await pressAgain();
      pressed = performance.now();
    }
  }
  return null;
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
