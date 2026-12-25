import type { Page } from "playwright";
import { findFloatingNotices, floatingNoticeInput } from "./public-audit-v2-notice-signals.js";

/**
 * Aviso casero visto en la página ya cargada, por el catálogo de señales compartido: documento principal y marcos que
 * flotan sobre él. Solo devuelve un booleano; un fallo de lectura no aporta señal (el aviso no se da por visto).
 */
export async function hasFloatingCookieNotice(page: Page): Promise<boolean> {
  try {
    for (const frame of page.frames()) {
      const framed = frame.parentFrame() !== null;
      if (framed) {
        const owner = await frame.frameElement();
        const floating = await owner.evaluate((element) => {
          const position = getComputedStyle(element as Element).position;
          return position === "fixed" || position === "sticky";
        });
        if (!floating || !await owner.isVisible()) continue;
      }
      const found = await frame.evaluate(findFloatingNotices, floatingNoticeInput(framed));
      if (found.length > 0) return true;
    }
  } catch {
    return false;
  }
  return false;
}
