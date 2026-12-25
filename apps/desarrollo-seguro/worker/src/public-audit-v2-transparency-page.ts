/**
 * Lectura en la página para Transparencia. Solo lee: no pulsa, no navega y no hace ninguna petición. La copia de la
 * lista de proveedores se toma de la respuesta que el propio sitio pidió, se guarda en memoria hasta reducirla a
 * recuentos y no se escribe en disco, diagnósticos ni salida (decisión 20 de la spec).
 */
import type { Page, Response } from "playwright";
import { readPublicAuditV2FirstLayerToggles } from "./public-audit-v2-transparency-toggles.js";
import type { PublicAuditV2TransparencyPageFacts } from "./public-audit-v2-transparency-reading.js";

const VENDOR_LIST_PATH = /vendor-?list[^/]*\.json$/iu;
const MAX_VENDOR_LIST_BYTES = 16 * 1024 * 1024;
const MAX_VENDOR_LIST_RESPONSES = 4;
const READ_TIMEOUT_MS = 5_000;

export type PublicAuditV2SiteVendorListWatch = { read(): Promise<unknown> };

/** Escucha las respuestas de la carga. Debe instalarse antes de navegar. */
export function watchPublicAuditV2SiteVendorList(page: Page): PublicAuditV2SiteVendorListWatch {
  const bodies: Promise<Buffer | null>[] = [];
  page.on("response", (response: Response) => {
    if (bodies.length >= MAX_VENDOR_LIST_RESPONSES || !response.ok() || !isVendorListUrl(response.url())) return;
    bodies.push(response.body().catch(() => null));
  });
  return {
    async read() {
      const lists = (await withTimeout(Promise.all(bodies), [])).map(parseList).filter((list) => list !== null);
      // Si el sitio carga varias, la de versión más alta.
      return lists.sort((left, right) => right.vendorListVersion - left.vendorListVersion)[0] ?? null;
    },
  };
}

function isVendorListUrl(url: string): boolean {
  return URL.canParse(url) && VENDOR_LIST_PATH.test(new URL(url).pathname);
}

function parseList(body: Buffer | null): { vendorListVersion: number } | null {
  if (body === null || body.length > MAX_VENDOR_LIST_BYTES) return null;
  try {
    const list: unknown = JSON.parse(body.toString("utf8"));
    const candidate = list as { vendorListVersion?: unknown; vendors?: unknown } | null;
    return typeof candidate?.vendorListVersion === "number" && typeof candidate.vendors === "object"
      ? candidate as { vendorListVersion: number }
      : null;
  } catch {
    return null;
  }
}

type PageReading = Pick<PublicAuditV2TransparencyPageFacts,
  "privacyLink" | "rejectWordingVisible" | "tcString" | "firstLayerToggles" | "tcfPresent" | "partnersMentioned"> & {
    /** Enlace del mismo sitio que se puede comprobar. No sale del ejecutor. */
    privacyUrl: string | null;
  };

export async function readPublicAuditV2TransparencyPage(page: Page): Promise<PageReading> {
  const [privacy, rejectWordingVisible, tcString, firstLayerToggles, tcfPresent, partnersMentioned] = await Promise.all([
    withTimeout(readPrivacyLink(page).catch(() => null), null),
    withTimeout(hasVisibleText(page, REJECT_WORDING).catch(() => null), null),
    withTimeout(readTcString(page).catch(() => null), null),
    withTimeout(readPublicAuditV2FirstLayerToggles(page).catch(() => null), null),
    withTimeout(readTcfPresence(page).catch(() => null), null),
    withTimeout(hasVisibleText(page, PARTNERS_WORDING).catch(() => null), null),
  ]);
  return {
    privacyLink: privacy?.privacyLink ?? null,
    privacyUrl: privacy?.privacyUrl ?? null,
    rejectWordingVisible,
    tcString,
    firstLayerToggles,
    tcfPresent,
    partnersMentioned,
  };
}

const LEGAL_DOCUMENT_LINK = /aviso legal|legal notice|informaci[óo]n legal|t[ée]rminos|condiciones (de uso|legales)|terms|mentions l[ée]gales|impressum|rgpd|gdpr/iu;

async function readPrivacyLink(page: Page): Promise<Pick<PageReading, "privacyLink" | "privacyUrl">> {
  const links = 'a[href*="priva" i], a:has-text("privacidad"), a:has-text("privacy"), a:has-text("protección de datos")';
  let mentioned = false;
  for (const frame of page.frames()) {
    const found = frame.locator(links);
    if (await found.count() > 0) {
      const href = await found.first().evaluate((element) => (element as HTMLAnchorElement).href);
      return { privacyLink: "link", privacyUrl: sameOriginDocument(href, page.url()) };
    }
    mentioned ||= await frame.getByText(/privacidad|privacy/iu).count() > 0;
  }
  // La política puede estar dentro de un texto legal que no abrimos: entonces no se afirma que falte.
  for (const frame of page.frames()) {
    mentioned ||= await frame.locator("a").filter({ hasText: LEGAL_DOCUMENT_LINK }).count() > 0;
  }
  return { privacyLink: mentioned ? "mention_without_link" : "absent", privacyUrl: null };
}

/** Solo un documento del mismo origen: se pide desde la propia página y no añade peticiones a terceros. */
function sameOriginDocument(href: string, pageUrl: string): string | null {
  if (!URL.canParse(href)) return null;
  const [link, site] = [new URL(href), new URL(pageUrl)];
  const samePage = link.pathname === site.pathname && link.search === site.search;
  return link.origin === site.origin && !samePage && /^https?:$/u.test(link.protocol) ? link.href : null;
}

const PARTNERS_WORDING = /\d[\d.,]*\s+(socios|partners|proveedores|vendors|colaboradores)|(nuestros|our)\s+(socios|partners|proveedores|vendors|colaboradores)/iu;
const REJECT_WORDING = /rechaz|reject|deneg|deny|decline|refus|ablehn|rifiut|sin aceptar|without accepting|solo (las |cookies )?(necesarias|esenciales)|only (necessary|essential)|(necessary|essential)( cookies)? only/iu;

async function hasVisibleText(page: Page, wording: RegExp): Promise<boolean> {
  for (const frame of page.frames()) {
    if (await frame.getByText(wording).filter({ visible: true }).count() > 0) return true;
  }
  return false;
}

/** La API del TCF, en la página o en el marco localizador que la anuncia. */
async function readTcfPresence(page: Page): Promise<boolean> {
  if (page.frames().some((frame) => frame.name() === "__tcfapiLocator")) return true;
  return page.evaluate(() => typeof (window as unknown as { __tcfapi?: unknown }).__tcfapi === "function");
}

/** Cadena TC que la CMP del sitio entrega a cualquier script (CMP API v2, `addEventListener`), antes de elegir. */
function readTcString(page: Page): Promise<string | null> {
  return page.evaluate(() => new Promise<string | null>((resolve) => {
    const api = (window as unknown as { __tcfapi?: (...input: unknown[]) => void }).__tcfapi;
    if (typeof api !== "function") return resolve(null);
    setTimeout(() => resolve(null), 1_000);
    api("addEventListener", 2, (data: { tcString?: unknown; listenerId?: unknown; gdprApplies?: unknown } | null, success: boolean) => {
      if (!success || data === null || data.gdprApplies === false || typeof data.tcString !== "string" || data.tcString === "") return;
      resolve(data.tcString.slice(0, 16_384));
      setTimeout(() => api("removeEventListener", 2, () => undefined, data.listenerId), 0);
    });
  }));
}

async function withTimeout<T>(work: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<T>((resolve) => { timer = setTimeout(() => resolve(fallback), READ_TIMEOUT_MS); });
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}
