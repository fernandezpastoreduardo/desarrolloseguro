/**
 * Enlaces y controles de una página para `TR-A1` (spec public-audit-v2-transparency.md). Solo lee: incluye lo oculto en
 * menús y marcos, y no pulsa nada.
 */
import type { Page } from "playwright";

export type PublicAuditV2TransparencyLinks = {
  /** `link`: enlace a la política. `legal_links`: sin él, hay textos legales o de cookies. */
  privacyLink: "link" | "legal_links" | "no_links";
  /** Enlace del mismo origen que se puede comprobar. No sale del ejecutor. */
  privacyUrl: string | null;
  /** Textos legales o de cookies del mismo origen que se pueden pedir, sin repetir. No salen del ejecutor. */
  legalUrls: string[];
  /** Algún texto legal está en otro origen o no es un documento que se pueda pedir. */
  unopenableLegal: boolean;
  /** Hay un control pulsable sin enlace que podría abrir la política. */
  control: boolean;
};

const PRIVACY_TEXT = /privacidad|privacy|privadesa|protecci[óo]n de (los )?datos|protecci[óo] de dades|data protection/iu;
const PRIVACY_HREF = /priva/iu;
const LEGAL_TEXT = /aviso legal|av[íi]s legal|legal|cookies|t[ée]rminos|condiciones (de uso|legales|generales)|terms|impressum|mentions l[ée]gales|rgpd|gdpr/iu;
const LEGAL_PATH = /legal|cookie|terminos|terms|condiciones|impressum|rgpd|gdpr/iu;
const CONTROL_TEXT = /privacidad|privacy|privadesa|protecci[óo]n de (los )?datos|legal|pol[íi]tica|policy|rgpd|gdpr|condiciones|t[ée]rminos|terms/iu;
/** Un texto más largo es un párrafo, no un rótulo pulsable. */
const MAX_LABEL_CHARS = 80;
const CONTROLS = 'button, [role="button"], [role="link"]:not([href]), a:not([href]), a[href=""], a[href="#"], ' +
  'a[href^="javascript:" i], input[type="button"], input[type="submit"], summary, [onclick]';

export async function readPublicAuditV2TransparencyLinks(page: Page): Promise<PublicAuditV2TransparencyLinks> {
  const links: { href: string; text: string }[] = [];
  let control = false;
  for (const frame of page.frames()) {
    links.push(...await frame.locator("a[href]").evaluateAll((elements) => elements.flatMap((element) => {
      const raw = element.getAttribute("href")!.trim();
      if (raw === "" || raw === "#" || /^(javascript|mailto|tel):/iu.test(raw)) return [];
      const label = [element.textContent, element.getAttribute("aria-label"), element.getAttribute("title")];
      return [{ href: (element as HTMLAnchorElement).href, text: label.join(" ").replace(/\s+/gu, " ") }];
    })));
    control ||= await frame.locator(CONTROLS).evaluateAll((elements, source) => {
      const wording = new RegExp(source, "iu");
      return elements.some((element) => wording.test([element.textContent, element.getAttribute("aria-label"),
        element.getAttribute("title"), element.getAttribute("value")].join(" ").replace(/\s+/gu, " ")));
    }, CONTROL_TEXT.source);
    // Un enlace ofuscado no es `a` ni control: solo lo delata el cursor.
    control ||= await frame.getByText(CONTROL_TEXT).evaluateAll((elements, maximum) => elements.some((element) =>
      element.closest("a[href]") === null && (element.textContent ?? "").trim().length <= maximum &&
      getComputedStyle(element).cursor === "pointer"), MAX_LABEL_CHARS);
  }
  const privacy = links.find(({ href, text }) => PRIVACY_TEXT.test(text) || PRIVACY_HREF.test(pathOf(href)));
  if (privacy !== undefined) {
    return { privacyLink: "link", privacyUrl: sameOriginDocument(privacy.href, page.url()), legalUrls: [], unopenableLegal: false, control };
  }
  const legal = links.filter(({ href, text }) => LEGAL_TEXT.test(text) || LEGAL_PATH.test(pathOf(href)));
  const documents = legal.map(({ href }) => sameOriginDocument(href, page.url()));
  return {
    privacyLink: legal.length === 0 ? "no_links" : "legal_links",
    privacyUrl: null,
    legalUrls: [...new Set(documents.filter((url) => url !== null))].sort(),
    unopenableLegal: documents.includes(null),
    control,
  };
}

function pathOf(href: string): string {
  return URL.canParse(href) ? new URL(href).pathname : "";
}

/** Solo un documento del mismo origen: se pide desde la propia página y no añade peticiones a terceros. */
function sameOriginDocument(href: string, pageUrl: string): string | null {
  if (!URL.canParse(href)) return null;
  const [link, site] = [new URL(href), new URL(pageUrl)];
  link.hash = "";
  const samePage = link.pathname === site.pathname && link.search === site.search;
  return link.origin === site.origin && !samePage && /^https?:$/u.test(link.protocol) ? link.href : null;
}
