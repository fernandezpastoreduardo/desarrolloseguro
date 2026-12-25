/**
 * Lo que la primera capa del aviso muestra sin pulsar nada: casillas de finalidades no necesarias (`TR-B2`) y número de
 * socios que anuncia (spec public-audit-v2-transparency.md). El texto del aviso se lee en memoria y no sale: cruzan solo
 * recuentos.
 */
import type { Frame, Page } from "playwright";
import { listConsentContainerDomIds } from "./public-audit-v2-consent-container-context.js";

export type PublicAuditV2FirstLayer = {
  /** Casillas de finalidades no necesarias visibles y cuántas vienen activadas. `null`: no se pudo leer. */
  firstLayerToggles: { nonNecessary: number; checked: number } | null;
  /** Número de socios anunciado. `null` si no hay ninguno o hay cifras distintas. */
  panelPartnerCount: number | null;
};

const MAX_NOTICE_TEXT_CHARS = 20_000;
const PARTNER_COUNT = /(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+|\d{1,5})\s+(?:de\s+(?:nuestros|sus)\s+)?(?:socios|proveedores|colaboradores|partners|vendors)\b/giu;
const NON_NECESSARY = /anal[íi]tic|estad[íi]stic|statistic|marketing|publicidad|advertis|personaliza|preferenc|redes sociales|social media|rendimiento|performance|medici[óo]n|measurement/iu;
const NECESSARY_OR_LEGITIMATE_INTEREST = /necesari|necessary|esencial|essential|t[ée]cnic|leg[íi]tim/iu;

type NoticeReading = { text: string; toggles: { label: string; checked: boolean }[] };

export async function readPublicAuditV2FirstLayer(page: Page): Promise<PublicAuditV2FirstLayer> {
  const notices: NoticeReading[] = [];
  for (const frame of page.frames()) notices.push(...await readNotices(frame));
  const optional = notices.flatMap(({ toggles }) => toggles)
    .filter(({ label }) => NON_NECESSARY.test(label) && !NECESSARY_OR_LEGITIMATE_INTEREST.test(label));
  const counts = new Set(notices.flatMap(({ text }) =>
    [...text.matchAll(PARTNER_COUNT)].map((match) => Number(match[1]!.replace(/[.,]/gu, "")))));
  const [count] = counts;
  return {
    firstLayerToggles: { nonNecessary: optional.length, checked: optional.filter(({ checked }) => checked).length },
    panelPartnerCount: counts.size === 1 && count! > 0 ? count! : null,
  };
}

/** Contenedores de aviso visibles: los del catálogo de CMP o un diálogo o bloque de consentimiento que hable de cookies. */
function readNotices(frame: Frame): Promise<NoticeReading[]> {
  return frame.evaluate(({ containerIds, maxChars }) => {
    const selector = 'dialog, [role="dialog"], [role="alertdialog"], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i]';
    const found = Array.from(document.querySelectorAll<HTMLElement>("*")).filter((element) =>
      element !== document.body && element !== document.documentElement &&
      (containerIds.includes(element.id.toLowerCase()) || (element.matches(selector) && /cookie/iu.test(element.innerText ?? ""))) &&
      element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");
    const outermost = found.filter((element) => !found.some((other) => other !== element && other.contains(element)));
    return outermost.map((element) => ({
      text: element.innerText.replace(/\s+/gu, " ").slice(0, maxChars),
      toggles: Array.from(element.querySelectorAll<HTMLElement>('input[type="checkbox"], [role="switch"], [role="checkbox"]'))
        .map((toggle) => {
          const input = toggle instanceof HTMLInputElement ? toggle : null;
          const label = input?.labels?.[0] ?? toggle.closest("label");
          return {
            disabled: input?.disabled === true || toggle.getAttribute("aria-disabled") === "true",
            shown: (label ?? toggle).getClientRects().length > 0,
            label: (toggle.getAttribute("aria-label") ?? label?.textContent ?? "").slice(0, 200),
            checked: input?.checked ?? toggle.getAttribute("aria-checked") === "true",
          };
        })
        .filter((toggle) => !toggle.disabled && toggle.shown)
        .map(({ label, checked }) => ({ label, checked })),
    }));
  }, { containerIds: [...listConsentContainerDomIds()], maxChars: MAX_NOTICE_TEXT_CHARS });
}
