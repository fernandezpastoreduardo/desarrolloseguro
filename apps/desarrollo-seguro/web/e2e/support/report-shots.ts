import type { Page } from "@playwright/test";

// Ruta del isotipo en el repositorio, relativa a este archivo (e2e/support).
const ISOTYPE_PATH = new URL("../../../../../desarrollo-seguro/assets/desarrollo-seguro-isotype-v1.svg", import.meta.url).pathname;

/**
 * Solo para capturas: vite en desarrollo no sirve los assets estáticos del sitio (logo) y la pradera fija
 * (`.meadow`, decorativa) se repite en las capturas de página completa.
 */
export async function prepareReportShotsPage(page: Page): Promise<void> {
  await page.route("**/desarrollo-seguro/assets/desarrollo-seguro-isotype-v1.svg", (route) => route.fulfill({ path: ISOTYPE_PATH }));
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = ".meadow { display: none !important; }";
      document.head.append(style);
    });
  });
}
