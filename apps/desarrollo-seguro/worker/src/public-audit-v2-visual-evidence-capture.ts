/**
 * Captura de la primera capa de una carga limpia sin aviso (spec `public-audit-v2-visual-evidence.md` §2): dos recortes
 * de donde estaría el aviso, con los campos de formulario tapados, y si hay una capa equivalente sobre esas zonas. Solo
 * lee: no pulsa ni desplaza nada. Un fallo no falla la observación; la carga queda sin evidencia.
 */
import type { Page } from "playwright";
import {
  PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1,
  type PublicAuditVisualEvidenceRegionV1,
} from "@desarrolloseguro/core/public-audit-visual-evidence-v1";
import { CONSENT_STAGE_LOAD_VIEWPORT } from "./public-audit-v2-browser-context.js";
import {
  MAX_VISUAL_EVIDENCE_JPEG_BYTES,
  type PublicAuditV2VisualEvidenceCapture,
} from "./public-audit-v2-visual-evidence-transport.js";
import { nonExemptCategoryOf } from "./public-audit-non-exempt-cookie-categories.js";
import type { TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import type { PublicAuditV2NoticeProbe } from "./public-audit-v2-notice-probe-types.js";

const { width: WIDTH, height: HEIGHT } = CONSENT_STAGE_LOAD_VIEWPORT;

/** Franja inferior (30 %) y zona central (20–80 % del ancho, 20–70 % del alto). */
export const VISUAL_EVIDENCE_ZONES: Record<PublicAuditVisualEvidenceRegionV1, { x: number; y: number; width: number; height: number }> = {
  bottom: { x: 0, y: Math.round(HEIGHT * 0.7), width: WIDTH, height: HEIGHT - Math.round(HEIGHT * 0.7) },
  center: { x: Math.round(WIDTH * 0.2), y: Math.round(HEIGHT * 0.2), width: Math.round(WIDTH * 0.6), height: Math.round(HEIGHT * 0.5) },
};

const FORM_FIELDS = "input, textarea, select, [contenteditable]";
const JPEG_QUALITIES = [60, 40, 25] as const;
const SCREENSHOT_TIMEOUT_MS = 5_000;

/** Solo se captura con la sonda leída, sin aviso visto ni elemento superpuesto sin clasificar y con alguna cookie no exenta. */
export function visualEvidenceWanted(
  probe: PublicAuditV2NoticeProbe | undefined,
  cookies: readonly { name: string; domain: string }[],
  recognizer: TrackerCookieRecognizer,
  site: string,
): boolean {
  if (probe === undefined || probe.status !== "read" || probe.firstVisibleMs !== null || probe.unclassifiedOverlay) return false;
  return cookies.some(({ name, domain }) => {
    const classification = recognizer.classifyTrackerCookie(name, domain, site);
    return classification.recognized && nonExemptCategoryOf(classification.category) !== null;
  });
}

export async function captureVisualEvidence(
  page: Page,
  now: () => Date,
): Promise<PublicAuditV2VisualEvidenceCapture | undefined> {
  try {
    const equivalentLayer = await page.evaluate(findsEquivalentLayer, Object.values(VISUAL_EVIDENCE_ZONES));
    const mask = page.frames().map((frame) => frame.locator(FORM_FIELDS));
    const images: PublicAuditV2VisualEvidenceCapture["images"] = [];
    for (const region of PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1) {
      const jpeg = await boundedScreenshot(page, VISUAL_EVIDENCE_ZONES[region], mask);
      if (jpeg === undefined) return undefined;
      images.push({ region, jpegBase64: jpeg.toString("base64") });
    }
    const { origin, pathname } = new URL(page.url());
    return { url: `${origin}${pathname}`, capturedAt: now().toISOString(), equivalentLayer, images };
  } catch {
    return undefined;
  }
}

async function boundedScreenshot(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
  mask: ReturnType<Page["locator"]>[],
): Promise<Buffer | undefined> {
  for (const quality of JPEG_QUALITIES) {
    const jpeg = await page.screenshot({
      type: "jpeg", quality, clip, mask, maskColor: "#000000", scale: "css", timeout: SCREENSHOT_TIMEOUT_MS,
    });
    if (jpeg.byteLength <= MAX_VISUAL_EVIDENCE_JPEG_BYTES) return jpeg;
  }
  return undefined;
}

/**
 * Se ejecuta en la página: capa visible fija, pegajosa o de diálogo (incluido el shadow DOM abierto) sobre alguna zona
 * que sea modal, ocupe al menos medio ancho (con 40 px de alto) o el 10 % de la ventana.
 */
function findsEquivalentLayer(zones: { x: number; y: number; width: number; height: number }[]): boolean {
  const roots: Array<Document | ShadowRoot> = [document];
  for (let index = 0; index < roots.length; index += 1) {
    for (const element of roots[index]!.querySelectorAll("*")) {
      if (element.shadowRoot !== null) roots.push(element.shadowRoot);
      const style = getComputedStyle(element);
      const role = element.getAttribute("role");
      const modal = element.getAttribute("aria-modal") === "true" || element.matches("dialog:modal");
      const layered = style.position === "fixed" || style.position === "sticky" || modal ||
        (element.tagName === "DIALOG" && element.hasAttribute("open")) || role === "dialog" || role === "alertdialog";
      if (!layered || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const box = element.getBoundingClientRect();
      const overlaps = zones.some((zone) => box.width > 0 && box.height > 0 && box.right > zone.x &&
        box.left < zone.x + zone.width && box.bottom > zone.y && box.top < zone.y + zone.height);
      if (!overlaps) continue;
      const width = Math.max(0, Math.min(box.right, innerWidth) - Math.max(box.left, 0));
      const height = Math.max(0, Math.min(box.bottom, innerHeight) - Math.max(box.top, 0));
      if (modal || (width >= innerWidth / 2 && height >= 40) || width * height >= innerWidth * innerHeight * 0.1) return true;
    }
  }
  return false;
}
