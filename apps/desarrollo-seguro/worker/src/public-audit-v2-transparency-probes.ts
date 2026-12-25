/**
 * Comprobaciones de Transparencia que necesitan cargas propias, en contextos nuevos y con la misma puerta de peticiones:
 * el enlace a la política (`TR-A2`, solo del mismo sitio) y el tamaño y formato de aceptar frente a rechazar (`TR-B3`,
 * dos cargas independientes por cada ancho). No pulsan nada. Lo que no se llega a comprobar queda `null`.
 */
import type { BrowserContext, Locator, Page } from "playwright";

export type PublicAuditV2TransparencyControl = { role: "button" | "link"; text: string };
export type PublicAuditV2TransparencyProbeInput = {
  /** `truncated`: la carga agotó su cupo de peticiones o bytes, así que lo visto puede estar incompleto. */
  openContext(viewport: { width: number; height: number }): Promise<{ context: BrowserContext; truncated(): boolean }>;
  targetUrl: string;
  /** `null`: no hay enlace que comprobar. */
  privacyUrl: string | null;
  /** `null`: no hay aceptar y rechazar en la primera capa que comparar. */
  controls: { accept: PublicAuditV2TransparencyControl; reject: PublicAuditV2TransparencyControl } | null;
  budgetMs: number;
  signal: AbortSignal;
};

const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const LOADS_PER_VIEWPORT = 2;
const MAX_LOAD_MS = 10_000;
/** Respuestas que pueden ser un bloqueo a nuestro navegador y no un documento roto. */
const BLOCKED_STATUSES: ReadonlySet<number> = new Set([401, 403, 407, 429, 451, 503]);

export async function probePublicAuditV2Transparency(input: PublicAuditV2TransparencyProbeInput): Promise<{
  privacyResponse: "ok" | "failed" | null;
  rejectLessVisible: boolean | null;
}> {
  const deadline = performance.now() + input.budgetMs;
  const remaining = () => Math.min(MAX_LOAD_MS, deadline - performance.now());
  const privacyResponse = input.privacyUrl === null ? null : await inContext(input, VIEWPORTS[1], remaining,
    (page, timeout) => checkDocument(page, input.privacyUrl!, timeout));
  const controls = input.controls;
  return { privacyResponse, rejectLessVisible: controls === null ? null : await compareControls(input, controls, remaining) };
}

async function inContext<T>(
  input: PublicAuditV2TransparencyProbeInput,
  viewport: { width: number; height: number },
  remaining: () => number,
  work: (page: Page, timeout: number) => Promise<T>,
): Promise<T | null> {
  const timeout = remaining();
  if (timeout <= 0 || input.signal.aborted) return null;
  let context: BrowserContext | undefined;
  try {
    const opened = await input.openContext(viewport);
    context = opened.context;
    const result = await work(await context.newPage(), timeout);
    // Una carga recortada no afirma nada: sin estilos o sin contenido parecería un defecto del sitio.
    return opened.truncated() ? null : result;
  } catch {
    return null;
  } finally {
    await context?.close().catch(() => undefined);
  }
}

async function checkDocument(page: Page, url: string, timeout: number): Promise<"ok" | "failed" | null> {
  const response = await page.goto(url, { waitUntil: "load", timeout });
  if (response === null || BLOCKED_STATUSES.has(response.status())) return null;
  if (response.status() >= 400) return "failed";
  // Un PDF u otro tipo que no es HTML cuenta como documento servido.
  if (!(response.headers()["content-type"] ?? "").includes("html")) return "ok";
  return (await page.locator("body").innerText({ timeout })).trim() === "" ? "failed" : "ok";
}

/** `true` si en algún ancho rechazar se ve menos en las dos cargas; `false` solo si las cuatro cargas lo descartan. */
async function compareControls(
  input: PublicAuditV2TransparencyProbeInput,
  controls: NonNullable<PublicAuditV2TransparencyProbeInput["controls"]>,
  remaining: () => number,
): Promise<boolean | null> {
  let complete = true;
  for (const viewport of VIEWPORTS) {
    const loads: (boolean | null)[] = [];
    for (let load = 0; load < LOADS_PER_VIEWPORT; load += 1) {
      loads.push(await inContext(input, viewport, remaining, async (page, timeout) => {
        await page.goto(input.targetUrl, { waitUntil: "load", timeout });
        return rejectIsLessVisible(page, controls, timeout);
      }));
    }
    if (loads.every((result) => result === true)) return true;
    complete &&= loads.every((result) => result === false);
  }
  return complete ? false : null;
}

async function rejectIsLessVisible(
  page: Page,
  { accept, reject }: NonNullable<PublicAuditV2TransparencyProbeInput["controls"]>,
  timeout: number,
): Promise<boolean | null> {
  const [accepting, rejecting] = [await measure(page, accept, timeout), await measure(page, reject, timeout)];
  if (accepting === null || rejecting === null) return null;
  return (accepting.filled && !rejecting.filled) || rejecting.area < accepting.area / 2;
}

/** Área y formato de un control, solo si hay exactamente uno visible con ese nombre. */
async function measure(page: Page, control: PublicAuditV2TransparencyControl, timeout: number) {
  const inFrames = () => page.frames().map((frame) =>
    frame.getByRole(control.role, { name: control.text, exact: true }).filter({ visible: true }));
  await page.getByRole(control.role, { name: control.text, exact: true }).first()
    .waitFor({ state: "visible", timeout: Math.min(timeout, 3_000) }).catch(() => undefined);
  const found: Locator[] = [];
  for (const locator of inFrames()) {
    for (let index = 0; index < await locator.count(); index += 1) found.push(locator.nth(index));
  }
  if (found.length !== 1) return null;
  const box = await found[0]!.boundingBox();
  if (box === null) return null;
  const filled = await found[0]!.evaluate((element) => {
    const style = getComputedStyle(element);
    const transparent = /^(transparent|rgba\(.*,\s*0\))$/u.test(style.backgroundColor);
    const bordered = style.borderStyle !== "none" && parseFloat(style.borderTopWidth) > 0;
    return !transparent || style.backgroundImage !== "none" || bordered;
  });
  return { area: box.width * box.height, filled };
}
