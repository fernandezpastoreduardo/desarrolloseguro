import type { Locator, Page } from "playwright";

const NOTICE_CONTROL_SELECTOR = 'button,[role="button"],input[type="button"]';
const ACTION_TIMEOUT_MS = 5_000;

export type InformationNoticeDismissalControl = {
  index: number;
  label: string;
  safeToClick: boolean;
};

/** Finds only an explicit acknowledgement inside an information notice with a privacy link. */
export async function inspectInformationNoticeDismissal(page: Page): Promise<InformationNoticeDismissalControl | null> {
  try {
    const control = await page.locator(NOTICE_CONTROL_SELECTOR).evaluateAll((elements) => {
      const visible = (element: Element): boolean => {
        if (!(element instanceof HTMLElement) || element.hidden || element.getAttribute("aria-hidden") === "true") return false;
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        let current: HTMLElement | null = element;
        while (current) {
          const style = getComputedStyle(current);
          if (current.hidden || style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
          current = current.parentElement;
        }
        return true;
      };
      const isPrivacyLink = (element: Element): boolean => {
        if (element.tagName.toLowerCase() !== "a" || !visible(element)) return false;
        const label = `${element.getAttribute("href") ?? ""} ${(element as HTMLElement).innerText ?? element.textContent ?? ""}`;
        return /(?:privacy|privacidad|protecci[oó]n\s+(?:de\s+)?datos|pol[ií]tica\s+(?:de\s+)?cookies)/iu.test(label);
      };
      const noticeRoot = (element: Element): Element | null => {
        let current: Element | null = element;
        let depth = 0;
        while (current && current !== document.body && depth < 10) {
          const attrs = `${current.getAttribute("id") ?? ""} ${typeof current.className === "string" ? current.className : ""}`;
          if (current.getAttribute("role") === "dialog" || current.getAttribute("aria-modal") === "true" ||
              /(?:notice|aviso|information|informaci[oó]n|privacy|privacidad)/iu.test(attrs)) return current;
          current = current.parentElement;
          depth += 1;
        }
        return null;
      };
      const isAcknowledgement = (element: Element): boolean => {
        const labels = [element.getAttribute("aria-label") ?? "", (element as HTMLElement).innerText ?? element.textContent ?? ""]
          .map((label) => label.normalize("NFD").replace(/[\u0300-\u036f]/gu, "").replace(/\s+/gu, " ").trim().toLowerCase());
        return labels.some((label) => /^entendido[.!]?$/u.test(label));
      };
      for (const [index, element] of elements.entries()) {
        if (!visible(element) || !isAcknowledgement(element)) continue;
        const root = noticeRoot(element);
        if (!root || !Array.from(root.querySelectorAll("a[href]")).some(isPrivacyLink)) continue;
        return {
          index,
          label: `${element.getAttribute("aria-label") ?? ""} ${(element as HTMLElement).innerText ?? element.textContent ?? ""}`.trim().slice(0, 120),
          safeToClick: !(element instanceof HTMLInputElement && element.type === "submit") && element.closest("form") === null,
        };
      }
      return null;
    });
    return control && Number.isSafeInteger(control.index) && control.index >= 0 && control.safeToClick &&
      typeof control.label === "string" && control.label.length > 0 && control.label.length <= 120 ? control : null;
  } catch {
    return null;
  }
}

export async function clickInformationNoticeDismissal(
  page: Page,
  control: InformationNoticeDismissalControl,
  beforeClick?: () => void,
): Promise<boolean> {
  if (!control.safeToClick) return false;
  try {
    const locator: Locator = page.locator(NOTICE_CONTROL_SELECTOR).nth(control.index);
    beforeClick?.();
    await locator.click({ timeout: ACTION_TIMEOUT_MS });
    return true;
  } catch {
    return false;
  }
}
