/**
 * Confirmación de que no se localiza la política de privacidad (`TR-A1`, regla única de la spec): la portada recorrida
 * hasta el final, sin control que pudiera abrirla, en dos cargas concordantes y, si hay textos legales del mismo origen
 * (máximo dos), leídos completos sin apartado de privacidad. Ante cualquier duda, sin medir y con causa cerrada.
 */
import type { Page } from "playwright";
import { readPublicAuditV2TransparencyLinks, type PublicAuditV2TransparencyLinks } from "./public-audit-v2-transparency-links.js";

export const PUBLIC_AUDIT_V2_PRIVACY_UNKNOWN_CAUSES = [
  "page_incomplete", "page_not_walked", "clickable_control", "second_load_failed", "loads_disagree",
  "legal_link_external", "legal_link_over_limit", "legal_link_unread", "no_time",
] as const;

export type PublicAuditV2PrivacyProbe =
  | { outcome: "link" }
  | { outcome: "in_legal_text" }
  | { outcome: "absent"; legalTextsRead: boolean }
  | { outcome: "unknown"; cause: (typeof PUBLIC_AUDIT_V2_PRIVACY_UNKNOWN_CAUSES)[number] };

const MAX_LEGAL_DOCUMENTS = 2;
const MAX_DOCUMENT_CHARS = 2_000_000;
/** Menos texto que esto no es un documento leído entero: suele ser una página que se rellena después. */
const MIN_DOCUMENT_CHARS = 300;

type Input = {
  page: Page;
  pageComplete: boolean;
  /** La segunda carga, ya navegada. `null`: no se pudo cargar o quedó recortada. */
  secondLoad<T>(work: (page: Page) => Promise<T>): Promise<T | null>;
  remaining(): number;
};

export async function probePublicAuditV2PrivacyAbsence(input: Input): Promise<PublicAuditV2PrivacyProbe> {
  const unknown = (cause: (typeof PUBLIC_AUDIT_V2_PRIVACY_UNKNOWN_CAUSES)[number]) => ({ outcome: "unknown" as const, cause });
  if (!input.pageComplete) return unknown("page_incomplete");
  if (input.remaining() === 0) return unknown("no_time");
  const first = await walkAndRead(input.page, input.remaining());
  if (first.links.privacyLink === "link") return { outcome: "link" };
  // Un texto legal con la política basta: no exige las condiciones de la ausencia.
  let unread = false;
  for (const url of first.links.legalUrls.slice(0, MAX_LEGAL_DOCUMENTS)) {
    const found = input.remaining() === 0 ? null : await hasPrivacySection(input.page, url, input.remaining());
    if (found === true) return { outcome: "in_legal_text" };
    unread ||= found === null;
  }
  if (!first.walked) return unknown("page_not_walked");
  if (first.links.control) return unknown("clickable_control");
  const second = input.remaining() === 0 ? null : await input.secondLoad((page) => walkAndRead(page, input.remaining()));
  if (second === null) return unknown("second_load_failed");
  if (second.links.privacyLink === "link") return { outcome: "link" };
  if (!second.walked) return unknown("page_not_walked");
  if (second.links.control) return unknown("clickable_control");
  if (second.links.privacyLink !== first.links.privacyLink || !sameList(first.links, second.links)) return unknown("loads_disagree");
  if (first.links.unopenableLegal) return unknown("legal_link_external");
  if (first.links.legalUrls.length > MAX_LEGAL_DOCUMENTS) return unknown("legal_link_over_limit");
  if (unread) return unknown("legal_link_unread");
  return { outcome: "absent", legalTextsRead: first.links.privacyLink === "legal_links" };
}

function sameList(first: PublicAuditV2TransparencyLinks, second: PublicAuditV2TransparencyLinks): boolean {
  return first.unopenableLegal === second.unopenableLegal && first.legalUrls.join("\n") === second.legalUrls.join("\n");
}

async function walkAndRead(page: Page, timeout: number): Promise<{ walked: boolean; links: PublicAuditV2TransparencyLinks }> {
  const walked = await walkToEnd(page, timeout);
  return { walked, links: await readPublicAuditV2TransparencyLinks(page) };
}

/** Baja hasta el final para que aparezca lo que se carga al llegar, y vuelve arriba. `false`: no se llegó. */
function walkToEnd(page: Page, timeout: number): Promise<boolean> {
  return page.evaluate(async (limit) => {
    const deadline = performance.now() + limit;
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const atEnd = () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    try {
      while (performance.now() < deadline) {
        window.scrollBy({ top: window.innerHeight, behavior: "instant" });
        await pause(100);
        if (!atEnd()) continue;
        await pause(500);
        if (atEnd()) return true;
      }
      return false;
    } finally {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, Math.floor(timeout));
}

/**
 * Apartado de privacidad o protección de datos que además nombre al responsable y los derechos: la palabra sola no basta.
 * `null`: no se pudo leer entero.
 */
function hasPrivacySection(page: Page, url: string, timeout: number): Promise<boolean | null> {
  return page.evaluate(async ({ address, limit, maximum, minimum }) => {
    try {
      const response = await fetch(address, { credentials: "omit", signal: AbortSignal.timeout(limit) });
      if (!response.ok || !/text\/(html|plain)/iu.test(response.headers.get("content-type") ?? "")) return null;
      const source = await response.text();
      if (source.length > maximum) return null;
      const parsed = new DOMParser().parseFromString(source, "text/html");
      parsed.querySelectorAll("script, style, noscript, template").forEach((element) => element.remove());
      const text = (parsed.body?.textContent ?? "").replace(/\s+/gu, " ").trim();
      if (text.length < minimum) return null;
      const headings = [...parsed.querySelectorAll("title, h1, h2, h3, h4, h5, h6, strong, b, dt, summary, th")]
        .map((element) => element.textContent ?? "").join(" | ").replace(/[ \t\n]+/gu, " ");
      return /privacidad|privacy|privadesa|protecci[óo]n de (los )?datos|protecci[óo] de dades|data protection/iu.test(headings) &&
        /responsable|controller/iu.test(text) &&
        /derechos?(?! (reservados|de autor))|drets(?! reservats)|rights(?! reserved)/iu.test(text);
    } catch {
      // La causa (red, plazo, CORS) se resume en «no leído», que el diagnóstico registra.
      return null;
    }
  }, { address: url, limit: Math.ceil(timeout), maximum: MAX_DOCUMENT_CHARS, minimum: MIN_DOCUMENT_CHARS });
}
