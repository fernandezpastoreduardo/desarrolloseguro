/**
 * Casillas de finalidades no necesarias que la primera capa del aviso muestra sin pulsar nada (`TR-B2`, spec
 * public-audit-v2-transparency.md). El texto se lee en memoria y no sale: cruzan solo recuentos. Los botones, los socios
 * declarados y el pago para rechazar los lee `public-audit-v2-first-layer-offer.ts`.
 */
import type { Frame, Page } from "playwright";
import { listConsentContainerDomIds } from "./public-audit-v2-consent-container-context.js";

export type PublicAuditV2FirstLayerToggles = { nonNecessary: number; checked: number };

const NON_NECESSARY = /anal[íi]tic|estad[íi]stic|statistic|marketing|publicidad|advertis|personaliza|preferenc|redes sociales|social media|rendimiento|performance|medici[óo]n|measurement/iu;
const NECESSARY_OR_LEGITIMATE_INTEREST = /necesari|necessary|esencial|essential|t[ée]cnic|leg[íi]tim/iu;

type Toggle = { label: string; checked: boolean };

export async function readPublicAuditV2FirstLayerToggles(page: Page): Promise<PublicAuditV2FirstLayerToggles> {
  const toggles: Toggle[] = [];
  for (const frame of page.frames()) toggles.push(...await readToggles(frame));
  const optional = toggles.filter(({ label }) => NON_NECESSARY.test(label) && !NECESSARY_OR_LEGITIMATE_INTEREST.test(label));
  return { nonNecessary: optional.length, checked: optional.filter(({ checked }) => checked).length };
}

/** Casillas activables y visibles de los avisos: contenedores del catálogo de CMP o bloques que hablen de cookies. */
function readToggles(frame: Frame): Promise<Toggle[]> {
  return frame.evaluate((containerIds) => {
    const selector = 'dialog, [role="dialog"], [role="alertdialog"], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i]';
    const found = Array.from(document.querySelectorAll<HTMLElement>("*")).filter((element) =>
      element !== document.body && element !== document.documentElement &&
      (containerIds.includes(element.id.toLowerCase()) || (element.matches(selector) && /cookie/iu.test(element.innerText ?? ""))) &&
      element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");
    const outermost = found.filter((element) => !found.some((other) => other !== element && other.contains(element)));
    return outermost.flatMap((element) =>
      Array.from(element.querySelectorAll<HTMLElement>('input[type="checkbox"], [role="switch"], [role="checkbox"]'))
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
        .map(({ label, checked }) => ({ label, checked })));
  }, [...listConsentContainerDomIds()]);
}
