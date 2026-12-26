/**
 * Comprobaciones de Transparencia posteriores a la lectura de la carga, sin pulsar nada:
 * - `TR-A2`: pide el documento de la política (mismo origen) desde la propia página. No es una carga de página.
 *   Sin credenciales, Chromium abre para ella una conexión aparte: si no sale, se repite dentro de un margen acotado.
 * - `TR-B3`: compara aceptar y rechazar a 390 y 1440 px en la carga inicial y, solo si ahí hay diferencia, en una única
 *   carga adicional. Cada ancho queda así confirmado en dos cargas independientes.
 * Lo que no se llega a comprobar queda `null`.
 */
import type { BrowserContext, Locator, Page } from "playwright";
import { probePublicAuditV2PrivacyAbsence, type PublicAuditV2PrivacyProbe } from "./public-audit-v2-transparency-privacy.js";

export type PublicAuditV2TransparencyControl = { role: "button" | "link"; text: string };
export type PublicAuditV2TransparencyProbeInput = {
  /** Página de la carga inicial, con el aviso abierto. */
  page: Page;
  /** Contexto de la única carga adicional. `truncated`: agotó su cupo, así que lo visto puede estar incompleto. */
  openContext(): Promise<{ context: BrowserContext; truncated(): boolean }>;
  /** `null`: no hay enlace que comprobar. */
  privacyUrl: string | null;
  /** `null`: hay enlace a la política o no se pudo leer. Si no, hay que confirmar que falta. */
  confirmAbsence: { pageComplete: boolean } | null;
  /** `null`: no hay aviso con aceptar y rechazar en la primera capa que comparar. */
  controls: { accept: PublicAuditV2TransparencyControl; reject: PublicAuditV2TransparencyControl } | null;
  budgetMs: number;
  signal: AbortSignal;
};

type Controls = NonNullable<PublicAuditV2TransparencyProbeInput["controls"]>;
type Profiles = (boolean | null)[];

const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const MAX_STEP_MS = 10_000;
const RESIZE_SETTLE_MS = 300;
/** El proxy de salida limita los túneles a la vez y cierra a los 5 s el que no tiene tráfico: eso se espera un hueco. */
const DOCUMENT_RETRY_MS = 5_000;
const DOCUMENT_RETRY_PAUSE_MS = 500;
/** Respuestas que pueden ser un bloqueo a nuestro navegador y no un documento roto. */
const BLOCKED_STATUSES: readonly number[] = [401, 403, 407, 429, 451, 503];

export async function probePublicAuditV2Transparency(input: PublicAuditV2TransparencyProbeInput): Promise<{
  privacyResponse: "ok" | "failed" | null;
  rejectLessVisible: boolean | null;
  privacyProbe: PublicAuditV2PrivacyProbe | null;
  /** La comprobación del enlace lanzó o agotó su plazo. */
  documentCheckFailed: boolean;
}> {
  const deadline = performance.now() + input.budgetMs;
  const remaining = () => Math.max(0, Math.min(MAX_STEP_MS, deadline - performance.now()));
  // El enlace primero: usa el cupo abierto para la carga inicial, antes de que la comparación abra el suyo.
  let documentCheckFailed = false;
  const privacyResponse = input.privacyUrl === null || remaining() === 0 || input.signal.aborted
    ? null
    : await checkDocumentWithRetry(input, input.privacyUrl, remaining).catch(() => { documentCheckFailed = true; return null; });
  const privacyProbe = input.confirmAbsence === null || input.signal.aborted ? null : await probePublicAuditV2PrivacyAbsence({
    page: input.page,
    pageComplete: input.confirmAbsence.pageComplete,
    secondLoad: (work) => loadAgain(input, remaining, work),
    remaining,
  });
  const rejectLessVisible = input.controls === null ? null : await compareControls(input, input.controls, remaining);
  return { privacyResponse, rejectLessVisible, privacyProbe, documentCheckFailed };
}

/** Solo se repite lo que lanza (la petición no obtuvo respuesta); una respuesta, sea cual sea, se da por buena. */
async function checkDocumentWithRetry(
  { page, signal }: PublicAuditV2TransparencyProbeInput,
  url: string,
  remaining: () => number,
): Promise<"ok" | "failed" | null> {
  const until = performance.now() + DOCUMENT_RETRY_MS;
  for (;;) {
    try {
      return await checkDocument(page, url, remaining());
    } catch (error) {
      if (signal.aborted || remaining() <= DOCUMENT_RETRY_PAUSE_MS || performance.now() + DOCUMENT_RETRY_PAUSE_MS >= until) {
        throw error;
      }
      await page.waitForTimeout(DOCUMENT_RETRY_PAUSE_MS);
    }
  }
}

async function checkDocument(page: Page, url: string, timeout: number): Promise<"ok" | "failed" | null> {
  return page.evaluate(async ({ address, limit, blocked }) => {
    // Sin credenciales: la comprobación no escribe ni envía cookies.
    const response = await fetch(address, { credentials: "omit", signal: AbortSignal.timeout(limit) });
    if (blocked.includes(response.status)) return null;
    if (response.status >= 400) return "failed";
    return (await response.text()).trim() === "" ? "failed" : "ok";
  }, { address: url, limit: Math.ceil(timeout), blocked: [...BLOCKED_STATUSES] });
}

/** `true` si en algún ancho rechazar se ve menos en las dos cargas; `false` solo si se descarta en ambos anchos. */
async function compareControls(
  input: PublicAuditV2TransparencyProbeInput,
  controls: Controls,
  remaining: () => number,
): Promise<boolean | null> {
  const initial = await measureProfiles(input.page, controls, remaining).catch(() => null);
  if (initial === null) return null;
  // Sin diferencia en la carga inicial ninguna confirmación puede detectarla: no se vuelve a cargar.
  if (!initial.includes(true)) return initial.every((result) => result === false) ? false : null;
  const second = await loadAgain(input, remaining, (page) => measureProfiles(page, controls, remaining));
  if (second === null) return null;
  const pairs = initial.map((result, index) => [result, second[index]]);
  if (pairs.some(([first, repeated]) => first === true && repeated === true)) return true;
  return pairs.every(([first, repeated]) => first === false && repeated === false) ? false : null;
}

async function loadAgain<T>(
  input: PublicAuditV2TransparencyProbeInput,
  remaining: () => number,
  work: (page: Page) => Promise<T>,
): Promise<T | null> {
  if (remaining() === 0 || input.signal.aborted) return null;
  let context: BrowserContext | undefined;
  try {
    const opened = await input.openContext();
    context = opened.context;
    const page = await context.newPage();
    await page.goto(input.page.url(), { waitUntil: "load", timeout: remaining() });
    const result = await work(page);
    // Una carga recortada no afirma nada: sin estilos parecería un defecto del sitio.
    return opened.truncated() ? null : result;
  } catch {
    return null;
  } finally {
    await context?.close().catch(() => undefined);
  }
}

/** Compara a cada ancho sin recargar y deja la página con el tamaño que tenía. */
async function measureProfiles(page: Page, controls: Controls, remaining: () => number): Promise<Profiles> {
  const original = page.viewportSize();
  const results: Profiles = [];
  try {
    for (const viewport of VIEWPORTS) {
      if (remaining() === 0) {
        results.push(null);
        continue;
      }
      await page.setViewportSize(viewport);
      await page.waitForTimeout(RESIZE_SETTLE_MS);
      results.push(await rejectIsLessVisible(page, controls, remaining()));
    }
  } finally {
    if (original !== null) await page.setViewportSize(original);
  }
  return results;
}

async function rejectIsLessVisible(page: Page, { accept, reject }: Controls, timeout: number): Promise<boolean | null> {
  const [accepting, rejecting] = [await measure(page, accept, timeout), await measure(page, reject, timeout)];
  if (accepting === null || rejecting === null) return null;
  return (accepting.filled && !rejecting.filled) || rejecting.area < accepting.area / 2;
}

/** Área y formato de un control, solo si hay exactamente uno visible con ese nombre. */
async function measure(page: Page, control: PublicAuditV2TransparencyControl, timeout: number) {
  await page.getByRole(control.role, { name: control.text, exact: true }).first()
    .waitFor({ state: "visible", timeout: Math.max(1, Math.min(timeout, 3_000)) }).catch(() => undefined);
  const found: Locator[] = [];
  for (const frame of page.frames()) {
    const locator = frame.getByRole(control.role, { name: control.text, exact: true }).filter({ visible: true });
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
