/**
 * Lectura en la página para Transparencia. Solo lee: no pulsa, no navega y no hace ninguna petición. La copia de la
 * lista de proveedores se toma de la respuesta que el propio sitio pidió, se guarda en memoria hasta reducirla a
 * recuentos y no se escribe en disco, diagnósticos ni salida (decisión 20 de la spec).
 */
import type { Page, Response } from "playwright";
import { readPublicAuditV2FirstLayerToggles } from "./public-audit-v2-transparency-toggles.js";
import { readPublicAuditV2NoticeText } from "./public-audit-v2-transparency-declared-page.js";
import { readPublicAuditV2TransparencyLinks } from "./public-audit-v2-transparency-links.js";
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

/** Lecturas de la página que pueden fallar por separado. Cada fallo se registra: nunca se traga sin más. */
export type PublicAuditV2TransparencyInput =
  "privacy_links" | "reject_wording" | "tc_string" | "toggles" | "tcf_presence" | "partners_wording" | "notice_text";
export type PublicAuditV2TransparencyUnread = { input: PublicAuditV2TransparencyInput; failure: "timeout" | "error" };

type PageReading = Pick<PublicAuditV2TransparencyPageFacts,
  "privacyLink" | "rejectWordingVisible" | "tcString" | "firstLayerToggles" | "tcfPresent" | "partnersMentioned" |
  "noticeFailure"> & {
    /** Enlace del mismo sitio que se puede comprobar. No sale del ejecutor. */
    privacyUrl: string | null;
    /** Texto del aviso. No sale del ejecutor. */
    noticeText: string | null;
    unread: PublicAuditV2TransparencyUnread[];
  };

export async function readPublicAuditV2TransparencyPage(page: Page): Promise<PageReading> {
  const unread: PublicAuditV2TransparencyUnread[] = [];
  const attempt = <T>(input: PublicAuditV2TransparencyInput, work: Promise<T>): Promise<T | null> =>
    withTimeout<T | null>(work.catch(() => { unread.push({ input, failure: "error" }); return null; }), null,
      () => unread.push({ input, failure: "timeout" }));
  const [links, rejectWordingVisible, tcString, firstLayerToggles, tcfPresent, partnersMentioned, notice] = await Promise.all([
    attempt("privacy_links", readPublicAuditV2TransparencyLinks(page)),
    attempt("reject_wording", hasVisibleText(page, REJECT_WORDING)),
    attempt("tc_string", readTcString(page)),
    attempt("toggles", readPublicAuditV2FirstLayerToggles(page)),
    attempt("tcf_presence", readTcfPresence(page)),
    attempt("partners_wording", hasVisibleText(page, PARTNERS_WORDING)),
    attempt("notice_text", readPublicAuditV2NoticeText(page)),
  ]);
  return {
    privacyLink: links?.privacyLink ?? null,
    privacyUrl: links?.privacyUrl ?? null,
    rejectWordingVisible,
    tcString,
    firstLayerToggles,
    tcfPresent,
    partnersMentioned,
    noticeText: notice || null,
    noticeFailure: notReadReason(unread.find((entry) => entry.input === "notice_text")),
    unread,
  };
}

function notReadReason(unread: PublicAuditV2TransparencyUnread | undefined): "time_limit" | "read_error" | null {
  if (unread === undefined) return null;
  return unread.failure === "timeout" ? "time_limit" : "read_error";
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

async function withTimeout<T>(work: Promise<T>, fallback: T, onTimeout?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<T>((resolve) => { timer = setTimeout(() => { onTimeout?.(); resolve(fallback); }, READ_TIMEOUT_MS); });
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}
